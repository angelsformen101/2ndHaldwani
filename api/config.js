const fs = require('fs');
const path = require('path');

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

function readStaticDefaults() {
  try {
    if (fs.existsSync(LOCAL_CONFIG_JS)) {
      const content = fs.readFileSync(LOCAL_CONFIG_JS, 'utf8');
      const jsonMatch = content.match(/window\.SITE_CONTACTS_CONFIG\s*=\s*(\{[\s\S]*?\});/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[1]);
        return {
          updatedAt: Number(parsed.updatedAt || 0),
          master: parsed.master || { call: '+919876543210', whatsapp: '919876543210' },
          pages: parsed.pages || {}
        };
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
    if (!forceFresh && memCache.config && (Date.now() - memCache.ts) < 60000) {
      return res.status(200).json(memCache.config);
    }

    // 1. Check Vercel KV / Upstash Redis
    if (kv) {
      try {
        const raw = await kvCommand(kv, 'GET', 'ch:contacts_config');
        if (raw) {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (parsed && parsed.master) {
            memCache = { ts: Date.now(), config: parsed };
            return res.status(200).json(parsed);
          }
        }
      } catch (e) { }
    }

    // 2. Fetch persistent CityHaldwani cloud JSON store
    try {
      const r = await fetch(CLOUD_CONTACTS_URL + '?_=' + Date.now(), {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
        cache: 'no-store'
      });
      if (r.ok) {
        const obj = await r.json();
        if (obj && obj.data && obj.data.master) {
          const cfg = {
            updatedAt: Number(obj.data.updatedAt || 0),
            master: obj.data.master,
            pages: obj.data.pages || {}
          };
          memCache = { ts: Date.now(), config: cfg };
          try { fs.writeFileSync(TMP_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8'); } catch (e) { }
          return res.status(200).json(cfg);
        }
      }
    } catch (e) { }

    // 3. Fallback /tmp or static defaults
    try {
      if (fs.existsSync(TMP_CONFIG_PATH)) {
        const tmp = JSON.parse(fs.readFileSync(TMP_CONFIG_PATH, 'utf8'));
        if (tmp && tmp.master) return res.status(200).json(tmp);
      }
    } catch (e) { }

    return res.status(200).json(readStaticDefaults());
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

      // Load newest known state before merging
      let current = readStaticDefaults();
      if (kv) {
        try {
          const raw = await kvCommand(kv, 'GET', 'ch:contacts_config');
          if (raw) {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (parsed && parsed.master) current = parsed;
          }
        } catch (e) { }
      } else {
        try {
          const r = await fetch(CLOUD_CONTACTS_URL + '?_=' + Date.now(), {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
            cache: 'no-store'
          });
          if (r.ok) {
            const obj = await r.json();
            if (obj && obj.data && obj.data.master) current = obj.data;
          }
        } catch (e) {
          if (fs.existsSync(TMP_CONFIG_PATH)) {
            current = JSON.parse(fs.readFileSync(TMP_CONFIG_PATH, 'utf8'));
          }
        }
      }

      if (body.master && typeof body.master === 'object') {
        current.master = {
          call: body.master.call !== undefined ? String(body.master.call).trim() : current.master.call,
          whatsapp: body.master.whatsapp !== undefined ? String(body.master.whatsapp).trim() : current.master.whatsapp
        };
      }

      if (body.pages && typeof body.pages === 'object') {
        const nextPages = Object.assign({}, current.pages || {});
        Object.keys(body.pages).forEach(k => {
          const item = body.pages[k] || {};
          nextPages[k] = {
            call: item.call !== undefined ? String(item.call).trim() : '',
            whatsapp: item.whatsapp !== undefined ? String(item.whatsapp).trim() : ''
          };
        });
        current.pages = nextPages;
      }

      current.updatedAt = Number(body.updatedAt || Date.now());
      memCache = { ts: Date.now(), config: current };
      const localSaved = tryWriteLocalFiles(current);

      let storage = localSaved ? 'local' : 'ephemeral';
      let cloudSaved = false;
      if (kv) {
        try {
          await kvCommand(kv, 'SET', 'ch:contacts_config', JSON.stringify(current));
          cloudSaved = true;
          storage = 'kv';
        } catch (e) { }
      }

      if (!cloudSaved) {
        try {
          const putRes = await fetch(CLOUD_CONTACTS_URL, {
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
          });
          if (putRes.ok) {
            cloudSaved = true;
            storage = 'cloud-json';
          }
        } catch (e) { }
      }

      if (!cloudSaved && !localSaved) {
        return res.status(503).json({
          success: false,
          error: 'No persistent storage active on serverless host. Connect Vercel KV / Upstash Redis in Vercel Storage for permanent production saves.',
          storage
        });
      }

      return res.status(200).json({ success: true, cloudSaved, localSaved, storage, config: current });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
};
