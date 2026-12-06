import {
  clamp,
  hsvToRgb,
  interpolateColors,
  kelvinToRgb,
  rgbToHex
} from '../protocol/colorMath';
import type {
  DiyScene,
  ScenePattern,
  ScenePreset,
  StripLiveState
} from '../types/led';

function samplePalette(colors: string[], tNorm: number): string {
  if (colors.length === 0) return '#ffffff';
  if (colors.length === 1) return colors[0];
  const t = ((tNorm % 1) + 1) % 1;
  const scaled = t * colors.length;
  const idx = Math.floor(scaled) % colors.length;
  const next = (idx + 1) % colors.length;
  return interpolateColors(colors[idx], colors[next], scaled - Math.floor(scaled));
}

function renderPattern(
  pattern: ScenePattern,
  colors: string[],
  count: number,
  phase: number,
  direction: 'forward' | 'reverse'
): string[] {
  const out: string[] = [];
  const dir = direction === 'reverse' ? -1 : 1;

  for (let i = 0; i < count; i++) {
    const pos = i / Math.max(1, count);
    if (pattern === 'rainbow') {
      const hue = (((pos * 360) - phase * 180 * dir) % 360 + 360) % 360;
      const rgb = hsvToRgb(hue, 95, 100);
      out.push(rgbToHex(rgb.r, rgb.g, rgb.b));
    } else if (pattern === 'gradient' || pattern === 'ocean' || pattern === 'aurora') {
      out.push(samplePalette(colors, pos + phase * 0.35 * dir));
    } else if (pattern === 'chase' || pattern === 'sweep') {
      const head = (((phase * 0.7 * dir) % 1) + 1) % 1;
      const dist = Math.min(Math.abs(pos - head), 1 - Math.abs(pos - head));
      const c = samplePalette(colors, pos * 2 + phase * 0.2);
      const glow = clamp(1 - dist * 4.5, 0.12, 1);
      out.push(interpolateColors('#060913', c, glow));
    } else if (pattern === 'breathe' || pattern === 'pulse') {
      const wave = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
      const c = samplePalette(colors, phase * 0.15 + pos * 0.25);
      out.push(interpolateColors('#050811', c, wave));
    } else if (pattern === 'fire') {
      const flicker = 0.45 + 0.55 * Math.abs(Math.sin(phase * 7.3 + i * 1.9));
      const c = samplePalette(colors, pos * 0.6 + flicker * 0.4);
      out.push(interpolateColors('#1a0500', c, flicker));
    } else {
      // twinkle
      const sparkle = Math.pow(0.5 + 0.5 * Math.sin(phase * 5.2 + i * 2.7), 3);
      const c = samplePalette(colors, pos + i * 0.17);
      out.push(interpolateColors('#070b14', c, clamp(sparkle + 0.15, 0, 1)));
    }
  }
  return out;
}

/**
 * Calcula los colores RGB hex exactos para cada segmento de la tira de 6m
 * en la vista previa interactiva.
 */
export function computePreviewSegments(
  state: StripLiveState,
  segmentCount: number,
  activeScene: ScenePreset | undefined,
  activeDiy: DiyScene | undefined,
  timeMs: number,
  musicBins: number[]
): string[] {
  const count = Math.max(4, segmentCount);
  if (!state.power) {
    return Array(count).fill('#0f1626');
  }

  const briScale = clamp(state.brightness, 5, 100) / 100;
  let base: string[] = [];

  if (state.mode === 'solid') {
    base = Array(count).fill(state.solidColor);
  } else if (state.mode === 'white') {
    const rgb = kelvinToRgb(state.whiteTempKelvin);
    base = Array(count).fill(rgbToHex(rgb.r, rgb.g, rgb.b));
  } else if (state.mode === 'segments') {
    base = Array.from({ length: count }, (_, idx) => state.segments[idx] ?? '#000000');
  } else if (state.mode === 'scenes' && activeScene) {
    const phase = (timeMs / 1000) * (0.3 + (state.sceneSpeed / 100) * 1.6);
    base = renderPattern(
      activeScene.pattern,
      activeScene.colors,
      count,
      phase,
      state.sceneDirection
    );
  } else if (state.mode === 'diy' && activeDiy) {
    const phase = (timeMs / 1000) * (0.3 + (activeDiy.speed / 100) * 1.6);
    base = renderPattern(
      activeDiy.pattern,
      activeDiy.colors,
      count,
      phase,
      activeDiy.direction
    );
  } else if (state.mode === 'music') {
    const sens = clamp(state.musicSensitivity, 10, 100) / 55;
    base = Array.from({ length: count }, (_, idx) => {
      const binVal = musicBins[idx % Math.max(1, musicBins.length)] ?? 0.25;
      const energy = clamp(binVal * sens, 0.08, 1);
      if (state.musicStyle === 'bass-pulse') {
        const bass = clamp((musicBins[0] ?? 0.3) * sens, 0.1, 1);
        return interpolateColors('#080d1a', state.solidColor, bass);
      }
      if (state.musicStyle === 'reactive-rainbow') {
        const rgb = hsvToRgb((idx / count) * 360 + timeMs * 0.04, 95, energy * 100);
        return rgbToHex(rgb.r, rgb.g, rgb.b);
      }
      const hue = 190 - energy * 170; // cian -> naranja/rojo en picos
      const rgb = hsvToRgb(hue, 90, energy * 100);
      return rgbToHex(rgb.r, rgb.g, rgb.b);
    });
  } else {
    base = Array(count).fill(state.solidColor);
  }

  if (briScale >= 0.99) return base;
  return base.map((hex) => interpolateColors('#0c1322', hex, briScale));
}
