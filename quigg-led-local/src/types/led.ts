export type DeviceDriverType =
  | 'tuya-lan'
  | 'wled'
  | 'openbeken'
  | 'esphome'
  | 'simulator';

export type TuyaProtocolVersion = '3.1' | '3.3' | '3.4' | '3.5';

export type ControlMode =
  | 'solid'
  | 'white'
  | 'segments'
  | 'scenes'
  | 'diy'
  | 'music';

export type PaintTool = 'brush' | 'bucket' | 'gradient' | 'mirror' | 'eraser';

export type ScenePattern =
  | 'rainbow'
  | 'chase'
  | 'breathe'
  | 'fire'
  | 'ocean'
  | 'twinkle'
  | 'sweep'
  | 'pulse'
  | 'aurora'
  | 'gradient';

export type MusicStyle = 'spectrum' | 'bass-pulse' | 'reactive-rainbow' | 'ambient-glow';

export interface TuyaDpMap {
  power: number;        // default 20 (switch_led)
  mode: number;         // default 21 (work_mode: white | colour | scene | music)
  brightness: number;   // default 22 (bright_value 10..1000)
  temp: number;         // default 23 (temp_value 0..1000)
  colour: number;       // default 24 (colour_data HSV hex)
  scene: number;        // default 25 (scene_data)
  countdown: number;    // default 26 (countdown seconds)
  dreamScene: number;   // default 51 (dreamlight_scene_mode raw)
  musicData: number;    // default 52 (dreamlightmic_music_data raw)
  ledCount: number;     // default 53 (led_number_set)
  paintColour: number;  // default 61 (paint_colour_data raw)
}

export interface StripHardwareSpecs {
  lengthMeters: number;     // 6 m
  voltage: number;          // 24 V
  wattsPerMeter: number;    // 3 W/m -> 18 W max
  ipRating: string;         // IP65
  segmentCount: number;     // e.g. 20 segments (30 cm/segment)
  icChip: string;           // RGBIC / SM16703
}

export interface StripProfile {
  id: string;
  name: string;
  location: string;
  driver: DeviceDriverType;
  ip: string;
  port: number;
  deviceId: string;
  localSecret: string; // 16-char Tuya local key or empty for WLED/OpenBeken/Simulator
  tuyaVersion: TuyaProtocolVersion;
  dpMap: TuyaDpMap;
  specs: StripHardwareSpecs;
  isolatedVerified: boolean;
}

export interface ScenePreset {
  id: string;
  name: string;
  category: 'Ambiente' | 'Fiesta' | 'Naturaleza' | 'Relax';
  description: string;
  pattern: ScenePattern;
  colors: string[]; // hex strings e.g. '#ff3b30'
  defaultSpeed: number; // 1..100
  tuyaSceneId: number; // 1..18 mapping for DP 51
  wledFxId: number;    // mapping for WLED /json/state
}

export interface DiyScene {
  id: string;
  name: string;
  pattern: ScenePattern;
  colors: string[];
  speed: number;
  direction: 'forward' | 'reverse';
  segmentBlend: boolean;
}

export interface CountdownState {
  active: boolean;
  action: 'off' | 'on';
  remainingSeconds: number;
  targetEpochMs: number | null;
}

export interface ScheduleRule {
  id: string;
  stripId: string;
  label: string;
  enabled: boolean;
  hour: number;
  minute: number;
  days: number[]; // 0=Dom..6=Sab
  action: 'on' | 'off' | 'scene';
  colorHex: string;
  brightness: number;
  sceneId?: string;
}

export interface StripLiveState {
  power: boolean;
  mode: ControlMode;
  brightness: number;       // 1..100
  solidColor: string;       // '#RRGGBB'
  whiteTempKelvin: number;  // 2700..6500
  segments: string[];       // length == specs.segmentCount, '#RRGGBB' or '#000000'
  segmentGradient: boolean;
  activeSceneId: string;
  sceneSpeed: number;       // 1..100
  sceneDirection: 'forward' | 'reverse';
  activeDiyId: string;
  musicStyle: MusicStyle;
  musicSensitivity: number; // 1..100
  countdown: CountdownState;
}

export interface AuditPacketEntry {
  id: string;
  timestamp: string;
  direction: 'TX' | 'RX' | 'BLOCKED' | 'INFO';
  target: string;
  protocol: string;
  summary: string;
  rawPayload: string;
  bytes: number;
}

export interface DiscoveredLanDevice {
  ip: string;
  port: number;
  driverHint: DeviceDriverType;
  deviceId?: string;
  version?: string;
  productKey?: string;
  name?: string;
  mac?: string;
  rawSummary: string;
}

export interface AppPersistedState {
  version: number;
  strips: StripProfile[];
  activeStripId: string;
  statesByStripId: Record<string, StripLiveState>;
  diyScenes: DiyScene[];
  schedules: ScheduleRule[];
  bridgeUrl: string;
  blockedAttemptCount: number;
}
