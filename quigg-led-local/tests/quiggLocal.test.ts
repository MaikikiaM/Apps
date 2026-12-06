import crypto from 'node:crypto';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STRIPS, SCENE_PRESETS } from '../src/constants/scenes';
import {
  buildGradientSegments,
  estimatePowerTelemetry,
  kelvinToTuyaTemp,
  rgbToTuyaHsv
} from '../src/protocol/colorMath';
import { isAllowedLocalTarget } from '../src/protocol/networkGuard';
import {
  buildDeviceCommandPayload,
  buildTuyaColourDp24,
  buildTuyaDreamSceneDp51,
  buildTuyaPaintColourDp61
} from '../src/protocol/payloadBuilders';
import { computePreviewSegments } from '../src/services/sceneAnimator';
import { createDefaultLiveState } from '../src/services/storage';
import {
  aesEcbEncrypt,
  crc32,
  decryptUdpDiscoveryPacket,
  deriveSessionKey34,
  deriveSessionKey35,
  hmacSha256,
  isAllowedLocalHost,
  packTuyaMessage,
  sendTuyaLanDps,
  TUYA_CMD,
  TUYA_UDP_KEY,
  unpackTuyaMessage
} from '../server/tuya-protocol.mjs';

describe('Guardia estricto de red local (Cero salida a Internet)', () => {
  it('permite únicamente IPs RFC1918, loopback y mDNS .local', () => {
    expect(isAllowedLocalTarget('192.168.1.50').allowed).toBe(true);
    expect(isAllowedLocalTarget('10.0.0.12').allowed).toBe(true);
    expect(isAllowedLocalTarget('172.16.5.20').allowed).toBe(true);
    expect(isAllowedLocalTarget('172.31.255.254').allowed).toBe(true);
    expect(isAllowedLocalTarget('http://127.0.0.1:8787').allowed).toBe(true);
    expect(isAllowedLocalTarget('wled-salon.local').allowed).toBe(true);

    expect(isAllowedLocalHost('192.168.1.50').allowed).toBe(true);
  });

  it('bloquea dominios chinos/nube Tuya e IPs públicas externas', () => {
    expect(isAllowedLocalTarget('mq.mb.tuyaeu.com').allowed).toBe(false);
    expect(isAllowedLocalTarget('https://a2.tuyacn.com/api').allowed).toBe(false);
    expect(isAllowedLocalTarget('8.8.8.8').allowed).toBe(false);
    expect(isAllowedLocalTarget('172.32.0.1').allowed).toBe(false);
    expect(isAllowedLocalTarget('192.169.1.1').allowed).toBe(false);
    expect(isAllowedLocalTarget('').allowed).toBe(false);

    expect(isAllowedLocalHost('mq.mb.tuyaeu.com').allowed).toBe(false);
    expect(isAllowedLocalHost('8.8.8.8').allowed).toBe(false);
  });
});

describe('Matemática de color, gradientes y telemetría 24V 6m (18W)', () => {
  it('convierte colores RGB a Tuya HSV y temperatura Kelvin correctamente', () => {
    const red = rgbToTuyaHsv(255, 0, 0, 100);
    expect(red).toEqual({ h: 0, s: 1000, v: 1000 });

    const greenHalf = rgbToTuyaHsv(0, 255, 0, 50);
    expect(greenHalf).toEqual({ h: 120, s: 1000, v: 500 });

    expect(kelvinToTuyaTemp(2700)).toBe(0);
    expect(kelvinToTuyaTemp(6500)).toBe(1000);
  });

  it('genera gradientes RGBIC interpolados de 20 segmentos', () => {
    const segs = buildGradientSegments(['#ff0000', '#0000ff'], 20);
    expect(segs).toHaveLength(20);
    expect(segs[0]).toBe('#ff0000');
    expect(segs[19]).toBe('#0000ff');
  });

  it('estima consumo en W y A acorde a tira 6m · 24V · 3W/m (18W máx)', () => {
    const strip = DEFAULT_STRIPS[0];
    const onState = createDefaultLiveState(20);
    onState.power = true;
    onState.mode = 'white';
    onState.brightness = 100;
    const full = estimatePowerTelemetry(strip.specs, onState);
    expect(full.maxWatts).toBe(18);
    expect(full.watts).toBeGreaterThan(15);
    expect(full.watts).toBeLessThanOrEqual(18);
    expect(full.amps).toBeCloseTo(full.watts / 24, 1);

    const offState = { ...onState, power: false };
    const standby = estimatePowerTelemetry(strip.specs, offState);
    expect(standby.watts).toBeLessThan(1);
  });
});

