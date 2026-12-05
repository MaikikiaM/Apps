import { useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  Copy,
  Download,
  LogIn,
  LogOut,
  Plus,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { parseAndValidateBackup } from '../engine/craftGraph';
import type { Item, NotebookExport, NotebookMeta, Recipe } from '../types/models';

interface CoopBackupViewProps {
  firebaseReady: boolean;
  user: User | null;
  activeNotebook: NotebookMeta;
  cloudNotebooks: NotebookMeta[];
  items: Item[];
  recipes: Recipe[];
  localItemsCount: number;
  localRecipesCount: number;
  initialJoinCode?: string;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSelectLocal: () => void;
  onSelectCloudNotebook: (notebookId: string) => void;
  onCreateCloudNotebook: (name: string) => Promise<void>;
  onJoinCloudNotebook: (code: string) => Promise<void>;
  onUploadLocalToActiveCloud: () => Promise<void>;
  onImportBackup: (backup: NotebookExport) => Promise<void>;
}

export function CoopBackupView({
  firebaseReady,
  user,
  activeNotebook,
  cloudNotebooks,
  items,
  recipes,
  localItemsCount,
  localRecipesCount,
  initialJoinCode = '',
  onSignInGoogle,
  onSignOut,
  onSelectLocal,
  onSelectCloudNotebook,
  onCreateCloudNotebook,
  onJoinCloudNotebook,
  onUploadLocalToActiveCloud,
  onImportBackup,
}: CoopBackupViewProps) {
  const [newNotebookName, setNewNotebookName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function runAction(fn: () => Promise<void>, okMessage: string) {
    setErrorMsg('');
    setStatusMsg('');
    setBusy(true);
    try {
      await fn();
      if (okMessage) setStatusMsg(okMessage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error inesperado.');
    } finally {
      setBusy(false);
    }
  }

  function handleExportJson() {
    const payload: NotebookExport = {
      version: 1,
      exportedAt: Date.now(),
      notebookName: activeNotebook.name,
      items,
      recipes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = activeNotebook.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-');
    a.href = url;
    a.download = `pz-craft-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    await runAction(async () => {
      const backup = parseAndValidateBackup(text);
      await onImportBackup(backup);
    }, 'Backup importado correctamente en el cuaderno activo.');
  }

  async function copyInvite(code: string) {
    const shareUrl = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}`;
    await navigator.clipboard.writeText(shareUrl);
    setStatusMsg(`Enlace de invitación copiado (${code}). Mándaselo a tu amigo.`);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {errorMsg && <div className="error-banner">{errorMsg}</div>}
      {statusMsg && <div className="success-banner">{statusMsg}</div>}

      {/* Estado de nube 24/7 */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            {firebaseReady ? (
              <Cloud size={18} style={{ color: 'var(--lime)' }} />
            ) : (
              <CloudOff size={18} style={{ color: 'var(--amber)' }} />
            )}
            Sincronización 24/7 Coop (Firebase Spark — $0/mes)
          </h2>
          {user && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void runAction(onSignOut, 'Sesión cerrada.')}
              disabled={busy}
            >
              <LogOut size={14} /> Salir ({user.displayName || user.email})
            </button>
          )}
        </div>

        {!firebaseReady ? (
          <div className="section-box" style={{ marginBottom: 0 }}>
            <p style={{ marginTop: 0 }}>
              Ahora mismo estás usando el <strong>Modo Local</strong> (todo se guarda en tu navegador y puedes exportar/importar JSON).
              Para activar el modo <strong>Coop 24/7 en la nube</strong> con tu amigo a coste <strong>$0/mes</strong>:
            </p>
            <ol className="muted" style={{ paddingLeft: 20, marginBottom: 0 }}>
              <li>Crea un proyecto gratis en Firebase Console (plan <strong>Spark</strong>, sin tarjeta).</li>
              <li>Activa <strong>Authentication (Google)</strong> y <strong>Firestore Database</strong>.</li>
              <li>Copia <code>.env.example</code> a <code>.env.local</code> con las claves web de tu app Firebase.</li>
              <li>Ejecuta <code>npm run build</code> y <code>firebase deploy</code> (Hosting + <code>firestore.rules</code> ya incluidos).</li>
            </ol>
          </div>
        ) : !user ? (
          <div className="section-box" style={{ marginBottom: 0 }}>
            <p style={{ marginTop: 0 }}>
              Inicia sesión con tu cuenta de Google para crear o unirte a un cuaderno Coop sincronizado en tiempo real 24/7.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void runAction(onSignInGoogle, 'Sesión iniciada con Google.')}
              disabled={busy}
            >
              <LogIn size={16} /> Entrar con Google
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Selector de cuaderno */}
            <div className="section-box" style={{ marginBottom: 0 }}>
              <div className="section-label">Cuaderno activo y disponibles</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className={`list-card ${activeNotebook.mode === 'local' ? 'selected' : ''}`}
                  onClick={onSelectLocal}
                >
                  <div className="list-card-top">
                    <span className="list-card-title">Cuaderno Local (Solo este dispositivo)</span>
                    <span className="badge">
                      {localItemsCount} objetos · {localRecipesCount} recetas
                    </span>
                  </div>
                </button>

                {cloudNotebooks.map((nb) => (
                  <div
                    key={nb.id}
                    className={`list-card ${activeNotebook.id === nb.id ? 'selected' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelectCloudNotebook(nb.id)}
                  >
                    <div className="list-card-top">
                      <span className="list-card-title">
                        <Users size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                        {nb.name}
                      </span>
                      <span className="badge badge-lime">Nube 24/7</span>
                    </div>
                    <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                      <span className="dim">
                        Miembros: {Object.values(nb.memberNames ?? {}).join(', ') || nb.memberUids?.length || 1}
                      </span>
                      {nb.inviteCode && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            void copyInvite(nb.inviteCode!);
                          }}
                        >
                          <Copy size={12} /> Invitar ({nb.inviteCode})
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Crear o unirse */}
            <div className="summary-grid" style={{ marginBottom: 0 }}>
              <div className="section-box" style={{ marginBottom: 0 }}>
                <div className="section-label">Crear cuaderno Coop nuevo</div>
                <div className="inline-row">
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    value={newNotebookName}
                    onChange={(e) => setNewNotebookName(e.target.value)}
                    placeholder="Ej. Server Coop B42"
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || !newNotebookName.trim()}
                    onClick={() =>
                      void runAction(async () => {
                        await onCreateCloudNotebook(newNotebookName);
                        setNewNotebookName('');
                      }, 'Cuaderno Coop creado en la nube.')
                    }
                  >
                    <Plus size={15} /> Crear
                  </button>
                </div>
              </div>

              <div className="section-box" style={{ marginBottom: 0 }}>
                <div className="section-label">Unirse al cuaderno de un amigo</div>
                <div className="inline-row">
                  <input
                    className="input"
                    style={{ flex: 1, textTransform: 'uppercase' }}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Código PZ-XXXXXX"
                  />
                  <button
                    type="button"
                    className="btn btn-lime"
                    disabled={busy || !joinCode.trim()}
                    onClick={() =>
                      void runAction(async () => {
                        await onJoinCloudNotebook(joinCode);
                        setJoinCode('');
                      }, 'Te has unido al cuaderno Coop.')
                    }
                  >
                    <UserPlus size={15} /> Unirse
                  </button>
                </div>
              </div>
            </div>

            {activeNotebook.mode === 'cloud' && (localItemsCount > 0 || localRecipesCount > 0) && (
              <div className="section-box inline-row" style={{ justifyContent: 'space-between', marginBottom: 0 }}>
                <div className="muted">
                  Tienes <strong>{localItemsCount} objetos</strong> y{' '}
                  <strong>{localRecipesCount} recetas</strong> en tu Cuaderno Local.
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      onUploadLocalToActiveCloud,
                      'Datos locales subidos al cuaderno Coop activo.'
                    )
                  }
                >
                  <Upload size={14} /> Subir local a este Coop
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Exportar / Importar Backup JSON */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Copia de seguridad (JSON)</h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Exporta todas tus recetas, objetos y utilidades de input/output en un JSON limpio, o impórtalo en otro cuaderno.
        </p>
        <div className="inline-row">
          <button type="button" className="btn" onClick={handleExportJson}>
            <Download size={15} /> Exportar cuaderno actual ({recipes.length} recetas)
          </button>
          <label className="btn" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Importar JSON
            <input
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportFile(e)}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
