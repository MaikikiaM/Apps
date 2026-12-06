import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Lock,
  Radio,
  Router,
  ShieldAlert,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import { TUYA_BLOCKED_DOMAINS } from '../constants/scenes';
import type {
  AuditPacketEntry,
  DiscoveredLanDevice,
  StripProfile
} from '../types/led';

interface Props {
  activeStrip: StripProfile;
  bridgeUrl: string;
  auditLog: AuditPacketEntry[];
  blockedCount: number;
  discoveredDevices: DiscoveredLanDevice[];
  scanning: boolean;
  onScanLan: () => void;
  onApplyDiscoveredDevice: (dev: DiscoveredLanDevice) => void;
  onTestFirewall: (host: string) => void;
  onClearLog: () => void;
  onExportLog: () => void;
  onMarkIsolated: (verified: boolean) => void;
  onUpdateBridgeUrl: (url: string) => void;
}

export function PrivacyAuditTab({
  activeStrip,
  bridgeUrl,
  auditLog,
  blockedCount,
  discoveredDevices,
  scanning,
  onScanLan,
  onApplyDiscoveredDevice,
  onTestFirewall,
  onClearLog,
  onExportLog,
  onMarkIsolated,
  onUpdateBridgeUrl
}: Props) {
  const [subTab, setSubTab] = useState<'audit' | 'isolation' | 'scanner'>('audit');
  const [testHost, setTestHost] = useState('mq.mb.tuyaeu.com');
  const [copiedMsg, setCopiedMsg] = useState('');

  const copyText = (txt: string, label: string) => {
    void navigator.clipboard?.writeText(txt);
    setCopiedMsg(`Copiado: ${label}`);
    setTimeout(() => setCopiedMsg(''), 2000);
  };

  return (
    <div className="tab-stack">
      {/* Banner de Estado de Seguridad */}
      <div className="security-hero-card">
        <div className="security-hero-top">
          <div className="shield-circle">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h3>Control Total y Cero Telemetría</h3>
            <p>
              La app bloquea cualquier conexión a Internet (solo RFC1918 LAN). Intentos externos
              bloqueados: <strong>{blockedCount}</strong>
            </p>
          </div>
        </div>
        <div className="security-badges">
          <span className="sec-badge ok">CSP Sin Internet</span>
          <span className="sec-badge ok">Socket Guard RFC1918</span>
          <span className={`sec-badge ${activeStrip.isolatedVerified ? 'ok' : 'warn'}`}>
            {activeStrip.isolatedVerified
              ? 'Tira Aislada en Router ✓'
              : 'Pendiente aislar caja QUIGG'}
          </span>
        </div>
      </div>

      <div className="segmented-pills">
        <button
          type="button"
          className={subTab === 'audit' ? 'active' : ''}
          onClick={() => setSubTab('audit')}
        >
          <Activity size={15} /> Log Paquetes ({auditLog.length})
        </button>
        <button
          type="button"
          className={subTab === 'scanner' ? 'active' : ''}
          onClick={() => setSubTab('scanner')}
        >
          <Radio size={15} /> Escáner LAN
        </button>
        <button
          type="button"
          className={subTab === 'isolation' ? 'active' : ''}
          onClick={() => setSubTab('isolation')}
        >
          <Lock size={15} /> Cortar Salida LED
        </button>
      </div>

      {/* AUDITORÍA FORENSE EN TIEMPO REAL */}
      {subTab === 'audit' && (
        <>
          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Prueba del Cortafuegos Integrado</span>
            </div>
            <p className="hint-text">
              Comprueba en directo que la aplicación rechaza cualquier destino fuera de tu red
              doméstica (como servidores chinos de Tuya o IPs públicas):
            </p>
            <div className="inline-action-row">
              <input
                type="text"
                value={testHost}
                onChange={(e) => setTestHost(e.target.value)}
                placeholder="mq.mb.tuyaeu.com o 8.8.8.8"
              />
              <button
                type="button"
                className="chip-btn"
                onClick={() => onTestFirewall(testHost)}
              >
                Probar Bloqueo
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Registro Forense de Tráfico</span>
              <div className="actions-mini">
                <button type="button" className="chip-btn" onClick={onExportLog}>
                  <Download size={13} /> Exportar
                </button>
                <button type="button" className="chip-btn" onClick={onClearLog}>
                  <Trash2 size={13} /> Limpiar
                </button>
              </div>
            </div>

            <div className="audit-log-list">
              {auditLog.length === 0 && (
                <p className="hint-text">Aún no hay paquetes registrados. Mueve un control arriba.</p>
              )}
              {auditLog.map((entry) => (
                <div key={entry.id} className={`audit-entry dir-${entry.direction.toLowerCase()}`}>
                  <div className="audit-entry-head">
                    <span className={`dir-pill ${entry.direction.toLowerCase()}`}>
                      {entry.direction}
                    </span>
                    <span className="audit-time">{entry.timestamp}</span>
                    <span className="audit-target">{entry.target}</span>
                    <span className="audit-bytes">{entry.bytes} B</span>
                  </div>
                  <div className="audit-summary">
                    <strong>{entry.protocol}:</strong> {entry.summary}
                  </div>
                  {entry.rawPayload && (
                    <pre className="audit-raw">{entry.rawPayload}</pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ESCÁNER LAN */}
      {subTab === 'scanner' && (
        <div className="card">
          <div className="card-header-row">
            <span className="card-title">Descubrir Tira en Wi-Fi Local</span>
            <button
              type="button"
              className="primary-btn compact"
              disabled={scanning}
              onClick={onScanLan}
            >
              <Radio size={14} /> {scanning ? 'Escaneando...' : 'Escanear Red'}
            </button>
          </div>
          <p className="hint-text">
            Escucha broadcasts UDP 6666/6667 (Tuya/QUIGG) y sondea WLED/OpenBeken en tu LAN. En PC
            requiere el puente local (<code>npm run bridge</code>).
          </p>

          <label className="input-group">
            <span>URL Puente PC (solo si usas navegador en ordenador)</span>
            <input
              type="text"
              value={bridgeUrl}
              onChange={(e) => onUpdateBridgeUrl(e.target.value)}
            />
          </label>

          <div className="discovered-list">
            {discoveredDevices.length === 0 ? (
              <p className="hint-text">
                Pulsa &quot;Escanear Red&quot; con la tira encendida en el mismo Wi-Fi de 2.4 GHz.
              </p>
            ) : (
              discoveredDevices.map((dev, i) => (
                <div key={`${dev.ip}-${i}`} className="discovered-item">
                  <div>
                    <strong>
                      {dev.name || dev.driverHint.toUpperCase()} · {dev.ip}:{dev.port}
                    </strong>
                    <small>
                      {dev.deviceId ? `ID: ${dev.deviceId} · ` : ''}
                      {dev.version ? `v${dev.version} · ` : ''}
                      {dev.rawSummary}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="primary-btn compact"
                    onClick={() => onApplyDiscoveredDevice(dev)}
                  >
                    Vincular
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CENTRO DE AISLAMIENTO HARDWARE QUIGG */}
      {subTab === 'isolation' && (
        <div className="tab-stack">
          <div className="card">
            <div className="card-header-row">
              <span className="card-title">
                <ShieldAlert size={16} /> Cómo evitar que el LED envíe datos fuera
              </span>
            </div>
            <p className="hint-text">
              Esta app móvil nunca envía nada a Internet. Pero dentro de la cajita blanca de
              QUIGG hay un chip Wi-Fi (normalmente Tuya/Beken BK7231N) con firmware de fábrica.
              Tienes <strong>3 niveles de blindaje</strong> de menor a mayor control físico:
            </p>
            <label className="toggle-inline isolation-check">
              <input
                type="checkbox"
                checked={activeStrip.isolatedVerified}
                onChange={(e) => onMarkIsolated(e.target.checked)}
              />
              <CheckCircle2 size={16} />
              <span>He aislado esta tira en mi router o he sustituido su firmware/hardware</span>
            </label>
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">
                <Router size={16} /> Nivel 1: Cortar Internet en tu Router (Sin abrir nada)
              </span>
              <button
                type="button"
                className="chip-btn"
                onClick={() =>
                  copyText(TUYA_BLOCKED_DOMAINS.join('\n'), 'Lista dominios Tuya')
                }
              >
                <Copy size={13} /> Copiar dominios
              </button>
            </div>
            <ol className="guide-steps">
              <li>
                Conecta la tira a tu Wi-Fi 2.4 GHz (puedes obtener su <code>Device ID</code> y{' '}
                <code>Local Key</code> con el script local o una única vinculación temporal).
              </li>
              <li>
                Entra en tu router (<code>192.168.1.1</code> o <code>192.168.0.1</code>), asigna IP
                fija por DHCP a la MAC de la tira y activa <strong>Bloqueo de acceso a Internet / Control parental WAN</strong> para esa MAC/IP.
              </li>
              <li>
                Si usas Pi-hole / AdGuard Home, bloquea también todos estos dominios:
              </li>
            </ol>
            <pre className="audit-raw">{TUYA_BLOCKED_DOMAINS.join('\n')}</pre>
            {copiedMsg && <div className="ok-toast">{copiedMsg}</div>}
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">
                <Cpu size={16} /> Nivel 2: Borrar el firmware chino (OpenBeken)
              </span>
            </div>
            <p className="hint-text">
              Si abres la cajita blanca QUIGG y ves un módulo <code>CB3S</code>, <code>CBU</code>{' '}
              o <code>BK7231N</code>, puedes flashear <strong>OpenBeken</strong> (código abierto)
              por Tuya-Cloudcutter o adaptador USB-TTL 3.3V (<code>TX/RX/GND/3.3V</code>). El chip
              queda 100% limpio sin código propietario y lo controlas desde la pestaña Tiras en modo{' '}
              <code>OpenBeken</code>.
            </p>
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">
                <Cpu size={16} /> Nivel 3 (Inviolable): Controlador ESP32 + WLED a 24V
              </span>
            </div>
            <p className="hint-text">
              Tu tira QUIGG funciona a <strong>24V DC (3W/m = 18W máx, 0.75A)</strong> con 3 cables
              hacia los LEDs (<code>+24V</code>, <code>DATA</code>, <code>GND</code>). Puedes
              guardar la cajita blanca en un cajón y sustituirla por un <strong>ESP32 (~5 €)</strong>{' '}
              con <strong>WLED</strong> + reductor DC-DC 24V→5V:
            </p>
            <pre className="audit-raw">
{`Fuente QUIGG 24V (1A) ─┬─► +24V directo a la tira LED (cable V+)
                       ├─► Buck 24V→5V ─► VIN + GND del ESP32
                       └─► GND común (Fuente + ESP32 + Tira LED)
ESP32 GPIO16 (+ resistencia 330Ω) ──────► Pin DATA de la tira RGBIC`}
            </pre>
            <p className="hint-text">
              Selecciona <code>WLED Nativo</code> en esta app y tendrás control instantáneo,
              efectos a 60 fps y cero hardware chino conectado a tu Wi-Fi.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
