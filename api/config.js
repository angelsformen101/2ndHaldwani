const fs = require('fs');
const path = require('path');

const TEXTDB_CONTACTS_URL = 'https://textdb.dev/api/data/cityhaldwani_cfg_2185232812aa347f';
const CLOUD_CONTACTS_URL = 'https://api.restful-api.dev/objects/ff808181a2289a8e01a251d2692b3c25';
const TMP_CONFIG_PATH = '/tmp/ch_contacts_config.json';
const LOCAL_CONFIG_JS = path.join(process.cwd(), 'js', 'contacts-config.js');
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

let memCache = { ts: 0, config: null };

function getKvBackend() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

async function kvCommand(backend, command, ...args) {
  const res = await fetch(backend.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${backend.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([command, ...args])
  });
  const data = await res.json();
  return data.result;
}

function parseMaybeJson(val) {
  let out = val;
  for (let i = 0; i < 2; i++) {
    if (typeof out === 'string') {
      try {
        out = JSON.parse(out);
      } catch (e) {
        return null;
      }
    }
  }
  return out && typeof out === 'object' ? out : null;
}

function normalizeConfig(cfg) {
  if (!cfg || !cfg.master) return null;
  return {
    updatedAt: Number(cfg.updatedAt || 0),
    master: {
      call: String(cfg.master.call || '+919876543210').trim(),
      whatsapp: String(cfg.master.whatsapp || '919876543210').trim()
    },
    pages: (cfg.pages && typeof cfg.pages === 'object') ? cfg.pages : {}
  };
}

function readStaticDefaults() {
  // Environment-variable override support ("variable method")
  const envRaw = process.env.SITE_CONTACTS_CONFIG || process.env.SITE_CONTACTS_JSON;
  if (envRaw) {
    const parsedEnv = normalizeConfig(parseMaybeJson(envRaw));
    if (parsedEnv) return parsedEnv;
  }

  try {
    if (fs.existsSync(LOCAL_CONFIG_JS)) {
      const content = fs.readFileSync(LOCAL_CONFIG_JS, 'utf8');
      const jsonMatch = content.match(/window\.SITE_CONTACTS_CONFIG\s*=\s*(\{[\s\S]*?\});/);
      if (jsonMatch) {
        const parsed = normalizeConfig(parseMaybeJson(jsonMatch[1]));
        if (parsed) return parsed;
      }
    }
  } catch (err) { }

  return {
    updatedAt: 0,
    master: { call: '+919876543210', whatsapp: '919876543210' },
    pages: {}
  };
}

