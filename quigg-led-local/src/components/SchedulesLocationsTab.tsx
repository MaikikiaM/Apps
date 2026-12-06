import { useState } from 'react';
import {
  Clock,
  MapPin,
  Plus,
  Settings2,
  Timer,
  Trash2
} from 'lucide-react';
import type {
  DeviceDriverType,
  ScheduleRule,
  StripLiveState,
  StripProfile,
  TuyaProtocolVersion
} from '../types/led';

interface Props {
  strips: StripProfile[];
  activeStrip: StripProfile;
  state: StripLiveState;
  schedules: ScheduleRule[];
  onSelectStrip: (id: string) => void;
  onSaveStrip: (strip: StripProfile) => void;
  onDeleteStrip: (id: string) => void;
  onStartCountdown: (minutes: number, action: 'off' | 'on') => void;
  onCancelCountdown: () => void;
  onAddSchedule: (rule: ScheduleRule) => void;
  onToggleSchedule: (id: string) => void;
  onDeleteSchedule: (id: string) => void;
}

const DAY_LABELS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

function formatRemaining(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SchedulesLocationsTab({
  strips,
  activeStrip,
  state,
  schedules,
  onSelectStrip,
  onSaveStrip,
  onDeleteStrip,
  onStartCountdown,
  onCancelCountdown,
  onAddSchedule,
  onToggleSchedule,
  onDeleteSchedule
}: Props) {
  const [subTab, setSubTab] = useState<'timers' | 'strips'>('timers');
  const [customMinutes, setCustomMinutes] = useState(45);

  // Schedule form
  const [schedLabel, setSchedLabel] = useState('Encender ambiente salón');
  const [schedHour, setSchedHour] = useState(20);
  const [schedMinute, setSchedMinute] = useState(30);
  const [schedAction, setSchedAction] = useState<'on' | 'off'>('on');
  const [schedDays, setSchedDays] = useState<number[]>([1, 2, 3, 4, 5]);

  // Edit active strip form
  const [editingStrip, setEditingStrip] = useState<StripProfile | null>(null);

  const toggleDay = (d: number) => {
    setSchedDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()
    );
  };

  const handleCreateSchedule = () => {
    const rule: ScheduleRule = {
      id: `sched-${Date.now()}`,
      stripId: activeStrip.id,
      label: schedLabel.trim() || 'Rutina LED',
      enabled: true,
      hour: schedHour,
      minute: schedMinute,
      days: schedDays.length > 0 ? schedDays : [0, 1, 2, 3, 4, 5, 6],
      action: schedAction,
      colorHex: state.solidColor,
      brightness: state.brightness
    };
    onAddSchedule(rule);
  };

  const handleAddNewStrip = () => {
    const idx = strips.length + 1;
    const created: StripProfile = {
      ...activeStrip,
      id: `quigg-strip-${Date.now()}`,
      name: `Tira LED ${idx}`,
      location: 'Nueva habitación',
      ip: `192.168.1.${50 + idx}`,
      deviceId: '',
      localSecret: ''
    };
    onSaveStrip(created);
    onSelectStrip(created.id);
    setEditingStrip(created);
  };

  const stripToEdit = editingStrip && editingStrip.id === activeStrip.id ? editingStrip : activeStrip;

  return (
    <div className="tab-stack">
      <div className="segmented-pills">
        <button
          type="button"
          className={subTab === 'timers' ? 'active' : ''}
          onClick={() => setSubTab('timers')}
        >
          <Clock size={15} /> Temporizador y Rutinas
        </button>
        <button
          type="button"
          className={subTab === 'strips' ? 'active' : ''}
          onClick={() => setSubTab('strips')}
        >
          <MapPin size={15} /> Tiras y Ubicación ({strips.length})
        </button>
      </div>

      {subTab === 'timers' && (
        <>
          <div className="card">
            <div className="card-header-row">
              <span className="card-title">
                <Timer size={16} /> Cuenta Atrás Local
              </span>
              {state.countdown.active && (
                <span className="value-badge active-pulse">
                  {state.countdown.action === 'off' ? 'Apagado' : 'Encendido'} en{' '}
                  {formatRemaining(state.countdown.remainingSeconds)}
                </span>
              )}
            </div>

            <div className="preset-row">
              {[5, 15, 30, 60, 120].map((min) => (
                <button
                  key={min}
                  type="button"
                  className="chip-btn"
                  onClick={() => onStartCountdown(min, 'off')}
                >
                  Apagar {min >= 60 ? `${min / 60}h` : `${min}m`}
                </button>
              ))}
            </div>

            <div className="inline-action-row">
              <input
                type="number"
                min={1}
                max={720}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Math.max(1, Number(e.target.value)))}
              />
              <button
                type="button"
                className="primary-btn compact"
                onClick={() => onStartCountdown(customMinutes, state.power ? 'off' : 'on')}
              >
                Iniciar ({customMinutes} min)
              </button>
              {state.countdown.active && (
                <button type="button" className="danger-btn compact" onClick={onCancelCountdown}>
                  Cancelar
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Rutinas Horarias ({activeStrip.name})</span>
            </div>

            <div className="schedule-list">
              {schedules
                .filter((r) => r.stripId === activeStrip.id)
                .map((rule) => (
                  <div key={rule.id} className="schedule-row">
                    <div>
                      <strong>
                        {String(rule.hour).padStart(2, '0')}:
                        {String(rule.minute).padStart(2, '0')} ·{' '}
                        {rule.action === 'off' ? 'Apagar' : 'Encender'}
                      </strong>
                      <div className="schedule-meta">
                        {rule.label} · {rule.days.map((d) => DAY_LABELS[d]).join(' ')}
                      </div>
                    </div>
                    <div className="schedule-actions">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => onToggleSchedule(rule.id)}
                      />
                      <button
                        type="button"
                        className="icon-danger-btn"
                        onClick={() => onDeleteSchedule(rule.id)}
                        aria-label={`Eliminar ${rule.label}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
            </div>

            <div className="divider" />
            <div className="form-grid">
              <label className="input-group">
                <span>Nombre rutina</span>
                <input
                  type="text"
                  value={schedLabel}
                  onChange={(e) => setSchedLabel(e.target.value)}
                />
              </label>
              <label className="input-group">
                <span>Acción</span>
                <select
                  value={schedAction}
                  onChange={(e) => setSchedAction(e.target.value as 'on' | 'off')}
                >
                  <option value="on">Encender tira</option>
                  <option value="off">Apagar tira</option>
                </select>
              </label>
              <label className="input-group">
                <span>Hora</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={schedHour}
                  onChange={(e) => setSchedHour(Math.min(23, Math.max(0, Number(e.target.value))))}
                />
              </label>
              <label className="input-group">
                <span>Minuto</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={schedMinute}
                  onChange={(e) =>
                    setSchedMinute(Math.min(59, Math.max(0, Number(e.target.value))))
                  }
                />
              </label>
            </div>

            <div className="days-row">
              {DAY_LABELS.map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  className={`day-pill ${schedDays.includes(idx) ? 'active' : ''}`}
                  onClick={() => toggleDay(idx)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button type="button" className="primary-btn" onClick={handleCreateSchedule}>
              <Plus size={16} /> Añadir Rutina Horaria
            </button>
          </div>
        </>
      )}

      {subTab === 'strips' && (
        <>
          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Mis Tiras y Zonas</span>
              <button type="button" className="chip-btn" onClick={handleAddNewStrip}>
                <Plus size={14} /> Añadir Tira
              </button>
            </div>
            <div className="strip-selector-list">
              {strips.map((s) => (
                <div
                  key={s.id}
                  className={`strip-item-row ${s.id === activeStrip.id ? 'selected' : ''}`}
                >
                  <button
                    type="button"
                    className="strip-item-main"
                    onClick={() => {
                      onSelectStrip(s.id);
                      setEditingStrip(s);
                    }}
                  >
                    <strong>{s.name}</strong>
                    <small>
                      {s.location} · {s.specs.lengthMeters}m {s.specs.voltage}V ·{' '}
                      {s.driver === 'simulator' ? 'Simulador' : s.ip}
                    </small>
                  </button>
                  {strips.length > 1 && (
                    <button
                      type="button"
                      className="icon-danger-btn"
                      onClick={() => onDeleteStrip(s.id)}
                      aria-label={`Eliminar ${s.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">
                <Settings2 size={16} /> Ajustes Técnicos de {stripToEdit.name}
              </span>
            </div>

            <div className="form-grid">
              <label className="input-group">
                <span>Nombre</span>
                <input
                  type="text"
                  value={stripToEdit.name}
                  onChange={(e) => setEditingStrip({ ...stripToEdit, name: e.target.value })}
                />
              </label>
              <label className="input-group">
                <span>Ubicación ("donde sea")</span>
                <input
                  type="text"
                  value={stripToEdit.location}
                  onChange={(e) => setEditingStrip({ ...stripToEdit, location: e.target.value })}
                />
              </label>
              <label className="input-group">
                <span>Protocolo / Controlador</span>
                <select
                  value={stripToEdit.driver}
                  onChange={(e) => {
                    const drv = e.target.value as DeviceDriverType;
                    setEditingStrip({
                      ...stripToEdit,
                      driver: drv,
                      port: drv === 'tuya-lan' ? 6668 : 80
                    });
                  }}
                >
                  <option value="simulator">Simulador Virtual (Sin hardware aún)</option>
                  <option value="tuya-lan">QUIGG Stock · Tuya LAN TCP (Sin nube)</option>
                  <option value="wled">WLED Nativo (ESP32 / ESP8266 100% libre)</option>
                  <option value="openbeken">OpenBeken (Chip BK7231 flasheado)</option>
                  <option value="esphome">ESPHome REST Local</option>
                </select>
              </label>
              <label className="input-group">
                <span>IP Local (Solo LAN privada)</span>
                <input
                  type="text"
                  placeholder="192.168.1.50"
                  value={stripToEdit.ip}
                  onChange={(e) => setEditingStrip({ ...stripToEdit, ip: e.target.value })}
                />
              </label>

              {stripToEdit.driver === 'tuya-lan' && (
                <>
                  <label className="input-group">
                    <span>Device ID (Tuya)</span>
                    <input
                      type="text"
                      placeholder="bf9a3c..."
                      value={stripToEdit.deviceId}
                      onChange={(e) =>
                        setEditingStrip({ ...stripToEdit, deviceId: e.target.value })
                      }
                    />
                  </label>
                  <label className="input-group">
                    <span>Local Key (16 chars)</span>
                    <input
                      type="text"
                      placeholder="Clave local LAN"
                      value={stripToEdit.localSecret}
                      onChange={(e) =>
                        setEditingStrip({ ...stripToEdit, localSecret: e.target.value })
                      }
                    />
                  </label>
                  <label className="input-group">
                    <span>Versión Tuya</span>
                    <select
                      value={stripToEdit.tuyaVersion}
                      onChange={(e) =>
                        setEditingStrip({
                          ...stripToEdit,
                          tuyaVersion: e.target.value as TuyaProtocolVersion
                        })
                      }
                    >
                      <option value="3.4">3.4 (Recomendado actual)</option>
                      <option value="3.5">3.5 (AES-GCM 6699)</option>
                      <option value="3.3">3.3 (AES-ECB 55AA)</option>
                      <option value="3.1">3.1 (Legacy)</option>
                    </select>
                  </label>
                </>
              )}

              <label className="input-group">
                <span>Segmentos RGBIC</span>
                <select
                  value={stripToEdit.specs.segmentCount}
                  onChange={(e) =>
                    setEditingStrip({
                      ...stripToEdit,
                      specs: { ...stripToEdit.specs, segmentCount: Number(e.target.value) }
                    })
                  }
                >
                  <option value={10}>10 zonas (60 cm/zona)</option>
                  <option value={15}>15 zonas (40 cm/zona)</option>
                  <option value={20}>20 zonas (30 cm/zona · Estándar 6m)</option>
                  <option value={30}>30 zonas (20 cm/zona)</option>
                  <option value={60}>60 zonas (10 cm/zona)</option>
                </select>
              </label>

              <label className="input-group">
                <span>Longitud (m)</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={stripToEdit.specs.lengthMeters}
                  onChange={(e) =>
                    setEditingStrip({
                      ...stripToEdit,
                      specs: { ...stripToEdit.specs, lengthMeters: Number(e.target.value) }
                    })
                  }
                />
              </label>
            </div>

            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                onSaveStrip(stripToEdit);
                setEditingStrip(null);
              }}
            >
              Guardar Configuración Local
            </button>
          </div>
        </>
      )}
    </div>
  );
}
