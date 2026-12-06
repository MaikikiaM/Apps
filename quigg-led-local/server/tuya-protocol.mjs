import crypto from 'node:crypto';
import dgram from 'node:dgram';
import net from 'node:net';

const PREFIX_55AA = 0x000055aa;
const SUFFIX_AA55 = 0x0000aa55;
const PREFIX_6699 = 0x00006699;
const SUFFIX_9966 = 0x00009966;

export const TUYA_CMD = {
  UDP: 0x00,
  SESS_KEY_NEG_START: 0x03,
  SESS_KEY_NEG_RESP: 0x04,
  SESS_KEY_NEG_FINISH: 0x05,
  CONTROL: 0x07,
  STATUS: 0x08,
  HEART_BEAT: 0x09,
  DP_QUERY: 0x0a,
  CONTROL_NEW: 0x0d,
  DP_QUERY_NEW: 0x10,
  UDP_NEW: 0x13
};

export const TUYA_UDP_KEY = crypto
  .createHash('md5')
  .update('yGAdlopoPVldABfn', 'utf8')
  .digest();

export function isAllowedLocalHost(rawHostOrUrl) {
  let host = String(rawHostOrUrl || '').trim();
  if (!host) return { allowed: false, host: '', reason: 'Host vacío' };
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return { allowed: false, host: '', reason: 'URL inválida' };
    }
  } else if (host.includes(':') && !host.includes(']')) {
    host = host.split(':')[0].toLowerCase();
  } else {
    host = host.toLowerCase();
  }

  if (host === 'localhost' || host === '::1') {
    return { allowed: true, host, reason: 'Loopback local permitido' };
  }
  if (/^[a-z0-9-]+\.local$/.test(host)) {
    return { allowed: true, host, reason: 'mDNS .local permitido' };
  }
  const parts = host.split('.');
  if (parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) {
    const o = parts.map(Number);
    const ok =
      o[0] === 127 ||
      o[0] === 10 ||
      (o[0] === 172 && o[1] >= 16 && o[1] <= 31) ||
      (o[0] === 192 && o[1] === 168) ||
      (o[0] === 169 && o[1] === 254);
    return {
      allowed: ok,
      host,
      reason: ok ? 'IP LAN RFC1918 permitida' : `BLOQUEADO: IP pública ${host}`
    };
  }
  return {
    allowed: false,
    host,
    reason: `BLOQUEADO: Dominio externo ${host}`
  };
}

// Tabla CRC32 estándar IEEE 802.3
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function aesEcbEncrypt(keyBuf, plainBuf) {
  const cipher = crypto.createCipheriv('aes-128-ecb', keyBuf, null);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(plainBuf), cipher.final()]);
}

export function aesEcbDecrypt(keyBuf, cipherBuf) {
  const decipher = crypto.createDecipheriv('aes-128-ecb', keyBuf, null);
  decipher.setAutoPadding(true);
  return Buffer.concat([decipher.update(cipherBuf), decipher.final()]);
}

export function aesEcbEncryptNoPad(keyBuf, block16) {
  const cipher = crypto.createCipheriv('aes-128-ecb', keyBuf, null);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(block16), cipher.final()]);
}

export function aesGcmEncrypt(keyBuf, iv12, plainBuf, aadBuf) {
  const cipher = crypto.createCipheriv('aes-128-gcm', keyBuf, iv12);
  if (aadBuf && aadBuf.length > 0) cipher.setAAD(aadBuf);
  const enc = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ciphertext: enc, tag };
}

export function aesGcmDecrypt(keyBuf, iv12, cipherBuf, tag16, aadBuf) {
  const decipher = crypto.createDecipheriv('aes-128-gcm', keyBuf, iv12);
  if (aadBuf && aadBuf.length > 0) decipher.setAAD(aadBuf);
  decipher.setAuthTag(tag16);
  return Buffer.concat([decipher.update(cipherBuf), decipher.final()]);
}

export function hmacSha256(keyBuf, dataBuf) {
  return crypto.createHmac('sha256', keyBuf).update(dataBuf).digest();
}

