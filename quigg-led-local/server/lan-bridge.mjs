import http from 'node:http';
import {
  discoverLanDevices,
  isAllowedLocalHost,
  sendTuyaLanDps
} from './tuya-protocol.mjs';

const PORT = Number(process.env.QUIGG_BRIDGE_PORT || 8787);

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, mode: 'lan-only', bound: '127.0.0.1' });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/discover') {
    const timeoutMs = Math.min(8000, Math.max(800, Number(url.searchParams.get('timeoutMs') || 3000)));
    const devices = await discoverLanDevices(timeoutMs);
    sendJson(res, 200, { ok: true, devices });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/command') {
    try {
      const { strip, payload } = await readJsonBody(req);
      const ipGuard = isAllowedLocalHost(strip?.ip);
      if (!ipGuard.allowed) {
        sendJson(res, 403, { ok: false, blocked: true, error: ipGuard.reason });
        return;
      }

      if (strip.driver === 'tuya-lan') {
        const result = await sendTuyaLanDps({
          ip: strip.ip,
          port: strip.port || 6668,
          deviceId: strip.deviceId,
          localSecret: strip.localSecret,
          version: strip.tuyaVersion || '3.4',
          dps: payload.tuyaDps
        });
        sendJson(res, 200, {
          ok: result.ok,
          rxSummary: result.ok ? 'ACK Tuya LAN' : result.error,
          rxRaw: result.rxHex || result.error || '',
          error: result.error
        });
        return;
      }

      // WLED / OpenBeken / ESPHome HTTP LAN
      const targetUrl = payload.targetUrlOrPort;
      const targetGuard = isAllowedLocalHost(targetUrl);
      if (!targetGuard.allowed) {
        sendJson(res, 403, { ok: false, blocked: true, error: targetGuard.reason });
        return;
      }

      const resp = await fetch(targetUrl, {
        method: payload.httpMethod || 'POST',
        headers: payload.httpBody ? { 'Content-Type': 'application/json' } : undefined,
        body: payload.httpMethod === 'GET' ? undefined : payload.httpBody
      });
      const text = await resp.text();
      sendJson(res, 200, {
        ok: resp.ok,
        rxSummary: `HTTP ${resp.status}`,
        rxRaw: text
      });
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Ruta no encontrada' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[QuiggLocal Bridge] Escuchando solo en http://127.0.0.1:${PORT} (100% LAN, sin salida a Internet)`);
});
