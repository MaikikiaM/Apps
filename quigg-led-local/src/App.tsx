import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  ShieldCheck,
  Sliders,
  Sparkles
} from 'lucide-react';
import { ControlTab } from './components/ControlTab';
import { PrivacyAuditTab } from './components/PrivacyAuditTab';
import { ScenesMusicTab } from './components/ScenesMusicTab';
import { SchedulesLocationsTab } from './components/SchedulesLocationsTab';
import { StripPreviewBanner } from './components/StripPreviewBanner';
import { SCENE_PRESETS } from './constants/scenes';
import {
  createAuditEntry,
  dispatchStripCommand,
  scanLanForDevices,
  testFirewallGuardAttempt
} from './services/nativeBridge';
import { computePreviewSegments } from './services/sceneAnimator';
import {
  createDefaultLiveState,
  exportJsonFile,
  loadPersistedState,
  savePersistedState
} from './services/storage';
import type {
  AppPersistedState,
  AuditPacketEntry,
  DiscoveredLanDevice,
  DiyScene,
  ScheduleRule,
  StripLiveState,
  StripProfile
} from './types/led';

type MainTab = 'control' | 'scenes' | 'schedules' | 'privacy';

const MAX_AUDIT_ENTRIES = 120;

export function App() {
  const [appState, setAppState] = useState<AppPersistedState>(() => loadPersistedState());
  const [activeTab, setActiveTab] = useState<MainTab>('control');
  const [auditLog, setAuditLog] = useState<AuditPacketEntry[]>(() => [
    createAuditEntry({
      direction: 'INFO',
      target: 'LocalNetworkGuard',
      protocol: 'Arranque Seguro',
      summary: 'App iniciada en modo 100% offline/LAN. Cero conexiones salientes a Internet.',
      rawPayload: 'CSP=strict-local | RFC1918-only=true',
      bytes: 0
    })
  ]);
  const [discoveredDevices, setDiscoveredDevices] = useState<DiscoveredLanDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [animTimeMs, setAnimTimeMs] = useState(0);
  const [musicBins, setMusicBins] = useState<number[]>(() => Array(16).fill(0.25));

  const lastScheduleFiredRef = useRef<string>('');
  const appStateRef = useRef<AppPersistedState>(appState);
  appStateRef.current = appState;

  const activeStrip = useMemo(
    () =>
      appState.strips.find((s) => s.id === appState.activeStripId) ?? appState.strips[0],
    [appState.strips, appState.activeStripId]
  );

  const liveState: StripLiveState = useMemo(
    () =>
      appState.statesByStripId[activeStrip.id] ??
      createDefaultLiveState(activeStrip.specs.segmentCount),
    [appState.statesByStripId, activeStrip]
  );

  const activeScene = useMemo(
    () => SCENE_PRESETS.find((s) => s.id === liveState.activeSceneId) ?? SCENE_PRESETS[0],
    [liveState.activeSceneId]
  );

  const activeDiy = useMemo(
    () =>
      appState.diyScenes.find((d) => d.id === liveState.activeDiyId) ??
      appState.diyScenes[0],
    [appState.diyScenes, liveState.activeDiyId]
  );

  useEffect(() => {
    savePersistedState(appState);
  }, [appState]);

  const appendAudit = useCallback((entries: AuditPacketEntry[], blockedDelta = 0) => {
    if (entries.length === 0 && blockedDelta === 0) return;
    setAuditLog((prev) => [...entries, ...prev].slice(0, MAX_AUDIT_ENTRIES));
    if (blockedDelta > 0) {
      setAppState((prev) => ({
        ...prev,
        blockedAttemptCount: prev.blockedAttemptCount + blockedDelta
      }));
    }
  }, []);

  const sendToStrip = useCallback(
    async (strip: StripProfile, nextState: StripLiveState) => {
      const sceneForCmd =
        nextState.mode === 'scenes'
          ? SCENE_PRESETS.find((s) => s.id === nextState.activeSceneId)
          : nextState.mode === 'diy'
            ? (() => {
                const diy = appState.diyScenes.find((d) => d.id === nextState.activeDiyId);
                return diy
                  ? {
                      id: diy.id,
                      name: diy.name,
                      category: 'Ambiente' as const,
                      description: 'DIY',
                      pattern: diy.pattern,
                      colors: diy.colors,
                      defaultSpeed: diy.speed,
                      tuyaSceneId: 17,
                      wledFxId: 9
                    }
                  : undefined;
              })()
            : undefined;

      const outcome = await dispatchStripCommand(
        strip,
        nextState,
        appState.bridgeUrl,
        sceneForCmd
      );
      appendAudit(outcome.entries, outcome.blocked ? 1 : 0);
    },
    [appState.bridgeUrl, appState.diyScenes, appendAudit]
  );

  const updateActiveStripState = useCallback(
    (patch: Partial<StripLiveState>, dispatchNow = false) => {
      setAppState((prev) => {
        const current =
          prev.statesByStripId[activeStrip.id] ??
          createDefaultLiveState(activeStrip.specs.segmentCount);
        const updated: StripLiveState = { ...current, ...patch };
        if (dispatchNow) {
          void sendToStrip(activeStrip, updated);
        }
        return {
          ...prev,
          statesByStripId: {
            ...prev.statesByStripId,
            [activeStrip.id]: updated
          }
        };
      });
    },
    [activeStrip, sendToStrip]
  );

  // Animación de vista previa en vivo para escenas dinámicas / DIY / música
  useEffect(() => {
    const isAnimated =
      liveState.power &&
      (liveState.mode === 'scenes' ||
        liveState.mode === 'diy' ||
        liveState.mode === 'music');
    if (!isAnimated) return;

    let rafId = 0;
    const start = performance.now();
    const loop = (now: number) => {
      setAnimTimeMs(now - start);
      if (liveState.mode === 'music') {
        // Si no hay mic activo, suavizamos pulso demo suave
        setMusicBins((prev) =>
          prev.map((v, i) => {
            const target = 0.25 + 0.55 * Math.abs(Math.sin(now * 0.004 + i * 0.6));
            return v * 0.85 + target * 0.15;
          })
        );
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [liveState.power, liveState.mode]);

  // Tick de cuenta atrás (1s) + evaluación de rutinas horarias
  useEffect(() => {
    const id = window.setInterval(() => {
      const nowMs = Date.now();
      const prev = appStateRef.current;
      let changed = false;
      const nextStates = { ...prev.statesByStripId };
      const pendingDispatches: Array<{ strip: StripProfile; state: StripLiveState }> = [];

      for (const strip of prev.strips) {
        const st = nextStates[strip.id];
        if (!st || !st.countdown.active || !st.countdown.targetEpochMs) continue;
        const rem = Math.max(0, Math.ceil((st.countdown.targetEpochMs - nowMs) / 1000));
        if (rem !== st.countdown.remainingSeconds) {
          changed = true;
          if (rem === 0) {
            const triggered: StripLiveState = {
              ...st,
              power: st.countdown.action === 'on',
              countdown: {
                active: false,
                action: 'off',
                remainingSeconds: 0,
                targetEpochMs: null
              }
            };
            nextStates[strip.id] = triggered;
            pendingDispatches.push({ strip, state: triggered });
          } else {
            nextStates[strip.id] = {
              ...st,
              countdown: { ...st.countdown, remainingSeconds: rem }
            };
          }
        }
      }

      // Horarios semanales locales
      const d = new Date(nowMs);
      const minuteKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}-${d.getMinutes()}`;
      if (lastScheduleFiredRef.current !== minuteKey) {
        const day = d.getDay();
        const hh = d.getHours();
        const mm = d.getMinutes();
        for (const rule of prev.schedules) {
          if (
            rule.enabled &&
            rule.hour === hh &&
            rule.minute === mm &&
            rule.days.includes(day)
          ) {
            lastScheduleFiredRef.current = minuteKey;
            const targetStrip = prev.strips.find((s) => s.id === rule.stripId);
            const cur = nextStates[rule.stripId];
            if (targetStrip && cur) {
              changed = true;
              const triggered: StripLiveState = {
                ...cur,
                power: rule.action !== 'off',
                brightness: rule.action === 'off' ? cur.brightness : rule.brightness
              };
              nextStates[rule.stripId] = triggered;
              pendingDispatches.push({ strip: targetStrip, state: triggered });
            }
          }
        }
      }

      if (changed) {
        setAppState((curr) => ({
          ...curr,
          statesByStripId: { ...curr.statesByStripId, ...nextStates }
        }));
        for (const item of pendingDispatches) {
          void sendToStrip(item.strip, item.state);
        }
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [sendToStrip]);

  const previewSegments = useMemo(
    () =>
      computePreviewSegments(
        liveState,
        activeStrip.specs.segmentCount,
        activeScene,
        activeDiy,
        animTimeMs,
        musicBins
      ),
    [liveState, activeStrip.specs.segmentCount, activeScene, activeDiy, animTimeMs, musicBins]
  );

  const handleScanLan = async () => {
    setScanning(true);
    const res = await scanLanForDevices(appState.bridgeUrl, 3000);
    setDiscoveredDevices(res.devices);
    appendAudit([res.log], res.log.direction === 'BLOCKED' ? 1 : 0);
    setScanning(false);
  };

  const handleApplyDiscovered = (dev: DiscoveredLanDevice) => {
    const updated: StripProfile = {
      ...activeStrip,
      driver: dev.driverHint,
      ip: dev.ip,
      port: dev.port,
      deviceId: dev.deviceId || activeStrip.deviceId,
      tuyaVersion:
        dev.version === '3.5' || dev.version === '3.4' || dev.version === '3.3' || dev.version === '3.1'
          ? dev.version
          : activeStrip.tuyaVersion
    };
    setAppState((prev) => ({
      ...prev,
      strips: prev.strips.map((s) => (s.id === updated.id ? updated : s))
    }));
    appendAudit([
      createAuditEntry({
        direction: 'INFO',
        target: `${dev.ip}:${dev.port}`,
        protocol: 'Vinculación LAN',
        summary: `Tira "${updated.name}" vinculada a ${dev.ip} (${dev.driverHint}).`,
        rawPayload: JSON.stringify(dev),
        bytes: 0
      })
    ]);
    setActiveTab('schedules');
  };

  const handleSaveStrip = (strip: StripProfile) => {
    setAppState((prev) => {
      const exists = prev.strips.some((s) => s.id === strip.id);
      const nextStrips = exists
        ? prev.strips.map((s) => (s.id === strip.id ? strip : s))
        : [...prev.strips, strip];
      const existingLive =
        prev.statesByStripId[strip.id] ?? createDefaultLiveState(strip.specs.segmentCount);
      const targetLen = Math.max(4, strip.specs.segmentCount);
      const resizedSegments = Array.from({ length: targetLen }, (_, idx) =>
        existingLive.segments[idx % Math.max(1, existingLive.segments.length)] ?? '#06b6d4'
      );
      return {
        ...prev,
        strips: nextStrips,
        statesByStripId: {
          ...prev.statesByStripId,
          [strip.id]: { ...existingLive, segments: resizedSegments }
        }
      };
    });
  };

  const handleDeleteStrip = (id: string) => {
    setAppState((prev) => {
      const nextStrips = prev.strips.filter((s) => s.id !== id);
      if (nextStrips.length === 0) return prev;
      const nextActive = prev.activeStripId === id ? nextStrips[0].id : prev.activeStripId;
      return { ...prev, strips: nextStrips, activeStripId: nextActive };
    });
  };

  const handleSaveDiy = (scene: DiyScene) => {
    setAppState((prev) => ({
      ...prev,
      diyScenes: [scene, ...prev.diyScenes]
    }));
  };

  const handleDeleteDiy = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      diyScenes: prev.diyScenes.filter((d) => d.id !== id)
    }));
  };

  const handleAddSchedule = (rule: ScheduleRule) => {
    setAppState((prev) => ({
      ...prev,
      schedules: [...prev.schedules, rule]
    }));
  };

  const handleToggleSchedule = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      schedules: prev.schedules.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      )
    }));
  };

  const handleDeleteSchedule = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((r) => r.id !== id)
    }));
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <span className="brand-dot" />
          <div>
            <h1>QuiggLocal</h1>
            <span className="brand-sub">Control Privado LAN · Sin Nube</span>
          </div>
        </div>

        <select
          className="strip-switcher"
          aria-label="Seleccionar tira LED"
          value={activeStrip.id}
          onChange={(e) =>
            setAppState((prev) => ({ ...prev, activeStripId: e.target.value }))
          }
        >
          {appState.strips.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.location})
            </option>
          ))}
        </select>
      </header>

      <main className="main-content">
        <StripPreviewBanner
          strip={activeStrip}
          state={liveState}
          previewSegments={previewSegments}
          onTogglePower={() =>
            updateActiveStripState({ power: !liveState.power }, true)
          }
        />

        {activeTab === 'control' && (
          <ControlTab
            state={liveState}
            segmentCount={activeStrip.specs.segmentCount}
            onChange={updateActiveStripState}
          />
        )}

        {activeTab === 'scenes' && (
          <ScenesMusicTab
            state={liveState}
            diyScenes={appState.diyScenes}
            musicBins={musicBins}
            onUpdateMusicBins={setMusicBins}
            onChange={updateActiveStripState}
            onSaveDiy={handleSaveDiy}
            onDeleteDiy={handleDeleteDiy}
          />
        )}

        {activeTab === 'schedules' && (
          <SchedulesLocationsTab
            strips={appState.strips}
            activeStrip={activeStrip}
            state={liveState}
            schedules={appState.schedules}
            onSelectStrip={(id) =>
              setAppState((prev) => ({ ...prev, activeStripId: id }))
            }
            onSaveStrip={handleSaveStrip}
            onDeleteStrip={handleDeleteStrip}
            onStartCountdown={(minutes, action) =>
              updateActiveStripState(
                {
                  countdown: {
                    active: true,
                    action,
                    remainingSeconds: minutes * 60,
                    targetEpochMs: Date.now() + minutes * 60 * 1000
                  }
                },
                true
              )
            }
            onCancelCountdown={() =>
              updateActiveStripState({
                countdown: {
                  active: false,
                  action: 'off',
                  remainingSeconds: 0,
                  targetEpochMs: null
                }
              })
            }
            onAddSchedule={handleAddSchedule}
            onToggleSchedule={handleToggleSchedule}
            onDeleteSchedule={handleDeleteSchedule}
          />
        )}

        {activeTab === 'privacy' && (
          <PrivacyAuditTab
            activeStrip={activeStrip}
            bridgeUrl={appState.bridgeUrl}
            auditLog={auditLog}
            blockedCount={appState.blockedAttemptCount}
            discoveredDevices={discoveredDevices}
            scanning={scanning}
            onScanLan={handleScanLan}
            onApplyDiscoveredDevice={handleApplyDiscovered}
            onTestFirewall={(host) => {
              const entry = testFirewallGuardAttempt(host);
              appendAudit([entry], entry.direction === 'BLOCKED' ? 1 : 0);
            }}
            onClearLog={() => setAuditLog([])}
            onExportLog={() => {
              const out = exportJsonFile(`quigg_audit_${Date.now()}.json`, {
                exportedAt: new Date().toISOString(),
                blockedCount: appState.blockedAttemptCount,
                entries: auditLog
              });
              appendAudit([
                createAuditEntry({
                  direction: 'INFO',
                  target: 'Almacenamiento Local',
                  protocol: 'Exportación',
                  summary: `Auditoría exportada a ${out}`,
                  rawPayload: out,
                  bytes: 0
                })
              ]);
            }}
            onMarkIsolated={(verified) =>
              handleSaveStrip({ ...activeStrip, isolatedVerified: verified })
            }
            onUpdateBridgeUrl={(url) =>
              setAppState((prev) => ({ ...prev, bridgeUrl: url }))
            }
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navegación principal">
        <button
          type="button"
          className={activeTab === 'control' ? 'active' : ''}
          onClick={() => setActiveTab('control')}
        >
          <Sliders size={20} />
          <span>Control</span>
        </button>
        <button
          type="button"
          className={activeTab === 'scenes' ? 'active' : ''}
          onClick={() => setActiveTab('scenes')}
        >
          <Sparkles size={20} />
          <span>Escenas</span>
        </button>
        <button
          type="button"
          className={activeTab === 'schedules' ? 'active' : ''}
          onClick={() => setActiveTab('schedules')}
        >
          <Clock size={20} />
          <span>Horarios</span>
        </button>
        <button
          type="button"
          className={activeTab === 'privacy' ? 'active' : ''}
          onClick={() => setActiveTab('privacy')}
        >
          <ShieldCheck size={20} />
          <span>Seguridad</span>
        </button>
      </nav>
    </div>
  );
}
export default App;