function tryWriteLocalFiles(data) {
  let saved = false;
  try {
    fs.writeFileSync(TMP_CONFIG_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) { }
  try {
    const formatted = `// Master Contacts Configuration for CityHaldwani.com\n// Managed dynamically via CityHaldwani.com Admin Panel\nwindow.SITE_CONTACTS_CONFIG = ${JSON.stringify(data, null, 2)};\n`;
    fs.writeFileSync(LOCAL_CONFIG_JS, formatted, 'utf8');
    saved = true;
  } catch (e) {
    // Expected on Vercel read-only filesystem (/var/task)
  }
  return saved;
}

async function fetchTextDbConfig() {
  try {
    const r = await fetch(TEXTDB_CONTACTS_URL + '?_=' + Date.now(), {
      headers: { Accept: 'text/plain, application/json' },
      cache: 'no-store'
    });
    if (!r.ok) return null;
    const text = await r.text();
    return normalizeConfig(parseMaybeJson(text));
  } catch (e) {
    return null;
  }
}

async function fetchRestfulConfig() {
  try {
    const r = await fetch(CLOUD_CONTACTS_URL + '?_=' + Date.now(), {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      cache: 'no-store'
    });
    if (!r.ok) return null;
    const obj = await r.json();
    return obj && obj.data ? normalizeConfig(obj.data) : null;
  } catch (e) {
    return null;
  }
}

async function loadBestConfig(kv) {
  const candidates = [readStaticDefaults()];

  if (memCache.config) candidates.push(memCache.config);

  try {
    if (fs.existsSync(TMP_CONFIG_PATH)) {
      const tmp = normalizeConfig(parseMaybeJson(fs.readFileSync(TMP_CONFIG_PATH, 'utf8')));
      if (tmp) candidates.push(tmp);
    }
  } catch (e) { }

  const checks = [fetchTextDbConfig(), fetchRestfulConfig()];
  if (kv) {
    checks.push(
      kvCommand(kv, 'GET', 'ch:contacts_config')
        .then(raw => normalizeConfig(parseMaybeJson(raw)))
        .catch(() => null)
    );
  }

  const results = await Promise.all(checks);
  results.forEach(c => { if (c) candidates.push(c); });

  let best = candidates[0];
  for (const c of candidates) {
    if (Number(c.updatedAt || 0) >= Number(best.updatedAt || 0)) {
      best = c;
    }
  }
  return best;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const kv = getKvBackend();

  if (req.method === 'GET') {
    const forceFresh = req.query && (req.query.fresh === '1' || req.query.fresh === 'true');
    if (!forceFresh && memCache.config && (Date.now() - memCache.ts) < 5000) {
      return res.status(200).json(memCache.config);
    }

    const best = await loadBestConfig(kv);
    memCache = { ts: Date.now(), config: best };
    try { fs.writeFileSync(TMP_CONFIG_PATH, JSON.stringify(best, null, 2), 'utf8'); } catch (e) { }
    return res.status(200).json(best);
  }

  if (req.method === 'POST') {
    try {
      let body = req.body;
      if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch (e) { body = {}; }
      }
      if (!body || typeof body !== 'object') {
        return res.status(400).json({ error: 'Missing request body' });
      }

      const current = Object.assign({}, await loadBestConfig(kv));
      current.pages = Object.assign({}, current.pages || {});

      if (body.master && typeof body.master === 'object') {
        current.master = {
          call: body.master.call !== undefined ? String(body.master.call).trim() : current.master.call,
          whatsapp: body.master.whatsapp !== undefined ? String(body.master.whatsapp).trim() : current.master.whatsapp
        };
      }

      if (body.pages && typeof body.pages === 'object') {
        const nextPages = Object.assign({}, current.pages);
        Object.keys(body.pages).forEach(k => {
          const item = body.pages[k] || {};
          nextPages[k] = {
            call: item.call !== undefined ? String(item.call).trim() : '',
            whatsapp: item.whatsapp !== undefined ? String(item.whatsapp).trim() : ''
          };
        });
        current.pages = nextPages;
      }

      current.updatedAt = Math.max(Date.now(), Number(body.updatedAt || 0));
      memCache = { ts: Date.now(), config: current };
      const localSaved = tryWriteLocalFiles(current);

      let storage = localSaved ? 'local' : 'tmp';
      let cloudSaved = false;

      const writeTasks = [];
      if (kv) {
        writeTasks.push(
          kvCommand(kv, 'SET', 'ch:contacts_config', JSON.stringify(current))
            .then(() => { cloudSaved = true; storage = 'kv'; })
            .catch(() => {})
        );
      }

      writeTasks.push(
        fetch(TEXTDB_CONTACTS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify(current)
        })
          .then(r => { if (r.ok) { cloudSaved = true; if (storage !== 'kv') storage = 'cloud-textdb'; } })
          .catch(() => {})
      );

      writeTasks.push(
        fetch(CLOUD_CONTACTS_URL, {
          method: 'PUT',
          headers: {
            'User-Agent': BROWSER_UA,
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            name: 'cityhaldwani_contacts_v1',
            data: current
          })
        })
          .then(r => { if (r.ok) { cloudSaved = true; if (storage === 'tmp' || storage === 'local') storage = 'cloud-json'; } })
          .catch(() => {})
      );

      await Promise.all(writeTasks);

      return res.status(200).json({ success: true, cloudSaved, localSaved, storage, config: current });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
};
