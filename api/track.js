const fs = require('fs');
const path = require('path');

const CLOUD_CLICKS_URL = 'https://api.restful-api.dev/objects/ff808181a2289a8e01a251d26de93c26';
const TMP_LOGS_PATH = '/tmp/ch_clicks_logs.json';
const LOCAL_LOGS_FILE = path.join(process.cwd(), 'data_clicks.json');
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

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

async function loadCloudLogs() {
  try {
    const r = await fetch(CLOUD_CLICKS_URL + '?_=' + Date.now(), {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      cache: 'no-store'
    });
    if (r.ok) {
      const obj = await r.json();
      if (obj && obj.data && Array.isArray(obj.data.logs)) {
        return obj.data.logs;
      }
    }
  } catch (e) { }
  try {
    if (fs.existsSync(TMP_LOGS_PATH)) return JSON.parse(fs.readFileSync(TMP_LOGS_PATH, 'utf8'));
  } catch (e) { }
  try {
    if (fs.existsSync(LOCAL_LOGS_FILE)) return JSON.parse(fs.readFileSync(LOCAL_LOGS_FILE, 'utf8'));
  } catch (e) { }
  return [];
}

async function saveCloudLogs(logs) {
  const sliced = Array.isArray(logs) ? logs.slice(0, 1000) : [];
  try { fs.writeFileSync(TMP_LOGS_PATH, JSON.stringify(sliced), 'utf8'); } catch (e) { }
  try { fs.writeFileSync(LOCAL_LOGS_FILE, JSON.stringify(sliced, null, 2), 'utf8'); } catch (e) { }
  try {
    await fetch(CLOUD_CLICKS_URL, {
      method: 'PUT',
      headers: {
        'User-Agent': BROWSER_UA,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        name: 'cityhaldwani_clicks_v1',
        data: { updatedAt: Date.now(), logs: sliced }
      })
    });
  } catch (e) { }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    try {
      let payload = req.body;
      if (typeof payload === 'string') {
        try { payload = JSON.parse(payload); } catch (e) { payload = {}; }
      }
      if (!payload || !payload.type) {
        return res.status(400).json({ error: 'Invalid click tracking payload' });
      }

      const rawDuration = payload.duration !== undefined ? payload.duration : payload.durationSeconds;
      const dur = Math.max(1, Math.round(Number(rawDuration || 1)));

      const logEntry = {
        id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
        type: payload.type === 'whatsapp' ? 'whatsapp' : 'call',
        label: String(payload.label || 'Direct Click').slice(0, 120),
        page: String(payload.page || 'index.html').slice(0, 100),
        url: String(payload.url || '').slice(0, 260),
        duration: dur,
        timestamp: payload.timestamp || new Date().toISOString()
      };

      const kv = getKvBackend();
      if (kv) {
        try {
          await kvCommand(kv, 'LPUSH', 'ch:clicks', JSON.stringify(logEntry));
          await kvCommand(kv, 'LTRIM', 'ch:clicks', 0, 1999);
          return res.status(200).json({ success: true, storage: 'kv', entry: logEntry });
        } catch (e) { }
      }

      const logs = await loadCloudLogs();
      logs.unshift(logEntry);
      await saveCloudLogs(logs);

      return res.status(200).json({ success: true, storage: 'cloud-or-local', entry: logEntry });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
};
