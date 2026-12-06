import type {
  AuditPacketEntry,
  DiscoveredLanDevice,
  ScenePreset,
  StripLiveState,
  StripProfile
} from '../types/led';
import { isAllowedLocalTarget } from '../protocol/networkGuard';
import { buildDeviceCommandPayload } from '../protocol/payloadBuilders';

export interface QuiggNativeInterface {
  isAvailable(): boolean;
  sendTuyaCommand(
    ip: string,
    port: number,
    deviceId: string,
    localSecret: string,
    version: string,
    dpsJson: string
  ): string;
  queryTuyaStatus(
    ip: string,
    port: number,
    deviceId: string,
    localSecret: string,
    version: string
  ): string;
  sendLocalHttp(method: string, url: string, body: string): string;
  scanLanDevices(timeoutMs: number): string;
  saveDurableBackup(json: string): boolean;
  loadDurableBackup(): string;
  exportBackupToDownloads(filename: string, content: string): string;
}

declare global {
  interface Window {
    QuiggNative?: QuiggNativeInterface;
  }
}

export function isAndroidNativeAvailable(): boolean {
  try {
    return Boolean(window.QuiggNative && window.QuiggNative.isAvailable());
  } catch {
    return false;
  }
}

function nowTimeStr(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function createAuditEntry(
  partial: Omit<AuditPacketEntry, 'id' | 'timestamp'>
): AuditPacketEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: nowTimeStr(),
    ...partial
  };
}

export interface DispatchOutcome {
  ok: boolean;
  blocked: boolean;
  entries: AuditPacketEntry[];
  error?: string;
}

