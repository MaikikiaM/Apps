import type { DiyScene, ScenePreset, StripProfile } from '../types/led';

export const SCENE_PRESETS: ScenePreset[] = [
  {
    id: 'rainbow-flow',
    name: 'Arcoíris Fluido',
    category: 'Fiesta',
    description: 'Espectro RGBIC continuo recorriendo los 6 metros.',
    pattern: 'rainbow',
    colors: ['#ff2d55', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#af52de'],
    defaultSpeed: 65,
    tuyaSceneId: 1,
    wledFxId: 9
  },
  {
    id: 'sunset-warm',
    name: 'Atardecer Cálido',
    category: 'Ambiente',
    description: 'Transición suave de ámbar dorado a magenta profundo.',
    pattern: 'gradient',
    colors: ['#ff5e3a', '#ff9500', '#ff2a68', '#7b2cbf'],
    defaultSpeed: 30,
    tuyaSceneId: 2,
    wledFxId: 46
  },
  {
    id: 'ocean-deep',
    name: 'Océano Profundo',
    category: 'Naturaleza',
    description: 'Olas turquesa y azul cobalto relajantes.',
    pattern: 'ocean',
    colors: ['#0077b6', '#00b4d8', '#48cae4', '#023e8a'],
    defaultSpeed: 40,
    tuyaSceneId: 3,
    wledFxId: 101
  },
  {
    id: 'fireplace',
    name: 'Chimenea',
    category: 'Ambiente',
    description: 'Brasas cálidas con parpadeo orgánico realista.',
    pattern: 'fire',
    colors: ['#ff3b00', '#ff7b00', '#ffb703', '#7f1d1d'],
    defaultSpeed: 55,
    tuyaSceneId: 4,
    wledFxId: 66
  },
  {
    id: 'aurora',
    name: 'Aurora Boreal',
    category: 'Naturaleza',
    description: 'Cortinas de verde esmeralda, cian y violeta polar.',
    pattern: 'aurora',
    colors: ['#10b981', '#06b6d4', '#6366f1', '#a855f7'],
    defaultSpeed: 35,
    tuyaSceneId: 5,
    wledFxId: 38
  },
  {
    id: 'cyber-chase',
    name: 'Persecución Neón',
    category: 'Fiesta',
    description: 'Estelas cian y fucsia cruzando a alta velocidad.',
    pattern: 'chase',
    colors: ['#00f5d4', '#f72585', '#7209b7'],
    defaultSpeed: 78,
    tuyaSceneId: 6,
    wledFxId: 28
  },
  {
    id: 'reading-focus',
    name: 'Lectura Confort',
    category: 'Relax',
    description: 'Blanco neutro-cálido estable sin parpadeos.',
    pattern: 'breathe',
    colors: ['#ffe8c2', '#ffd699'],
    defaultSpeed: 15,
    tuyaSceneId: 7,
    wledFxId: 0
  },
  {
    id: 'night-amber',
    name: 'Noche Ámbar',
    category: 'Relax',
    description: 'Luz nocturna tenue sin azul para descansar la vista.',
    pattern: 'breathe',
    colors: ['#ff6b1a', '#b33900'],
    defaultSpeed: 18,
    tuyaSceneId: 8,
    wledFxId: 2
  },
  {
    id: 'forest-breeze',
    name: 'Brisa del Bosque',
    category: 'Naturaleza',
    description: 'Tonos hoja verde, menta y amarillo solar.',
    pattern: 'sweep',
    colors: ['#15803d', '#22c55e', '#84cc16', '#10b981'],
    defaultSpeed: 36,
    tuyaSceneId: 9,
    wledFxId: 75
  },
  {
    id: 'confetti-party',
    name: 'Confeti Fiesta',
    category: 'Fiesta',
    description: 'Destellos multicolores aleatorios por segmento.',
    pattern: 'twinkle',
    colors: ['#ff006e', '#fb5607', '#ffbe0b', '#3a86ff', '#8338ec'],
    defaultSpeed: 75,
    tuyaSceneId: 10,
    wledFxId: 74
  },
  {
    id: 'cinema-bias',
    name: 'Cine Trasero TV',
    category: 'Ambiente',
    description: 'Halo suave azul-índigo para evitar fatiga ocular.',
    pattern: 'gradient',
    colors: ['#1e3a8a', '#312e81', '#0f172a', '#1d4ed8'],
    defaultSpeed: 22,
    tuyaSceneId: 11,
    wledFxId: 46
  },
  {
    id: 'starlight',
    name: 'Cielo Estrellado',
    category: 'Relax',
    description: 'Centelleo suave blanco frío y azul noche.',
    pattern: 'twinkle',
    colors: ['#e0f2fe', '#38bdf8', '#1e293b', '#93c5fd'],
    defaultSpeed: 42,
    tuyaSceneId: 12,
    wledFxId: 80
  },
  {
    id: 'cyber-pulse',
    name: 'Pulso Gaming',
    category: 'Fiesta',
    description: 'Latido sincronizado rojo carmesí y azul eléctrico.',
    pattern: 'pulse',
    colors: ['#ef4444', '#3b82f6', '#8b5cf6'],
    defaultSpeed: 70,
    tuyaSceneId: 13,
    wledFxId: 63
  },
  {
    id: 'sunrise',
    name: 'Amanecer Suave',
    category: 'Naturaleza',
    description: 'Despertar progresivo de rojo coral a blanco día.',
    pattern: 'sweep',
    colors: ['#f97316', '#facc15', '#fef3c7'],
    defaultSpeed: 20,
    tuyaSceneId: 14,
    wledFxId: 11
  },
  {
    id: 'meditation',
    name: 'Respiración Zen',
    category: 'Relax',
    description: 'Ciclo lento de respiración violeta y lavanda.',
    pattern: 'breathe',
    colors: ['#a78bfa', '#c084fc', '#6366f1'],
    defaultSpeed: 24,
    tuyaSceneId: 15,
    wledFxId: 2
  },
  {
    id: 'festive-xmas',
    name: 'Navidad Clásica',
    category: 'Fiesta',
    description: 'Alternancia de rojo rubí, verde pino y dorado cálido.',
    pattern: 'chase',
    colors: ['#dc2626', '#16a34a', '#f59e0b'],
    defaultSpeed: 50,
    tuyaSceneId: 16,
    wledFxId: 44
  }
];

export const DEFAULT_DIY_SCENES: DiyScene[] = [
  {
    id: 'diy-terrace',
    name: 'Terraza Nocturna',
    pattern: 'aurora',
    colors: ['#06b6d4', '#3b82f6', '#10b981'],
    speed: 38,
    direction: 'forward',
    segmentBlend: true
  },
  {
    id: 'diy-desk',
    name: 'Escritorio Retro',
    pattern: 'gradient',
    colors: ['#ff2a6d', '#05d9e8', '#7700a6'],
    speed: 45,
    direction: 'forward',
    segmentBlend: true
  }
];

export const DEFAULT_STRIPS: StripProfile[] = [
  {
    id: 'quigg-salon-6m',
    name: 'QUIGG RGBIC 6m',
    location: 'Salón (Principal)',
    driver: 'simulator',
    ip: '192.168.1.50',
    port: 6668,
    deviceId: '',
    localSecret: '',
    tuyaVersion: '3.4',
    dpMap: {
      power: 20,
      mode: 21,
      brightness: 22,
      temp: 23,
      colour: 24,
      scene: 25,
      countdown: 26,
      dreamScene: 51,
      musicData: 52,
      ledCount: 53,
      paintColour: 61
    },
    specs: {
      lengthMeters: 6,
      voltage: 24,
      wattsPerMeter: 3,
      ipRating: 'IP65',
      segmentCount: 20,
      icChip: 'RGBIC (SM16703 / 24V)'
    },
    isolatedVerified: false
  }
];

export const TUYA_BLOCKED_DOMAINS: string[] = [
  '*.tuyaeu.com',
  '*.tuyacn.com',
  '*.tuyaus.com',
  '*.tuyain.com',
  '*.iot-dns.com',
  'mq.mb.tuyaeu.com',
  'a2.tuyaeu.com',
  'a3.tuyaeu.com',
  'px.tuyaeu.com',
  'm2.tuyaeu.com',
  'tuya-iot.com',
  'smartlife-api.com'
];
