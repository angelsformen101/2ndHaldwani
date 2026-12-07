const fs = require('fs');
const path = require('path');

const TEXTDB_CLICKS_URL = 'https://textdb.dev/api/data/cityhaldwani_clk_f1af2ec9f0e0439b';
const TMP_LOGS_PATH = '/tmp/ch_clicks_logs.json';
const LOCAL_LOGS_FILE = path.join(process.cwd(), 'data_clicks.json');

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

function parseLogsPayload(raw) {
  let out = raw;
  for (let i = 0; i < 2; i++) {
    if (typeof out === 'string') {
      try { out = JSON.parse(out); } catch (e) { return null; }
    }
  }
  if (Array.isArray(out)) return out;
  if (out && Array.isArray(out.logs)) return out.logs;
  return null;
}

async function getLogs(kv) {
  if (kv) {
    try {
      const items = await kvCommand(kv, 'LRANGE', 'ch:clicks', 0, 1999);
      return (items || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
    } catch (e) { }
  }
  try {
    const r = await fetch(TEXTDB_CLICKS_URL + '?_=' + Date.now(), {
      headers: { Accept: 'text/plain, application/json' },
      cache: 'no-store'
    });
    if (r.ok) {
      const parsed = parseLogsPayload(await r.text());
      if (parsed) {
        try { fs.writeFileSync(TMP_LOGS_PATH, JSON.stringify(parsed), 'utf8'); } catch (e) { }
        return parsed;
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
  const sliced = Array.isArray(logs) ? logs.slice(0, 2000) : [];
  if (kv) {
    try {
      await kvCommand(kv, 'DEL', 'ch:clicks');
      for (let i = sliced.length - 1; i >= 0; i--) {
        await kvCommand(kv, 'LPUSH', 'ch:clicks', JSON.stringify(sliced[i]));
      }
      return;
    } catch (e) { }
  }
  try { fs.writeFileSync(TMP_LOGS_PATH, JSON.stringify(sliced), 'utf8'); } catch (e) { }
  try { fs.writeFileSync(LOCAL_LOGS_FILE, JSON.stringify(sliced, null, 2), 'utf8'); } catch (e) { }
  try {
    await fetch(TEXTDB_CLICKS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ updatedAt: Date.now(), logs: sliced })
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
      if (!body || typeof body !== 'object') body = {};

      let logs = await getLogs(kv);

      if (body.all) {
        logs = [];
        await saveLogs(kv, logs);
        return res.status(200).json({ success: true, message: 'All click logs cleared.' });
      }

      if (body.page) {
        logs = logs.filter(l => l.page !== body.page);
        await saveLogs(kv, logs);
        return res.status(200).json({ success: true, message: `Cleared history for page ${body.page}` });
      }

      if (body.pages && Array.isArray(body.pages)) {
        const set = new Set(body.pages);
        logs = logs.filter(l => !set.has(l.page));
        await saveLogs(kv, logs);
        return res.status(200).json({ success: true, message: `Cleared history for ${body.pages.length} selected pages.` });
      }

      return res.status(400).json({ error: 'Specify all, page, or pages to clear.' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
};
