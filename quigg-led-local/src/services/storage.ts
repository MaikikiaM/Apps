import {
  DEFAULT_DIY_SCENES,
  DEFAULT_STRIPS,
  SCENE_PRESETS
} from '../constants/scenes';
import { buildGradientSegments } from '../protocol/colorMath';
import type { AppPersistedState, StripLiveState } from '../types/led';
import { isAndroidNativeAvailable } from './nativeBridge';

const STORAGE_KEY = 'quigg_local_state_v1';

export function createDefaultLiveState(segmentCount = 20): StripLiveState {
  return {
    power: true,
    mode: 'segments',
    brightness: 82,
    solidColor: '#00d2ff',
    whiteTempKelvin: 3500,
    segments: buildGradientSegments(['#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'], segmentCount),
    segmentGradient: true,
    activeSceneId: SCENE_PRESETS[0].id,
    sceneSpeed: 60,
    sceneDirection: 'forward',
    activeDiyId: DEFAULT_DIY_SCENES[0].id,
    musicStyle: 'spectrum',
    musicSensitivity: 68,
    countdown: {
      active: false,
      action: 'off',
      remainingSeconds: 0,
      targetEpochMs: null
    }
  };
}

export function createDefaultAppState(): AppPersistedState {
  const defaultStrip = DEFAULT_STRIPS[0];
  return {
    version: 1,
    strips: DEFAULT_STRIPS,
    activeStripId: defaultStrip.id,
    statesByStripId: {
      [defaultStrip.id]: createDefaultLiveState(defaultStrip.specs.segmentCount)
    },
    diyScenes: DEFAULT_DIY_SCENES,
    schedules: [
      {
        id: 'sched-night-off',
        stripId: defaultStrip.id,
        label: 'Apagado nocturno automático',
        enabled: false,
        hour: 23,
        minute: 45,
        days: [0, 1, 2, 3, 4, 5, 6],
        action: 'off',
        colorHex: '#000000',
        brightness: 0
      }
    ],
    bridgeUrl: 'http://127.0.0.1:8787',
    blockedAttemptCount: 0
  };
}

export function loadPersistedState(): AppPersistedState {
  const fallback = createDefaultAppState();
  try {
    let raw = '';
    if (isAndroidNativeAvailable() && window.QuiggNative) {
      raw = window.QuiggNative.loadDurableBackup() || '';
    }
    if (!raw) {
      raw = localStorage.getItem(STORAGE_KEY) || '';
    }
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppPersistedState>;
    if (!parsed || !Array.isArray(parsed.strips) || parsed.strips.length === 0) {
      return fallback;
    }
    return {
      ...fallback,
      ...parsed,
      strips: parsed.strips,
      statesByStripId: {
        ...fallback.statesByStripId,
        ...(parsed.statesByStripId ?? {})
      },
      diyScenes: Array.isArray(parsed.diyScenes) ? parsed.diyScenes : fallback.diyScenes,
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : fallback.schedules
    };
  } catch {
    return fallback;
  }
}

export function savePersistedState(state: AppPersistedState): void {
  try {
    const json = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, json);
    if (isAndroidNativeAvailable() && window.QuiggNative) {
      window.QuiggNative.saveDurableBackup(json);
    }
  } catch {
    // Silencioso ante cuotas de almacenamiento
  }
}

export function exportJsonFile(filename: string, data: unknown): string {
  const json = JSON.stringify(data, null, 2);
  if (isAndroidNativeAvailable() && window.QuiggNative) {
    const savedPath = window.QuiggNative.exportBackupToDownloads(filename, json);
    if (savedPath) return savedPath;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
