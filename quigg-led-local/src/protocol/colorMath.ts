import type { StripHardwareSpecs, StripLiveState } from '../types/led';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface TuyaHsv {
  h: number; // 0..360
  s: number; // 0..1000
  v: number; // 0..1000
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const expanded = clean
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  return '#000000';
}

export function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex(hex).slice(1);
  return {
    r: parseInt(norm.slice(0, 2), 16),
    g: parseInt(norm.slice(2, 4), 16),
    b: parseInt(norm.slice(4, 6), 16)
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function rgbToTuyaHsv(r: number, g: number, b: number, brightnessPct = 100): TuyaHsv {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : delta / max;
  const scaledV = max * (clamp(brightnessPct, 0, 100) / 100);

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 1000),
    v: Math.round(scaledV * 1000)
  };
}

export function hsvToRgb(h: number, sPct: number, vPct: number): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const s = clamp(sPct, 0, 100) / 100;
  const v = clamp(vPct, 0, 100) / 100;

  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (hue < 60) {
    rp = c; gp = x; bp = 0;
  } else if (hue < 120) {
    rp = x; gp = c; bp = 0;
  } else if (hue < 180) {
    rp = 0; gp = c; bp = x;
  } else if (hue < 240) {
    rp = 0; gp = x; bp = c;
  } else if (hue < 300) {
    rp = x; gp = 0; bp = c;
  } else {
    rp = c; gp = 0; bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255)
  };
}

/**
 * Convierte temperatura Kelvin (2700K..6500K) en color RGB aproximado para previsualización
 * y en escala Tuya temp_value (0 = cálido 2700K, 1000 = frío 6500K).
 */
export function kelvinToRgb(kelvin: number): RgbColor {
  const k = clamp(kelvin, 2700, 6500);
  const t = (k - 2700) / (6500 - 2700);
  const r = Math.round(255 - t * 32);
  const g = Math.round(194 + t * 48);
  const b = Math.round(128 + t * 127);
  return { r, g, b };
}

export function kelvinToTuyaTemp(kelvin: number): number {
  const k = clamp(kelvin, 2700, 6500);
  return Math.round(((k - 2700) / (6500 - 2700)) * 1000);
}

export function interpolateColors(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const k = clamp(t, 0, 1);
  return rgbToHex(
    a.r + (b.r - a.r) * k,
    a.g + (b.g - a.g) * k,
    a.b + (b.b - a.b) * k
  );
}

export function buildGradientSegments(stops: string[], count: number): string[] {
  const safeCount = Math.max(1, count);
  if (stops.length === 0) return Array(safeCount).fill('#000000');
  if (stops.length === 1) return Array(safeCount).fill(normalizeHex(stops[0]));

  const out: string[] = [];
  for (let i = 0; i < safeCount; i++) {
    const pos = safeCount === 1 ? 0 : (i / (safeCount - 1)) * (stops.length - 1);
    const idx = Math.floor(pos);
    const nextIdx = Math.min(stops.length - 1, idx + 1);
    const frac = pos - idx;
    out.push(interpolateColors(stops[idx], stops[nextIdx], frac));
  }
  return out;
}

/**
 * Estima el consumo real en Vatios (W) y Amperios (A) a 24V
 * para una tira de 6m x 3W/m = 18W máximos teóricos.
 */
export function estimatePowerTelemetry(
  specs: StripHardwareSpecs,
  state: StripLiveState
): { watts: number; maxWatts: number; amps: number } {
  const maxWatts = Number((specs.lengthMeters * specs.wattsPerMeter).toFixed(1));
  if (!state.power) {
    return { watts: 0.3, maxWatts, amps: Number((0.3 / specs.voltage).toFixed(2)) };
  }

  const briFactor = clamp(state.brightness, 1, 100) / 100;
  let duty = 0.65;

  if (state.mode === 'solid') {
    const { r, g, b } = hexToRgb(state.solidColor);
    duty = Math.max(0.15, (r + g + b) / (255 * 3));
  } else if (state.mode === 'white') {
    duty = 0.9;
  } else if (state.mode === 'segments' && state.segments.length > 0) {
    const sum = state.segments.reduce((acc, hex) => {
      const { r, g, b } = hexToRgb(hex);
      return acc + (r + g + b) / (255 * 3);
    }, 0);
    duty = sum / state.segments.length;
  } else {
    duty = 0.55;
  }

  const activeWatts = Math.max(0.5, 0.4 + maxWatts * briFactor * duty);
  const clampedWatts = Number(Math.min(maxWatts, activeWatts).toFixed(1));
  const amps = Number((clampedWatts / Math.max(1, specs.voltage)).toFixed(2));
  return { watts: clampedWatts, maxWatts, amps };
}