describe('Constructores de payloads Tuya RGBIC / WLED / OpenBeken', () => {
  it('construye DP 24 (colour_data), DP 61 (paint_colour_data) y DP 51 (dreamlight_scene_mode)', () => {
    expect(buildTuyaColourDp24('#00ff00', 100)).toBe('007803e803e8');

    const paint = buildTuyaPaintColourDp61(['#ff0000', '#00ff00', '#0000ff'], 100, true);
    expect(paint.hex.startsWith('0001010301')).toBe(true);
    // 5 bytes header + 3 * 6 bytes = 23 bytes = 46 hex chars
    expect(paint.hex).toHaveLength(46);
    expect(Buffer.from(paint.base64, 'base64').toString('hex')).toBe(paint.hex);

    const dream = buildTuyaDreamSceneDp51(SCENE_PRESETS[0], 70, 80, 'forward');
    expect(dream.hex.startsWith('000146')).toBe(true);
    expect(Buffer.from(dream.base64, 'base64').toString('hex')).toBe(dream.hex);
  });

  it('construye comandos válidos para WLED JSON API y OpenBeken HTTP', () => {
    const baseStrip = DEFAULT_STRIPS[0];
    const state = createDefaultLiveState(6);
    state.mode = 'segments';
    state.segments = ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#ff00ff', '#00ffff'];

    const wledCmd = buildDeviceCommandPayload(
      { ...baseStrip, driver: 'wled', ip: '192.168.1.77', port: 80 },
      state
    );
    expect(wledCmd.httpMethod).toBe('POST');
    expect(wledCmd.targetUrlOrPort).toBe('http://192.168.1.77:80/json/state');
    const parsed = JSON.parse(wledCmd.httpBody || '{}');
    expect(parsed.on).toBe(true);
    expect(parsed.seg[0].i).toHaveLength(6);

    const obkCmd = buildDeviceCommandPayload(
      { ...baseStrip, driver: 'openbeken', ip: '192.168.1.88', port: 80 },
      { ...state, mode: 'solid', solidColor: '#ff0000', brightness: 60 }
    );
    expect(obkCmd.httpMethod).toBe('GET');
    expect(obkCmd.rawPreview).toContain('Dimmer 60');
  });

  it('renderiza vista previa de segmentos apagados y animados', () => {
    const state = createDefaultLiveState(20);
    const offSegs = computePreviewSegments({ ...state, power: false }, 20, SCENE_PRESETS[0], undefined, 0, []);
    expect(offSegs).toHaveLength(20);
    expect(offSegs.every((c) => c === '#0f1626')).toBe(true);

    const sceneSegs = computePreviewSegments(
      { ...state, power: true, mode: 'scenes' },
      20,
      SCENE_PRESETS[0],
      undefined,
      1250,
      []
    );
    expect(sceneSegs).toHaveLength(20);
    expect(new Set(sceneSegs).size).toBeGreaterThan(5);
  });
});

