import { History, X } from 'lucide-react';
import { APP_CHANGELOG } from '../constants/changelog';

interface ChangelogModalProps {
  currentVersion: string;
  onClose: () => void;
}

export function ChangelogModal({ currentVersion, onClose }: ChangelogModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h2 className="panel-title">
            <History size={18} style={{ color: 'var(--cyan)' }} />
            Historial de versiones
            <span className="badge badge-cyan">Actual: v{currentVersion}</span>
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <p className="dim" style={{ marginTop: 0, marginBottom: 14 }}>
          Este registro se actualiza únicamente en saltos de unidad o décima (estructura{' '}
          <code>x.x.0</code>). Los ajustes menores de centésima (<code>x.x.n</code>) no generan
          entrada nueva.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {APP_CHANGELOG.map((entry, idx) => (
            <div
              key={entry.version}
              className="section-box"
              style={{
                marginBottom: 0,
                borderColor: idx === 0 ? 'rgba(56, 189, 248, 0.45)' : undefined,
              }}
            >
              <div className="list-card-top" style={{ marginBottom: 6 }}>
                <div className="inline-row">
                  <span className={`badge ${idx === 0 ? 'badge-cyan' : 'badge-amber'}`}>
                    v{entry.version}
                  </span>
                  <strong>{entry.title}</strong>
                </div>
                {idx === 0 && <span className="badge badge-lime">Última décima</span>}
              </div>

              <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
                {entry.changes.map((line, i) => (
                  <li key={i} style={{ marginBottom: 3 }}>
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