export function deriveSessionKey34(localKeyBuf, localNonce16, remoteNonce16) {
  const xored = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    xored[i] = localNonce16[i] ^ remoteNonce16[i];
  }
  return aesEcbEncryptNoPad(localKeyBuf, xored).subarray(0, 16);
}

export function deriveSessionKey35(localKeyBuf, localNonce16, remoteNonce16) {
  const xored = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    xored[i] = localNonce16[i] ^ remoteNonce16[i];
  }
  const iv = localNonce16.subarray(0, 12);
  const { ciphertext } = aesGcmEncrypt(localKeyBuf, iv, xored, Buffer.alloc(0));
  return ciphertext.subarray(0, 16);
}

export function packTuyaMessage({
  seqNo = 1,
  cmd,
  payloadBuf,
  version = '3.3',
  keyBuf,
  isHandshake = false
}) {
  if (version === '3.5') {
    let inner = payloadBuf;
    if (!isHandshake && cmd !== TUYA_CMD.DP_QUERY && cmd !== TUYA_CMD.DP_QUERY_NEW) {
      const hdr = Buffer.alloc(15);
      hdr.write('3.4', 0, 'ascii');
      inner = Buffer.concat([hdr, payloadBuf]);
    }
    const iv = crypto.randomBytes(12);
    const aad = Buffer.alloc(14);
    aad.writeUInt16BE(0x0000, 0);
    aad.writeUInt32BE(seqNo, 2);
    aad.writeUInt32BE(cmd, 6);
    const totalLen = iv.length + inner.length + 16;
    aad.writeUInt32BE(totalLen, 10);

    const { ciphertext, tag } = aesGcmEncrypt(keyBuf, iv, inner, aad);
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(PREFIX_6699, 0);
    const suffix = Buffer.alloc(4);
    suffix.writeUInt32BE(SUFFIX_9966, 0);
    return Buffer.concat([prefix, aad, iv, ciphertext, tag, suffix]);
  }

  // 55AA framing (3.1, 3.3, 3.4)
  let body = payloadBuf;
  if (version === '3.4') {
    let toEncrypt = payloadBuf;
    if (!isHandshake && cmd !== TUYA_CMD.DP_QUERY && cmd !== TUYA_CMD.DP_QUERY_NEW && cmd !== TUYA_CMD.HEART_BEAT) {
      const hdr = Buffer.alloc(15);
      hdr.write('3.4', 0, 'ascii');
      toEncrypt = Buffer.concat([hdr, payloadBuf]);
    }
    body = aesEcbEncrypt(keyBuf, toEncrypt);
  } else if (version === '3.3') {
    const enc = aesEcbEncrypt(keyBuf, payloadBuf);
    if (cmd === TUYA_CMD.CONTROL || cmd === TUYA_CMD.CONTROL_NEW) {
      const hdr = Buffer.alloc(15);
      hdr.write('3.3', 0, 'ascii');
      body = Buffer.concat([hdr, enc]);
    } else {
      body = enc;
    }
  }

  const tailLen = version === '3.4' ? 32 + 4 : 4 + 4;
  const header = Buffer.alloc(16);
  header.writeUInt32BE(PREFIX_55AA, 0);
  header.writeUInt32BE(seqNo, 4);
  header.writeUInt32BE(cmd, 8);
  header.writeUInt32BE(body.length + tailLen, 12);

  const preTail = Buffer.concat([header, body]);
  let checkBuf;
  if (version === '3.4') {
    checkBuf = hmacSha256(keyBuf, preTail);
  } else {
    checkBuf = Buffer.alloc(4);
    checkBuf.writeUInt32BE(crc32(preTail), 0);
  }
  const suffix = Buffer.alloc(4);
  suffix.writeUInt32BE(SUFFIX_AA55, 0);
  return Buffer.concat([preTail, checkBuf, suffix]);
}

