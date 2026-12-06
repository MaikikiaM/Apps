import { Power, ShieldCheck, Zap } from 'lucide-react';
import { estimatePowerTelemetry } from '../protocol/colorMath';
import type { StripLiveState, StripProfile } from '../types/led';

interface Props {
  strip: StripProfile;
  state: StripLiveState;
  previewSegments: string[];
  onTogglePower: () => void;
}

export function StripPreviewBanner({
  strip,
  state,
  previewSegments,
  onTogglePower
}: Props) {
  const powerInfo = estimatePowerTelemetry(strip.specs, state);
  const glowColors = state.power
    ? previewSegments.filter((_, i) => i % Math.max(1, Math.floor(previewSegments.length / 5)) === 0)
    : [];
  const glowGradient =
    glowColors.length >= 2
      ? `linear-gradient(90deg, ${glowColors.join(', ')})`
      : glowColors[0] || '#0f172a';

  return (
    <section className="strip-banner" aria-label="Vista previa de tira LED">
      <div className="strip-banner-top">
        <div className="strip-meta">
          <div className="strip-title-row">
            <span className="strip-name">{strip.name}</span>
            <span className="spec-pill">
              {strip.specs.lengthMeters}m · {strip.specs.voltage}V · {strip.specs.ipRating}
            </span>
          </div>
          <div className="strip-sub-row">
            <span className="driver-tag">
              <ShieldCheck size={13} />
              {strip.driver === 'simulator'
                ? 'Simulador Local'
                : strip.driver === 'tuya-lan'
                  ? `Tuya LAN (${strip.ip})`
                  : `${strip.driver.toUpperCase()} (${strip.ip})`}
            </span>
            <span className="telemetry-tag">
              <Zap size={13} />
              {powerInfo.watts}W / {powerInfo.maxWatts}W ({powerInfo.amps}A)
            </span>
          </div>
        </div>

        <button
          type="button"
          className={`power-btn ${state.power ? 'on' : 'off'}`}
          onClick={onTogglePower}
          aria-label={state.power ? 'Apagar tira LED' : 'Encender tira LED'}
        >
          <Power size={22} />
          <span>{state.power ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      <div className="led-visualizer-wrap">
        {state.power && (
          <div
            className="led-ambient-halo"
            style={{ background: glowGradient, opacity: 0.25 + (state.brightness / 100) * 0.45 }}
          />
        )}
        <div className="led-strip-rail">
          {previewSegments.map((hex, idx) => (
            <div
              key={idx}
              className="led-diode"
              title={`Segmento ${idx + 1}: ${hex}`}
              style={{
                backgroundColor: hex,
                boxShadow: state.power && hex !== '#0f1626' ? `0 0 10px ${hex}` : 'none'
              }}
            />
          ))}
        </div>
        <div className="led-meter-scale">
          <span>0 m</span>
          <span>{(strip.specs.lengthMeters * 0.25).toFixed(1)} m</span>
          <span>{(strip.specs.lengthMeters * 0.5).toFixed(1)} m</span>
          <span>{(strip.specs.lengthMeters * 0.75).toFixed(1)} m</span>
          <span>{strip.specs.lengthMeters} m</span>
        </div>
      </div>
    </section>
  );
}