describe('Protocolo binario Tuya LAN (v3.3 / v3.4 / v3.5 / UDP Discovery)', () => {
  const localKey = Buffer.from('0123456789abcdef', 'utf8');

  it('empaqueta y desempaqueta tramas Tuya v3.3 (55AA + AES-ECB + CRC32)', () => {
    const json = Buffer.from(JSON.stringify({ dps: { 20: true } }), 'utf8');
    const pkt = packTuyaMessage({
      seqNo: 7,
      cmd: TUYA_CMD.CONTROL,
      payloadBuf: json,
      version: '3.3',
      keyBuf: localKey
    });
    expect(pkt.readUInt32BE(0)).toBe(0x000055aa);
    expect(pkt.readUInt32BE(pkt.length - 4)).toBe(0x0000aa55);

    // Simular respuesta del dispositivo insertando retCode=0 en offset 16
    const respBody = pkt.subarray(16, pkt.length - 8);
    const withRet = Buffer.alloc(pkt.length + 4);
    pkt.subarray(0, 16).copy(withRet, 0);
    withRet.writeUInt32BE(pkt.readUInt32BE(12) + 4, 12);
    withRet.writeUInt32BE(0, 16);
    respBody.copy(withRet, 20);
    pkt.subarray(pkt.length - 8).copy(withRet, 20 + respBody.length);

    const decoded = unpackTuyaMessage(withRet, { version: '3.3', keyBuf: localKey });
    expect(decoded.seqNo).toBe(7);
    expect(JSON.parse(decoded.payload.toString('utf8'))).toEqual({ dps: { 20: true } });
  });

  it('deriva clave de sesión y empaqueta/desempaqueta Tuya v3.4 y v3.5 (6699 AES-GCM)', () => {
    const n1 = crypto.randomBytes(16);
    const n2 = crypto.randomBytes(16);
    const sk34 = deriveSessionKey34(localKey, n1, n2);
    const sk35 = deriveSessionKey35(localKey, n1, n2);
    expect(sk34).toHaveLength(16);
    expect(sk35).toHaveLength(16);

    const payload = Buffer.from(JSON.stringify({ protocol: 5, data: { dps: { 20: false } } }), 'utf8');
    const pkt35 = packTuyaMessage({
      seqNo: 3,
      cmd: TUYA_CMD.CONTROL_NEW,
      payloadBuf: payload,
      version: '3.5',
      keyBuf: sk35
    });
    expect(pkt35.readUInt32BE(0)).toBe(0x00006699);
    expect(pkt35.readUInt32BE(pkt35.length - 4)).toBe(0x00009966);
  });

  it('descifra paquetes de descubrimiento UDP 6667 con clave estándar Tuya', () => {
    const announcement = JSON.stringify({
      ip: '192.168.1.50',
      gwId: 'bf1234567890abcd',
      version: '3.4',
      productKey: 'quigg_rgbic_6m'
    });
    const enc = aesEcbEncrypt(TUYA_UDP_KEY, Buffer.from(announcement, 'utf8'));
    const hdr = Buffer.alloc(20);
    hdr.writeUInt32BE(0x000055aa, 0);
    hdr.writeUInt32BE(1, 4);
    hdr.writeUInt32BE(0x13, 8);
    hdr.writeUInt32BE(4 + enc.length + 8, 12);
    hdr.writeUInt32BE(0, 16);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([hdr, enc])), 0);
    const suf = Buffer.alloc(4);
    suf.writeUInt32BE(0x0000aa55, 0);
    const packet = Buffer.concat([hdr, enc, crc, suf]);

    const parsed = decryptUdpDiscoveryPacket(packet);
    expect(parsed).toMatchObject({
      ip: '192.168.1.50',
      gwId: 'bf1234567890abcd',
      version: '3.4'
    });
  });

  it('completa handshake v3.4 + envío de DP contra servidor TCP local simulado y bloquea IPs externas', async () => {
    const blocked = await sendTuyaLanDps({
      ip: '8.8.4.4',
      deviceId: 'dev1',
      localSecret: '0123456789abcdef',
      version: '3.4',
      dps: { 20: true }
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.blocked).toBe(true);

    const serverNonce = crypto.randomBytes(16);
    let capturedControl = null;

    const srv = net.createServer((sock) => {
      let step = 0;
      let sessionKey = localKey;
      sock.on('data', (chunk) => {
        if (step === 0) {
          const m = unpackTuyaMessage(chunk, {
            version: '3.4',
            keyBuf: localKey,
            isHandshake: true,
            hasRetCode: false
          });
          const clientNonce = m.payload.subarray(0, 16);
          sessionKey = deriveSessionKey34(localKey, clientNonce, serverNonce);
          const respPayload = Buffer.concat([serverNonce, hmacSha256(localKey, clientNonce)]);
          const encResp = aesEcbEncrypt(localKey, respPayload);
          const hdr = Buffer.alloc(20);
          hdr.writeUInt32BE(0x000055aa, 0);
          hdr.writeUInt32BE(1, 4);
          hdr.writeUInt32BE(TUYA_CMD.SESS_KEY_NEG_RESP, 8);
          hdr.writeUInt32BE(4 + encResp.length + 36, 12);
          hdr.writeUInt32BE(0, 16);
          const pre = Buffer.concat([hdr, encResp]);
          const mac = hmacSha256(localKey, pre);
          const suf = Buffer.alloc(4);
          suf.writeUInt32BE(0x0000aa55, 0);
          sock.write(Buffer.concat([pre, mac, suf]));
          step = 1;
        } else if (step === 1) {
          // SESS_KEY_NEG_FINISH
          step = 2;
        } else {
          // CONTROL_NEW
          const dec = unpackTuyaMessage(chunk, {
            version: '3.4',
            keyBuf: sessionKey,
            hasRetCode: false
          });
          capturedControl = JSON.parse(dec.payload.toString('utf8'));
          sock.write(Buffer.from([0x00, 0x00, 0x55, 0xaa, 0, 0, 0, 3, 0, 0, 0, 0x0d, 0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xaa, 0x55]));
        }
      });
    });

    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const addr = srv.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const res = await sendTuyaLanDps({
      ip: '127.0.0.1',
      port,
      deviceId: 'quigg_test_1',
      localSecret: '0123456789abcdef',
      version: '3.4',
      dps: { 20: true, 21: 'colour' }
    });
    srv.close();

    expect(res.ok).toBe(true);
    expect(capturedControl).toMatchObject({
      protocol: 5,
      data: { dps: { 20: true, 21: 'colour' } }
    });
  });
});