export function unpackTuyaMessage(buf, { version = '3.3', keyBuf, isHandshake = false, hasRetCode = true }) {
  if (buf.length < 20) throw new Error('Paquete Tuya demasiado corto');
  const prefix = buf.readUInt32BE(0);

  if (prefix === PREFIX_6699) {
    const aad = buf.subarray(4, 18);
    const seqNo = aad.readUInt32BE(2);
    const cmd = aad.readUInt32BE(6);
    const payloadLen = aad.readUInt32BE(10);
    const body = buf.subarray(18, 18 + payloadLen);
    const iv = body.subarray(0, 12);
    const tag = body.subarray(body.length - 16);
    const ciphertext = body.subarray(12, body.length - 16);
    const decrypted = aesGcmDecrypt(keyBuf, iv, ciphertext, tag, aad);
    const retCode = hasRetCode && decrypted.length >= 4 ? decrypted.readUInt32BE(0) : 0;
    let payload = hasRetCode && decrypted.length >= 4 ? decrypted.subarray(4) : decrypted;
    if (!isHandshake && payload.subarray(0, 3).toString('ascii') === '3.4') {
      payload = payload.subarray(15);
    }
    return { seqNo, cmd, retCode, payload };
  }

  if (prefix === PREFIX_55AA) {
    const seqNo = buf.readUInt32BE(4);
    const cmd = buf.readUInt32BE(8);
    const len = buf.readUInt32BE(12);
    const payloadOffset = hasRetCode ? 20 : 16;
    const retCode = hasRetCode ? buf.readUInt32BE(16) : 0;
    const tailSize = version === '3.4' ? 36 : 8;
    const rawData = buf.subarray(payloadOffset, 16 + len - tailSize);
    let payload = rawData;

    if (version === '3.4') {
      if (rawData.length > 0) {
        payload = aesEcbDecrypt(keyBuf, rawData);
        if (!isHandshake && payload.subarray(0, 3).toString('ascii') === '3.4') {
          payload = payload.subarray(15);
        }
      }
    } else if (version === '3.3' && rawData.length > 0) {
      let cipherPart = rawData;
      if (cipherPart.subarray(0, 3).toString('ascii') === '3.3') {
        cipherPart = cipherPart.subarray(15);
      }
      if (cipherPart.length > 0) {
        payload = aesEcbDecrypt(keyBuf, cipherPart);
      }
    }
    return { seqNo, cmd, retCode, payload };
  }

  throw new Error(`Prefijo desconocido: 0x${prefix.toString(16)}`);
}

export function decryptUdpDiscoveryPacket(buf) {
  try {
    const prefix = buf.readUInt32BE(0);
    if (prefix === PREFIX_55AA && buf.length > 28) {
      const len = buf.readUInt32BE(12);
      const encrypted = buf.subarray(20, 16 + len - 8);
      if (encrypted.length > 0 && encrypted[0] === 0x7b) {
        return JSON.parse(encrypted.toString('utf8'));
      }
      const dec = aesEcbDecrypt(TUYA_UDP_KEY, encrypted);
      return JSON.parse(dec.toString('utf8'));
    }
    if (prefix === PREFIX_6699 && buf.length > 48) {
      const aad = buf.subarray(4, 18);
      const len = aad.readUInt32BE(10);
      const body = buf.subarray(18, 18 + len);
      const iv = body.subarray(0, 12);
      const tag = body.subarray(body.length - 16);
      const ct = body.subarray(12, body.length - 16);
      const dec = aesGcmDecrypt(TUYA_UDP_KEY, iv, ct, tag, aad);
      const jsonStart = dec.indexOf('{');
      return JSON.parse(dec.subarray(Math.max(0, jsonStart)).toString('utf8'));
    }
  } catch {
    return null;
  }
  return null;
}

export async function discoverLanDevices(timeoutMs = 3000) {
  const found = new Map();
  const ports = [6666, 6667, 7000];
  const sockets = [];

  await new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    for (const port of ports) {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => {});
      sock.on('message', (msg, rinfo) => {
        const parsed = decryptUdpDiscoveryPacket(msg);
        if (parsed && parsed.ip) {
          found.set(parsed.gwId || rinfo.address, {
            ip: parsed.ip || rinfo.address,
            port: 6668,
            driverHint: 'tuya-lan',
            deviceId: parsed.gwId,
            version: String(parsed.version || '3.4'),
            productKey: parsed.productKey,
            rawSummary: `UDP:${port} (${parsed.productKey || 'Tuya'})`
          });
        }
      });
      try {
        sock.bind(port);
        sockets.push(sock);
      } catch {
        sock.close();
      }
    }
    void timer;
  });

  for (const s of sockets) {
    try {
      s.close();
    } catch {
      // ignore
    }
  }
  return Array.from(found.values());
}