export async function dispatchStripCommand(
  strip: StripProfile,
  state: StripLiveState,
  bridgeUrl: string,
  scene?: ScenePreset
): Promise<DispatchOutcome> {
  const payload = buildDeviceCommandPayload(strip, state, scene);
  const entries: AuditPacketEntry[] = [];

  if (strip.driver === 'simulator') {
    entries.push(
      createAuditEntry({
        direction: 'TX',
        target: payload.targetUrlOrPort,
        protocol: payload.protocol,
        summary: payload.summary,
        rawPayload: payload.rawPreview,
        bytes: payload.rawPreview.length
      })
    );
    return { ok: true, blocked: false, entries };
  }

  // Guardia estricto de red local ANTES de abrir cualquier socket o fetch
  const ipCheck = isAllowedLocalTarget(strip.ip);
  if (!ipCheck.allowed) {
    entries.push(
      createAuditEntry({
        direction: 'BLOCKED',
        target: strip.ip,
        protocol: payload.protocol,
        summary: ipCheck.reason,
        rawPayload: payload.rawPreview,
        bytes: 0
      })
    );
    return { ok: false, blocked: true, entries, error: ipCheck.reason };
  }

  // 1. Modo APK Android Nativo (sockets TCP/UDP/HTTP directos en LAN sin CORS)
  if (isAndroidNativeAvailable() && window.QuiggNative) {
    try {
      if (strip.driver === 'tuya-lan') {
        const resRaw = window.QuiggNative.sendTuyaCommand(
          strip.ip,
          strip.port || 6668,
          strip.deviceId,
          strip.localSecret,
          strip.tuyaVersion,
          JSON.stringify(payload.tuyaDps ?? {})
        );
        const res = JSON.parse(resRaw) as {
          ok: boolean;
          blocked?: boolean;
          txHex?: string;
          rxHex?: string;
          error?: string;
        };
        if (res.blocked) {
          entries.push(
            createAuditEntry({
              direction: 'BLOCKED',
              target: `${strip.ip}:${strip.port}`,
              protocol: payload.protocol,
              summary: res.error || 'Bloqueado por guardia Java LAN',
              rawPayload: payload.rawPreview,
              bytes: 0
            })
          );
          return { ok: false, blocked: true, entries, error: res.error };
        }
        entries.push(
          createAuditEntry({
            direction: 'TX',
            target: `${strip.ip}:${strip.port || 6668}`,
            protocol: payload.protocol,
            summary: payload.summary,
            rawPayload: `${payload.rawPreview}\nHEX: ${res.txHex || '-'}`,
            bytes: res.txHex ? res.txHex.length / 2 : payload.rawPreview.length
          })
        );
        if (res.rxHex) {
          entries.push(
            createAuditEntry({
              direction: 'RX',
              target: `${strip.ip}:${strip.port || 6668}`,
              protocol: payload.protocol,
              summary: res.ok ? 'ACK recibido de la tira' : `Error dispositivo: ${res.error}`,
              rawPayload: `HEX: ${res.rxHex}`,
              bytes: res.rxHex.length / 2
            })
          );
        }
        return { ok: Boolean(res.ok), blocked: false, entries, error: res.error };
      }

      // WLED / OpenBeken / ESPHome por HTTP nativo Android
      const httpResRaw = window.QuiggNative.sendLocalHttp(
        payload.httpMethod || 'POST',
        payload.targetUrlOrPort,
        payload.httpBody || ''
      );
      const httpRes = JSON.parse(httpResRaw) as {
        ok: boolean;
        blocked?: boolean;
        status?: number;
        body?: string;
        error?: string;
      };
      if (httpRes.blocked) {
        entries.push(
          createAuditEntry({
            direction: 'BLOCKED',
            target: payload.targetUrlOrPort,
            protocol: payload.protocol,
            summary: httpRes.error || 'URL bloqueada por LocalNetworkGuard',
            rawPayload: payload.rawPreview,
            bytes: 0
          })
        );
        return { ok: false, blocked: true, entries, error: httpRes.error };
      }
      entries.push(
        createAuditEntry({
          direction: 'TX',
          target: payload.targetUrlOrPort,
          protocol: payload.protocol,
          summary: payload.summary,
          rawPayload: payload.rawPreview,
          bytes: payload.rawPreview.length
        })
      );
      entries.push(
        createAuditEntry({
          direction: 'RX',
          target: payload.targetUrlOrPort,
          protocol: payload.protocol,
          summary: `HTTP ${httpRes.status ?? 0}`,
          rawPayload: httpRes.body || httpRes.error || '',
          bytes: (httpRes.body || '').length
        })
      );
      return { ok: Boolean(httpRes.ok), blocked: false, entries, error: httpRes.error };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      entries.push(
        createAuditEntry({
          direction: 'INFO',
          target: payload.targetUrlOrPort,
          protocol: payload.protocol,
          summary: `Error puente nativo: ${msg}`,
          rawPayload: payload.rawPreview,
          bytes: 0
        })
      );
      return { ok: false, blocked: false, entries, error: msg };
    }
  }

  // 2. Modo Navegador PC + Puente Local (`server/lan-bridge.mjs` en 127.0.0.1:8787)
  const bridgeCheck = isAllowedLocalTarget(bridgeUrl);
  if (!bridgeCheck.allowed) {
    entries.push(
      createAuditEntry({
        direction: 'BLOCKED',
        target: bridgeUrl,
        protocol: 'Bridge HTTP',
        summary: bridgeCheck.reason,
        rawPayload: '',
        bytes: 0
      })
    );
    return { ok: false, blocked: true, entries, error: bridgeCheck.reason };
  }

  entries.push(
    createAuditEntry({
      direction: 'TX',
      target: payload.targetUrlOrPort,
      protocol: payload.protocol,
      summary: payload.summary,
      rawPayload: payload.rawPreview,
      bytes: payload.rawPreview.length
    })
  );

  try {
    const resp = await fetch(`${bridgeUrl.replace(/\/$/, '')}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strip, payload })
    });
    const data = (await resp.json()) as {
      ok: boolean;
      rxSummary?: string;
      rxRaw?: string;
      error?: string;
    };
    entries.push(
      createAuditEntry({
        direction: 'RX',
        target: payload.targetUrlOrPort,
        protocol: payload.protocol,
        summary: data.rxSummary || (data.ok ? 'Confirmado por puente LAN' : data.error || 'Error'),
        rawPayload: data.rxRaw || data.error || '',
        bytes: (data.rxRaw || '').length
      })
    );
    return { ok: Boolean(data.ok), blocked: false, entries, error: data.error };
  } catch {
    entries.push(
      createAuditEntry({
        direction: 'INFO',
        target: bridgeUrl,
        protocol: payload.protocol,
        summary: 'Puente PC offline (usa APK en móvil o ejecuta `npm run bridge` en PC).',
        rawPayload: payload.rawPreview,
        bytes: 0
      })
    );
    return {
      ok: false,
      blocked: false,
      entries,
      error: 'Puente local no conectado; en Android usa el APK o inicia `npm run bridge`.'
    };
  }
}

export async function scanLanForDevices(
  bridgeUrl: string,
  timeoutMs = 3000
): Promise<{ devices: DiscoveredLanDevice[]; log: AuditPacketEntry }> {
  if (isAndroidNativeAvailable() && window.QuiggNative) {
    try {
      const raw = window.QuiggNative.scanLanDevices(timeoutMs);
      const parsed = JSON.parse(raw) as { devices?: DiscoveredLanDevice[]; note?: string };
      const devices = parsed.devices ?? [];
      return {
        devices,
        log: createAuditEntry({
          direction: 'RX',
          target: 'UDP 6666/6667 + LAN',
          protocol: 'Escáner LAN Nativo',
          summary: `Encontrados ${devices.length} dispositivo(s) en la red local.`,
          rawPayload: JSON.stringify(devices, null, 2),
          bytes: raw.length
        })
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        devices: [],
        log: createAuditEntry({
          direction: 'INFO',
          target: 'LAN',
          protocol: 'Escáner LAN Nativo',
          summary: `Error escaneando: ${msg}`,
          rawPayload: msg,
          bytes: 0
        })
      };
    }
  }

  const bridgeCheck = isAllowedLocalTarget(bridgeUrl);
  if (!bridgeCheck.allowed) {
    return {
      devices: [],
      log: createAuditEntry({
        direction: 'BLOCKED',
        target: bridgeUrl,
        protocol: 'Escáner LAN',
        summary: bridgeCheck.reason,
        rawPayload: '',
        bytes: 0
      })
    };
  }

  try {
    const resp = await fetch(
      `${bridgeUrl.replace(/\/$/, '')}/api/discover?timeoutMs=${timeoutMs}`
    );
    const data = (await resp.json()) as { devices?: DiscoveredLanDevice[] };
    const devices = data.devices ?? [];
    return {
      devices,
      log: createAuditEntry({
        direction: 'RX',
        target: 'UDP 6666/6667 + mDNS/HTTP',
        protocol: 'Escáner Puente PC',
        summary: `Encontrados ${devices.length} dispositivo(s) en la LAN.`,
        rawPayload: JSON.stringify(devices, null, 2),
        bytes: JSON.stringify(devices).length
      })
    };
  } catch {
    return {
      devices: [],
      log: createAuditEntry({
        direction: 'INFO',
        target: bridgeUrl,
        protocol: 'Escáner LAN',
        summary: 'Ejecuta `npm run bridge` en tu PC o usa el APK Android para escanear UDP 6666/6667.',
        rawPayload: 'Puente PC inactivo',
        bytes: 0
      })
    };
  }
}

export function testFirewallGuardAttempt(
  testHost: string
): AuditPacketEntry {
  const check = isAllowedLocalTarget(testHost);
  return createAuditEntry({
    direction: check.allowed ? 'INFO' : 'BLOCKED',
    target: testHost,
    protocol: 'LocalNetworkGuard',
    summary: check.reason,
    rawPayload: `allowed=${check.allowed} host=${check.normalizedHost}`,
    bytes: 0
  });
}
