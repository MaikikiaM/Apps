import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-react';
import { SCENE_PRESETS } from '../constants/scenes';
import type {
  DiyScene,
  MusicStyle,
  ScenePattern,
  ScenePreset,
  StripLiveState
} from '../types/led';

interface Props {
  state: StripLiveState;
  diyScenes: DiyScene[];
  musicBins: number[];
  onUpdateMusicBins: (bins: number[]) => void;
  onChange: (patch: Partial<StripLiveState>, dispatchNow?: boolean) => void;
  onSaveDiy: (scene: DiyScene) => void;
  onDeleteDiy: (id: string) => void;
}

const CATEGORIES: Array<'Todas' | ScenePreset['category']> = [
  'Todas',
  'Ambiente',
  'Fiesta',
  'Naturaleza',
  'Relax'
];

export function ScenesMusicTab({
  state,
  diyScenes,
  musicBins,
  onUpdateMusicBins,
  onChange,
  onSaveDiy,
  onDeleteDiy
}: Props) {
  const [subTab, setSubTab] = useState<'scenes' | 'diy' | 'music'>('scenes');
  const [category, setCategory] = useState<'Todas' | ScenePreset['category']>('Todas');

  // DIY form state
  const [diyName, setDiyName] = useState('Mi Escena RGBIC');
  const [diyPattern, setDiyPattern] = useState<ScenePattern>('aurora');
  const [diySpeed, setDiySpeed] = useState(50);
  const [diyColors, setDiyColors] = useState<string[]>(['#06b6d4', '#8b5cf6', '#f43f5e']);

  // Mic local state
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState('');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopMic = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
    }
    audioCtxRef.current = null;
    setMicActive(false);
  };

  useEffect(() => () => stopMic(), []);

  const startLocalMic = async () => {
    setMicError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      setMicActive(true);
      onChange({ mode: 'music', power: true }, true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const bins = Array.from({ length: 16 }, (_, i) => (data[i] ?? 0) / 255);
        onUpdateMusicBins(bins);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Permiso de micrófono no concedido';
      setMicError(`No se pudo activar el micrófono (${msg}). Puedes usar el ritmo simulado local.`);
      setMicActive(false);
    }
  };

  const filteredScenes =
    category === 'Todas'
      ? SCENE_PRESETS
      : SCENE_PRESETS.filter((s) => s.category === category);

  const handleCreateDiy = () => {
    const newScene: DiyScene = {
      id: `diy-${Date.now()}`,
      name: diyName.trim() || 'Escena DIY',
      pattern: diyPattern,
      colors: diyColors,
      speed: diySpeed,
      direction: state.sceneDirection,
      segmentBlend: true
    };
    onSaveDiy(newScene);
    onChange({ mode: 'diy', power: true, activeDiyId: newScene.id }, true);
  };

  return (
    <div className="tab-stack">
      <div className="segmented-pills">
        <button
          type="button"
          className={subTab === 'scenes' ? 'active' : ''}
          onClick={() => setSubTab('scenes')}
        >
          <Sparkles size={15} /> Escenas ({SCENE_PRESETS.length})
        </button>
        <button
          type="button"
          className={subTab === 'diy' ? 'active' : ''}
          onClick={() => setSubTab('diy')}
        >
          <Wand2 size={15} /> DIY ({diyScenes.length})
        </button>
        <button
          type="button"
          className={subTab === 'music' ? 'active' : ''}
          onClick={() => setSubTab('music')}
        >
          <Mic size={15} /> Música Local
        </button>
      </div>

      {/* ESCENAS DINÁMICAS */}
      {subTab === 'scenes' && (
        <>
          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Velocidad y Dirección</span>
              <button
                type="button"
                className="chip-btn"
                onClick={() =>
                  onChange(
                    {
                      sceneDirection:
                        state.sceneDirection === 'forward' ? 'reverse' : 'forward'
                    },
                    true
                  )
                }
              >
                <ArrowLeftRight size={13} />
                {state.sceneDirection === 'forward' ? 'Normal' : 'Invertida'}
              </button>
            </div>
            <div className="field-label-row">
              <span>Velocidad de animación</span>
              <span>{state.sceneSpeed}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={state.sceneSpeed}
              onChange={(e) => onChange({ sceneSpeed: Number(e.target.value) })}
              onMouseUp={() => onChange({}, true)}
              onTouchEnd={() => onChange({}, true)}
              className="range-slider"
            />
          </div>

          <div className="preset-row">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip-btn ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="scenes-grid">
            {filteredScenes.map((sc) => {
              const selected = state.mode === 'scenes' && state.activeSceneId === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  className={`scene-card ${selected ? 'selected' : ''}`}
                  onClick={() =>
                    onChange(
                      {
                        mode: 'scenes',
                        power: true,
                        activeSceneId: sc.id,
                        sceneSpeed: sc.defaultSpeed
                      },
                      true
                    )
                  }
                >
                  <div
                    className="scene-strip-bar"
                    style={{
                      background: `linear-gradient(90deg, ${sc.colors.join(', ')})`
                    }}
                  />
                  <div className="scene-card-body">
                    <div className="scene-name">{sc.name}</div>
                    <div className="scene-cat">{sc.category}</div>
                    <p className="scene-desc">{sc.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* CREADOR DIY */}
      {subTab === 'diy' && (
        <>
          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Mis Escenas DIY (100% Locales)</span>
            </div>
            <div className="diy-list">
              {diyScenes.map((d) => {
                const selected = state.mode === 'diy' && state.activeDiyId === d.id;
                return (
                  <div key={d.id} className={`diy-row ${selected ? 'selected' : ''}`}>
                    <button
                      type="button"
                      className="diy-select-btn"
                      onClick={() =>
                        onChange({ mode: 'diy', power: true, activeDiyId: d.id }, true)
                      }
                    >
                      <span
                        className="diy-dot-bar"
                        style={{ background: `linear-gradient(90deg, ${d.colors.join(', ')})` }}
                      />
                      <span>
                        <strong>{d.name}</strong>
                        <small>
                          {d.pattern} · {d.speed}%
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-danger-btn"
                      aria-label={`Eliminar ${d.name}`}
                      onClick={() => onDeleteDiy(d.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-header-row">
              <span className="card-title">Crear Nueva Animación DIY</span>
            </div>

            <div className="form-grid">
              <label className="input-group">
                <span>Nombre</span>
                <input
                  type="text"
                  value={diyName}
                  onChange={(e) => setDiyName(e.target.value)}
                />
              </label>

              <label className="input-group">
                <span>Patrón</span>
                <select
                  value={diyPattern}
                  onChange={(e) => setDiyPattern(e.target.value as ScenePattern)}
                >
                  <option value="aurora">Aurora suave</option>
                  <option value="gradient">Degradado deslizante</option>
                  <option value="chase">Persecución</option>
                  <option value="breathe">Respiración</option>
                  <option value="twinkle">Estrellas / Destello</option>
                  <option value="rainbow">Arcoíris</option>
                </select>
              </label>
            </div>

            <div className="field-block">
              <div className="field-label-row">
                <span>Velocidad</span>
                <span>{diySpeed}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={diySpeed}
                onChange={(e) => setDiySpeed(Number(e.target.value))}
                className="range-slider"
              />
            </div>

            <div className="diy-colors-row">
              {diyColors.map((col, idx) => (
                <label key={idx} className="hex-picker-pill">
                  <input
                    type="color"
                    value={col}
                    onChange={(e) => {
                      const next = [...diyColors];
                      next[idx] = e.target.value;
                      setDiyColors(next);
                    }}
                  />
                  <span>C{idx + 1}</span>
                </label>
              ))}
              {diyColors.length < 5 && (
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setDiyColors([...diyColors, '#fbbf24'])}
                >
                  <Plus size={14} /> Color
                </button>
              )}
            </div>

            <button type="button" className="primary-btn" onClick={handleCreateDiy}>
              <Plus size={16} /> Guardar y Activar DIY
            </button>
          </div>
        </>
      )}

      {/* MODO MÚSICA LOCAL */}
      {subTab === 'music' && (
        <div className="card">
          <div className="card-header-row">
            <span className="card-title">Sincronización Musical Privada</span>
            <span className="privacy-chip">Procesado solo en RAM</span>
          </div>
          <p className="hint-text">
            El audio del micrófono se analiza en tiempo real dentro de tu móvil mediante FFT local.
            No se graba ni sale ningún dato de audio de tu dispositivo.
          </p>

          <div className="vu-meter">
            {musicBins.map((val, i) => (
              <div
                key={i}
                className="vu-bar"
                style={{
                  height: `${Math.max(10, Math.round(val * 100))}%`
                }}
              />
            ))}
          </div>

          <div className="preset-row">
            {(
              [
                ['spectrum', 'Espectro'],
                ['bass-pulse', 'Pulso Graves'],
                ['reactive-rainbow', 'Arcoíris Ritmo'],
                ['ambient-glow', 'Ambiente Suave']
              ] as Array<[MusicStyle, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip-btn ${state.musicStyle === id ? 'active' : ''}`}
                onClick={() => onChange({ mode: 'music', power: true, musicStyle: id }, true)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="field-block">
            <div className="field-label-row">
              <span>Sensibilidad</span>
              <span>{state.musicSensitivity}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={state.musicSensitivity}
              onChange={(e) => onChange({ musicSensitivity: Number(e.target.value) })}
              className="range-slider"
            />
          </div>

          {micError && <div className="warn-banner">{micError}</div>}

          <div className="actions-row">
            {!micActive ? (
              <button type="button" className="primary-btn" onClick={startLocalMic}>
                <Mic size={16} /> Activar Micrófono Local
              </button>
            ) : (
              <button type="button" className="danger-btn" onClick={stopMic}>
                <MicOff size={16} /> Detener Micrófono
              </button>
            )}
            <button
              type="button"
              className="chip-btn"
              onClick={() => onChange({ mode: 'music', power: true }, true)}
            >
              Simular Ritmo Demo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
