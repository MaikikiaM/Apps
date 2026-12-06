import type { ScenePreset, StripLiveState, StripProfile } from '../types/led';
import {
  clamp,
  hexToRgb,
  kelvinToTuyaTemp,
  rgbToTuyaHsv
} from './colorMath';

export interface BuiltCommandPayload {
  protocol: string;
  summary: string;
  targetUrlOrPort: string;
  tuyaDps?: Record<string, unknown>;
  httpMethod?: 'POST' | 'GET';
  httpPath?: string;
  httpBody?: string;
  rawPreview: string;
}

function uint16Hex(n: number): string {
  return clamp(Math.round(n), 0, 65535).toString(16).padStart(4, '0');
}

function uint8Hex(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

/**
 * DP 24 (colour_data): 12 caracteres hex HSV: HHHH (0..360) + SSSS (0..1000) + VVVV (0..1000)
 */
export function buildTuyaColourDp24(hexColor: string, brightnessPct: number): string {
  const { r, g, b } = hexToRgb(hexColor);
  const hsv = rgbToTuyaHsv(r, g, b, brightnessPct);
  return `${uint16Hex(hsv.h)}${uint16Hex(hsv.s)}${uint16Hex(hsv.v)}`;
}

/**
 * DP 61 (paint_colour_data): formato RGBIC por segmentos Tuya
 * Byte 0: Versión (0x00)
 * Byte 1: Modo dimmer (0x01 multicolor / segmento)
 * Byte 2: Efecto gradiente (0x01 gradiente, 0x00 sólido por bloque)
 * Byte 3: Cantidad de segmentos (ledNumber)
 * Byte 4: Smear mode (0x01 pintar segmentos)
 * Bloques siguientes: para cada segmento HHHH SSSS VVVV (6 bytes c/u)
 */
export function buildTuyaPaintColourDp61(
  segments: string[],
  brightnessPct: number,
  gradient: boolean
): { hex: string; base64: string } {
  const safeSegments = segments.length > 0 ? segments : ['#ffffff'];
  const header = [
    '00',
    '01',
    gradient ? '01' : '00',
    uint8Hex(safeSegments.length),
    '01'
  ].join('');

  const body = safeSegments
    .map((segHex) => {
      const { r, g, b } = hexToRgb(segHex);
      if (r === 0 && g === 0 && b === 0) {
        return '000000000000';
      }
      const hsv = rgbToTuyaHsv(r, g, b, brightnessPct);
      return `${uint16Hex(hsv.h)}${uint16Hex(hsv.s)}${uint16Hex(hsv.v)}`;
    })
    .join('');

  const hex = `${header}${body}`;
  return {
    hex,
    base64: bytesToBase64(hexToBytes(hex))
  };
}

/**
 * DP 51 (dreamlight_scene_mode): escena dinámica RGBIC
 */
export function buildTuyaDreamSceneDp51(
  scene: Pick<ScenePreset, 'tuyaSceneId' | 'colors' | 'pattern'>,
  speedPct: number,
  brightnessPct: number,
  direction: 'forward' | 'reverse' = 'forward'
): { hex: string; base64: string } {
  const modeByte =
    scene.pattern === 'chase' || scene.pattern === 'sweep'
      ? 0x02
      : scene.pattern === 'twinkle' || scene.pattern === 'fire'
        ? 0x03
        : 0x01;
  const header = [
    '00', // versión
    uint8Hex(scene.tuyaSceneId),
    uint8Hex(speedPct),
    uint8Hex(modeByte),
    direction === 'reverse' ? '01' : '00',
    uint8Hex(scene.colors.length)
  ].join('');

  const colorBlocks = scene.colors
    .slice(0, 8)
    .map((c) => buildTuyaColourDp24(c, brightnessPct))
    .join('');

  const hex = `${header}${colorBlocks}`;
  return {
    hex,
    base64: bytesToBase64(hexToBytes(hex))
  };
}

/**
 * Construye el payload exacto para el driver configurado de la tira (Tuya LAN / WLED / OpenBeken / ESPHome / Simulador)
 */
export function buildDeviceCommandPayload(
  strip: StripProfile,
  state: StripLiveState,
  scene?: ScenePreset
): BuiltCommandPayload {
  const dp = strip.dpMap;

  if (strip.driver === 'wled') {
    const bri = Math.round((clamp(state.brightness, 1, 100) / 100) * 255);
    const bodyObj: Record<string, unknown> = {
      on: state.power,
      bri
    };

    if (state.mode === 'solid') {
      const { r, g, b } = hexToRgb(state.solidColor);
      bodyObj.seg = [{ id: 0, fx: 0, col: [[r, g, b]] }];
    } else if (state.mode === 'white') {
      bodyObj.seg = [{ id: 0, fx: 0, col: [[255, 224, 180]] }];
    } else if (state.mode === 'segments') {
      const ledColors = state.segments.map((h) => {
        const { r, g, b } = hexToRgb(h);
        return [r, g, b];
      });
      bodyObj.seg = [{ id: 0, fx: 0, i: ledColors }];
    } else if (scene) {
      const cols = scene.colors.slice(0, 3).map((h) => {
        const { r, g, b } = hexToRgb(h);
        return [r, g, b];
      });
      bodyObj.seg = [
        {
          id: 0,
          fx: scene.wledFxId,
          sx: Math.round((state.sceneSpeed / 100) * 255),
          rev: state.sceneDirection === 'reverse',
          col: cols
        }
      ];
    }

    const body = JSON.stringify(bodyObj);
    return {
      protocol: 'WLED JSON API (HTTP LAN)',
      summary: `on=${state.power}, bri=${bri}, modo=${state.mode}`,
      targetUrlOrPort: `http://${strip.ip}:${strip.port || 80}/json/state`,
      httpMethod: 'POST',
      httpPath: '/json/state',
      httpBody: body,
      rawPreview: body
    };
  }

  if (strip.driver === 'openbeken') {
    const { r, g, b } = hexToRgb(state.solidColor);
    const cmd = !state.power
      ? 'Power OFF'
      : `Backlog Power ON; Dimmer ${state.brightness}; Color ${r},${g},${b}`;
    const encoded = encodeURIComponent(cmd);
    return {
      protocol: 'OpenBeken HTTP Local',
      summary: cmd,
      targetUrlOrPort: `http://${strip.ip}:${strip.port || 80}/cm?cmnd=${encoded}`,
      httpMethod: 'GET',
      httpPath: `/cm?cmnd=${encoded}`,
      rawPreview: cmd
    };
  }

  if (strip.driver === 'esphome') {
    const { r, g, b } = hexToRgb(state.solidColor);
    const bri = Math.round((state.brightness / 100) * 255);
    const path = state.power ? '/light/quigg_rgbic/turn_on' : '/light/quigg_rgbic/turn_off';
    const body = state.power
      ? JSON.stringify({ brightness: bri, r, g, b, effect: scene?.name ?? 'None' })
      : '{}';
    return {
      protocol: 'ESPHome REST API (HTTP LAN)',
      summary: state.power ? `ESPHome turn_on bri=${bri}` : 'ESPHome turn_off',
      targetUrlOrPort: `http://${strip.ip}:${strip.port || 80}${path}`,
      httpMethod: 'POST',
      httpPath: path,
      httpBody: body,
      rawPreview: body
    };
  }

  // Tuya LAN (v3.1/3.3/3.4/3.5) o Simulador mostrando traza Tuya exacta
  const dps: Record<string, unknown> = {
    [String(dp.power)]: state.power
  };

  if (state.power) {
    if (state.mode === 'solid') {
      dps[String(dp.mode)] = 'colour';
      dps[String(dp.colour)] = buildTuyaColourDp24(state.solidColor, state.brightness);
    } else if (state.mode === 'white') {
      dps[String(dp.mode)] = 'white';
      dps[String(dp.brightness)] = Math.round(clamp(state.brightness, 1, 100) * 10);
      dps[String(dp.temp)] = kelvinToTuyaTemp(state.whiteTempKelvin);
    } else if (state.mode === 'segments') {
      const paint = buildTuyaPaintColourDp61(
        state.segments,
        state.brightness,
        state.segmentGradient
      );
      dps[String(dp.mode)] = 'colour';
      dps[String(dp.paintColour)] = paint.base64;
    } else if (state.mode === 'scenes' || state.mode === 'diy') {
      const targetScene = scene ?? {
        tuyaSceneId: 1,
        colors: ['#00c7be', '#007aff', '#af52de'],
        pattern: 'rainbow' as const
      };
      const dream = buildTuyaDreamSceneDp51(
        targetScene,
        state.sceneSpeed,
        state.brightness,
        state.sceneDirection
      );
      dps[String(dp.mode)] = 'scene';
      dps[String(dp.dreamScene)] = dream.base64;
    } else if (state.mode === 'music') {
      dps[String(dp.mode)] = 'music';
      dps[String(dp.musicData)] = bytesToBase64(
        hexToBytes(`01${buildTuyaColourDp24(state.solidColor, state.brightness)}`)
      );
    }
  }

  const jsonStr = JSON.stringify({
    devId: strip.deviceId || 'SIM_QUIGG_6M',
    dps
  });

  return {
    protocol:
      strip.driver === 'simulator'
        ? `Simulador Local (Formato Tuya v${strip.tuyaVersion})`
        : `Tuya LAN TCP v${strip.tuyaVersion}`,
    summary: `DP ${dp.power}=${state.power ? 'ON' : 'OFF'} · Modo ${state.mode} · Brillo ${state.brightness}%`,
    targetUrlOrPort:
      strip.driver === 'simulator'
        ? '127.0.0.1 (Simulador)'
        : `${strip.ip}:${strip.port || 6668}`,
    tuyaDps: dps,
    rawPreview: jsonStr
  };
}
