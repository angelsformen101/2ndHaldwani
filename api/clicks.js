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

async function getLogs(kv) {
  if (kv) {
    try {
      const items = await kvCommand(kv, 'LRANGE', 'ch:clicks', 0, 1999);
      return (items || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
    } catch (e) { }
  }
  try {
    const r = await fetch(CLOUD_CLICKS_URL + '?_=' + Date.now(), {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      cache: 'no-store'
    });
    if (r.ok) {
      const obj = await r.json();
      if (obj && obj.data && Array.isArray(obj.data.logs)) {
        try { fs.writeFileSync(TMP_LOGS_PATH, JSON.stringify(obj.data.logs), 'utf8'); } catch (e) { }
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

async function saveLogs(kv, logs) {
  const sliced = Array.isArray(logs) ? logs.slice(0, 1000) : [];
  let kvSaved = false;
  if (kv) {
    try {
      await kvCommand(kv, 'DEL', 'ch:clicks');
      for (let i = sliced.length - 1; i >= 0; i--) {
        await kvCommand(kv, 'LPUSH', 'ch:clicks', JSON.stringify(sliced[i]));
      }
      kvSaved = true;
    } catch (e) { }
  }
  try { fs.writeFileSync(TMP_LOGS_PATH, JSON.stringify(sliced), 'utf8'); } catch (e) { }
  try { fs.writeFileSync(LOCAL_LOGS_FILE, JSON.stringify(sliced, null, 2), 'utf8'); } catch (e) { }
  if (kvSaved) return;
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
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const kv = getKvBackend();

  if (req.method === 'GET') {
    const logs = await getLogs(kv);
    const byPage = {};
    let totalCall = 0;
    let totalWa = 0;

    logs.forEach(log => {
      const p = log.page || 'index.html';
      if (!byPage[p]) {
        byPage[p] = { page: p, call: 0, whatsapp: 0, total: 0, avgDuration: 0, totalDuration: 0 };
      }
      if (log.type === 'call') {
        byPage[p].call++;
        totalCall++;
      } else if (log.type === 'whatsapp') {
        byPage[p].whatsapp++;
        totalWa++;
      }
      byPage[p].total++;
      byPage[p].totalDuration += Number(log.duration || log.durationSeconds || 0);
    });

    Object.keys(byPage).forEach(k => {
      byPage[k].avgDuration = byPage[k].total > 0 ? Math.round(byPage[k].totalDuration / byPage[k].total) : 0;
    });

    return res.status(200).json({
      summary: {
        totalClicks: logs.length,
        totalCalls: totalCall,
        totalWhatsApp: totalWa,
        activePagesCount: Object.keys(byPage).length
      },
      pageBreakdown: Object.values(byPage),
      logs: logs
    });
  }

  if (req.method === 'POST' || req.method === 'DELETE') {
    try {
      let body = req.body;
      if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch (e) { body = {}; }
      }
      body = body || {};

      let logs = await getLogs(kv);
      const initialCount = logs.length;

      if (body.all === true || body.action === 'clear_all') {
        await saveLogs(kv, []);
        return res.status(200).json({ success: true, message: 'All click analytics cleared', cleared: initialCount });
      }

      if (body.page) {
        const nextLogs = logs.filter(l => l.page !== body.page);
        await saveLogs(kv, nextLogs);
        return res.status(200).json({ success: true, message: `Cleared history for page ${body.page}`, cleared: initialCount - nextLogs.length });
      }

      if (Array.isArray(body.pages) && body.pages.length > 0) {
        const pagesToClear = new Set(body.pages);
        const nextLogs = logs.filter(l => !pagesToClear.has(l.page));
        await saveLogs(kv, nextLogs);
        return res.status(200).json({ success: true, message: `Cleared history for ${body.pages.length} selected pages`, cleared: initialCount - nextLogs.length });
      }

      return res.status(400).json({ error: 'Please specify "page", "pages" array, or "all: true" to clear history.' });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
};
