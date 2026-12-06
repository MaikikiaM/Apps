import { useState } from 'react';
import {
  Eraser,
  FlipHorizontal,
  PaintBucket,
  Paintbrush,
  Palette,
  Sliders,
  Sparkles,
  Sun
} from 'lucide-react';
import {
  buildGradientSegments,
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToTuyaHsv
} from '../protocol/colorMath';
import type { ControlMode, PaintTool, StripLiveState } from '../types/led';

interface Props {
  state: StripLiveState;
  segmentCount: number;
  onChange: (patch: Partial<StripLiveState>, dispatchNow?: boolean) => void;
}

const SOLID_SWATCHES = [
  '#ff2d55',
  '#ff6b00',
  '#ffcc00',
  '#34c759',
  '#00c7be',
  '#007aff',
  '#5856d6',
  '#af52de',
  '#ff4ecd',
  '#ffffff'
];

const SEGMENT_PRESETS: Array<{ name: string; stops: string[]; gradient: boolean }> = [
  { name: 'Cyberpunk', stops: ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5'], gradient: true },
  { name: 'Atardecer', stops: ['#ff5400', '#ff0054', '#9e0059', '#390099'], gradient: true },
  { name: 'Océano', stops: ['#03045e', '#0077b6', '#00b4d8', '#90e0ef'], gradient: true },
  { name: 'Fuego', stops: ['#7f1d1d', '#dc2626', '#f97316', '#facc15'], gradient: true },
  { name: 'Arcoíris', stops: ['#ff0000', '#ff8800', '#ffee00', '#00cc66', '#0088ff', '#aa00ff'], gradient: true },
  { name: 'Bicolor Cálido/Frío', stops: ['#ff9e2c', '#38bdf8'], gradient: false }
];

export function ControlTab({ state, segmentCount, onChange }: Props) {
  const [paintColor, setPaintColor] = useState('#00d2ff');
  const [paintTool, setPaintTool] = useState<PaintTool>('brush');
  const [gradStart, setGradStart] = useState('#06b6d4');
  const [gradEnd, setGradEnd] = useState('#ec4899');
  const [isDraggingSegment, setIsDraggingSegment] = useState(false);

  const solidRgb = hexToRgb(state.solidColor);
  const solidHsv = rgbToTuyaHsv(solidRgb.r, solidRgb.g, solidRgb.b, 100);
  const hueDeg = solidHsv.h;
  const satPct = Math.round(solidHsv.s / 10);

  const setMode = (mode: ControlMode) => {
    onChange({ mode, power: true }, true);
  };

  const applySegmentPaint = (index: number) => {
    const next = [...state.segments];
    while (next.length < segmentCount) next.push('#000000');

    if (paintTool === 'bucket') {
      onChange({
        mode: 'segments',
        power: true,
        segments: Array(segmentCount).fill(paintColor)
      });
      return;
    }

    if (paintTool === 'eraser') {
      next[index] = '#000000';
    } else if (paintTool === 'mirror') {
      const mirrorIdx = segmentCount - 1 - index;
      next[index] = paintColor;
      next[mirrorIdx] = paintColor;
    } else if (paintTool === 'gradient') {
      onChange({
        mode: 'segments',
        power: true,
        segmentGradient: true,
        segments: buildGradientSegments([gradStart, gradEnd], segmentCount)
      });
      return;
    } else {
      next[index] = paintColor;
    }

    onChange({ mode: 'segments', power: true, segments: next.slice(0, segmentCount) }, true);
  };

  const updateHueSat = (nextHue: number, nextSat: number) => {
    const rgb = hsvToRgb(nextHue, nextSat, 100);
    onChange({ mode: 'solid', power: true, solidColor: rgbToHex(rgb.r, rgb.g, rgb.b) });
  };

  return (
    <div className="tab-stack">
      {/* Brillo Maestro */}
      <div className="card">
        <div className="card-header-row">
          <span className="card-title">
            <Sun size={16} /> Brillo Maestro
          </span>
          <span className="value-badge">{state.brightness}%</span>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          value={state.brightness}
          onChange={(e) => onChange({ brightness: Number(e.target.value) })}
          onMouseUp={() => onChange({}, true)}
          onTouchEnd={() => onChange({}, true)}
          className="range-slider brightness-slider"
          aria-label="Brillo maestro"
        />
      </div>

      {/* Selector de Sub-Modo */}
      <div className="segmented-pills">
        <button
          type="button"
          className={state.mode === 'segments' ? 'active' : ''}
          onClick={() => setMode('segments')}
        >
          <Sparkles size={15} /> Pintura RGBIC
        </button>
        <button
          type="button"
          className={state.mode === 'solid' ? 'active' : ''}
          onClick={() => setMode('solid')}
        >
          <Palette size={15} /> Color Sólido
        </button>
        <button
          type="button"
          className={state.mode === 'white' ? 'active' : ''}
          onClick={() => setMode('white')}
        >
          <Sliders size={15} /> Blanco CCT
        </button>
      </div>

      {/* MODO COLOR SÓLIDO */}
      {state.mode === 'solid' && (
        <div className="card">
          <div className="card-header-row">
            <span className="card-title">Color Sólido (6 metros uniformes)</span>
            <label className="hex-picker-pill">
              <input
                type="color"
                value={state.solidColor}
                onChange={(e) =>
                  onChange({ mode: 'solid', power: true, solidColor: e.target.value }, true)
                }
              />
              <code>{state.solidColor.toUpperCase()}</code>
            </label>
          </div>

          <div className="field-block">
            <div className="field-label-row">
              <span>Matiz (Hue)</span>
              <span>{hueDeg}°</span>
            </div>
            <input
              type="range"
              min={0}
              max={359}
              value={hueDeg}
              onChange={(e) => updateHueSat(Number(e.target.value), satPct)}
              onMouseUp={() => onChange({}, true)}
              onTouchEnd={() => onChange({}, true)}
              className="range-slider hue-slider"
            />
          </div>

          <div className="field-block">
            <div className="field-label-row">
              <span>Saturación</span>
              <span>{satPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={satPct}
              onChange={(e) => updateHueSat(hueDeg, Number(e.target.value))}
              onMouseUp={() => onChange({}, true)}
              onTouchEnd={() => onChange({}, true)}
              className="range-slider"
            />
          </div>

          <div className="swatch-grid">
            {SOLID_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`swatch-btn ${state.solidColor.toLowerCase() === hex ? 'selected' : ''}`}
                style={{ backgroundColor: hex }}
                aria-label={`Color ${hex}`}
                onClick={() => onChange({ mode: 'solid', power: true, solidColor: hex }, true)}
              />
            ))}
          </div>
        </div>
      )}

      {/* MODO BLANCO CCT */}
      {state.mode === 'white' && (
        <div className="card">
          <div className="card-header-row">
            <span className="card-title">Temperatura de Blanco (CCT)</span>
            <span className="value-badge">{state.whiteTempKelvin} K</span>
          </div>
          <input
            type="range"
            min={2700}
            max={6500}
            step={50}
            value={state.whiteTempKelvin}
            onChange={(e) =>
              onChange({ mode: 'white', power: true, whiteTempKelvin: Number(e.target.value) })
            }
            onMouseUp={() => onChange({}, true)}
            onTouchEnd={() => onChange({}, true)}
            className="range-slider cct-slider"
          />
          <div className="preset-row">
            <button
              type="button"
              className="chip-btn"
              onClick={() => onChange({ mode: 'white', power: true, whiteTempKelvin: 2700 }, true)}
            >
              Cálido 2700K
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => onChange({ mode: 'white', power: true, whiteTempKelvin: 4000 }, true)}
            >
              Neutro 4000K
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => onChange({ mode: 'white', power: true, whiteTempKelvin: 6500 }, true)}
            >
              Frío 6500K
            </button>
          </div>
        </div>
      )}

      {/* MODO PINTURA RGBIC POR SEGMENTOS */}
      {state.mode === 'segments' && (
        <div className="card">
          <div className="card-header-row">
            <span className="card-title">Pintor RGBIC ({segmentCount} zonas · 6m)</span>
            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={state.segmentGradient}
                onChange={(e) => onChange({ segmentGradient: e.target.checked }, true)}
              />
              <span>Suavizado</span>
            </label>
          </div>

          <div className="tool-bar">
            <button
              type="button"
              className={`tool-btn ${paintTool === 'brush' ? 'active' : ''}`}
              onClick={() => setPaintTool('brush')}
            >
              <Paintbrush size={14} /> Pincel
            </button>
            <button
              type="button"
              className={`tool-btn ${paintTool === 'mirror' ? 'active' : ''}`}
              onClick={() => setPaintTool('mirror')}
            >
              <FlipHorizontal size={14} /> Espejo
            </button>
            <button
              type="button"
              className={`tool-btn ${paintTool === 'bucket' ? 'active' : ''}`}
              onClick={() => setPaintTool('bucket')}
            >
              <PaintBucket size={14} /> Rellenar
            </button>
            <button
              type="button"
              className={`tool-btn ${paintTool === 'gradient' ? 'active' : ''}`}
              onClick={() => setPaintTool('gradient')}
            >
              <Sparkles size={14} /> Degradado
            </button>
            <button
              type="button"
              className={`tool-btn ${paintTool === 'eraser' ? 'active' : ''}`}
              onClick={() => setPaintTool('eraser')}
            >
              <Eraser size={14} /> Apagar
            </button>
          </div>

          {paintTool === 'gradient' ? (
            <div className="gradient-builder">
              <label className="hex-picker-pill">
                <span>Inicio</span>
                <input
                  type="color"
                  value={gradStart}
                  onChange={(e) => setGradStart(e.target.value)}
                />
              </label>
              <label className="hex-picker-pill">
                <span>Fin</span>
                <input
                  type="color"
                  value={gradEnd}
                  onChange={(e) => setGradEnd(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="primary-btn compact"
                onClick={() =>
                  onChange(
                    {
                      mode: 'segments',
                      power: true,
                      segmentGradient: true,
                      segments: buildGradientSegments([gradStart, gradEnd], segmentCount)
                    },
                    true
                  )
                }
              >
                Aplicar degradado
              </button>
            </div>
          ) : (
            <div className="paint-palette-row">
              <label className="hex-picker-pill">
                <input
                  type="color"
                  value={paintColor}
                  onChange={(e) => setPaintColor(e.target.value)}
                />
                <span>Color pincel</span>
              </label>
              <div className="mini-swatches">
                {SOLID_SWATCHES.slice(0, 7).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`mini-swatch ${paintColor === hex ? 'selected' : ''}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => setPaintColor(hex)}
                    aria-label={`Pincel ${hex}`}
                  />
                ))}
              </div>
            </div>
          )}

          <p className="hint-text">
            Toca o desliza sobre los bloques para pintar cada sección de la tira (30 cm/bloque).
          </p>

          <div
            className="segment-paint-grid"
            onPointerUp={() => setIsDraggingSegment(false)}
            onPointerLeave={() => setIsDraggingSegment(false)}
          >
            {Array.from({ length: segmentCount }, (_, idx) => {
              const color = state.segments[idx] ?? '#000000';
              return (
                <button
                  key={idx}
                  type="button"
                  className="segment-cell"
                  style={{
                    backgroundColor: color === '#000000' ? '#131b2e' : color,
                    borderColor: color === '#000000' ? '#24314f' : color
                  }}
                  onPointerDown={() => {
                    setIsDraggingSegment(true);
                    applySegmentPaint(idx);
                  }}
                  onPointerEnter={() => {
                    if (isDraggingSegment) applySegmentPaint(idx);
                  }}
                >
                  <span>{idx + 1}</span>
                </button>
              );
            })}
          </div>

          <div className="preset-row">
            {SEGMENT_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                className="chip-btn"
                onClick={() =>
                  onChange(
                    {
                      mode: 'segments',
                      power: true,
                      segmentGradient: preset.gradient,
                      segments: buildGradientSegments(preset.stops, segmentCount)
                    },
                    true
                  )
                }
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