export async function sendTuyaLanDps({
  ip,
  port = 6668,
  deviceId,
  localSecret,
  version = '3.4',
  dps
}) {
  const guard = isAllowedLocalHost(ip);
  if (!guard.allowed) {
    return { ok: false, blocked: true, error: guard.reason };
  }
  if (!localSecret || localSecret.length < 16) {
    return {
      ok: false,
      blocked: false,
      error: 'Falta Local Key de 16 caracteres para cifrar el paquete Tuya.'
    };
  }

  const localKey = Buffer.from(localSecret.slice(0, 16), 'utf8');
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(3500);

    let step = version === '3.4' || version === '3.5' ? 'neg1' : 'cmd';
    let seqNo = 1;
    const localNonce = crypto.randomBytes(16);
    let sessionKey = localKey;
    let txHex = '';
    let rxHex = '';

    const sendCommandPacket = () => {
      const t = Math.floor(Date.now() / 1000);
      const payloadJson =
        version === '3.4' || version === '3.5'
          ? JSON.stringify({ protocol: 5, t, data: { dps } })
          : JSON.stringify({ gwId: deviceId, devId: deviceId, uid: deviceId, t: String(t), dps });
      const cmd = version === '3.4' || version === '3.5' ? TUYA_CMD.CONTROL_NEW : TUYA_CMD.CONTROL;
      const pkt = packTuyaMessage({
        seqNo: seqNo++,
        cmd,
        payloadBuf: Buffer.from(payloadJson, 'utf8'),
        version,
        keyBuf: sessionKey,
        isHandshake: false
      });
      txHex = pkt.toString('hex');
      socket.write(pkt);
    };

    socket.connect(port, ip, () => {
      if (step === 'neg1') {
        const pkt = packTuyaMessage({
          seqNo: seqNo++,
          cmd: TUYA_CMD.SESS_KEY_NEG_START,
          payloadBuf: localNonce,
          version,
          keyBuf: localKey,
          isHandshake: true
        });
        socket.write(pkt);
      } else {
        sendCommandPacket();
      }
    });

    socket.on('data', (chunk) => {
      rxHex = chunk.toString('hex');
      try {
        if (step === 'neg1') {
          const msg = unpackTuyaMessage(chunk, { version, keyBuf: localKey, isHandshake: true });
          const remoteNonce = msg.payload.subarray(0, 16);
          const finishHmac = hmacSha256(localKey, remoteNonce);
          const pkt = packTuyaMessage({
            seqNo: seqNo++,
            cmd: TUYA_CMD.SESS_KEY_NEG_FINISH,
            payloadBuf: finishHmac,
            version,
            keyBuf: localKey,
            isHandshake: true
          });
          sessionKey =
            version === '3.5'
              ? deriveSessionKey35(localKey, localNonce, remoteNonce)
              : deriveSessionKey34(localKey, localNonce, remoteNonce);
          step = 'cmd';
          socket.write(pkt);
          setTimeout(sendCommandPacket, 40);
          return;
        }
        socket.end();
        resolve({ ok: true, blocked: false, txHex, rxHex });
      } catch (err) {
        socket.destroy();
        resolve({
          ok: false,
          blocked: false,
          txHex,
          rxHex,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    });

    socket.on('timeout', () => {
      socket.destroy();
      resolve({ ok: false, blocked: false, txHex, rxHex, error: 'Timeout TCP en LAN (6668)' });
    });
    socket.on('error', (err) => {
      socket.destroy();
      resolve({ ok: false, blocked: false, txHex, rxHex, error: err.message });
    });
  });
}
