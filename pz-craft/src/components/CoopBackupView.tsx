import { useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  HardDrive,
  LogIn,
  LogOut,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { parseAndValidateBackup } from '../engine/craftGraph';
import type { LocalNotebookState } from '../services/notebookService';
import type {
  CraftObjective,
  Item,
  NotebookExport,
  NotebookMeta,
  Recipe,
  SkillBook,
  SurvivorCharacter,
} from '../types/models';

interface CoopBackupViewProps {
  firebaseReady: boolean;
  user: User | null;
  activeNotebook: NotebookMeta;
  localNotebooks: LocalNotebookState[];
  cloudNotebooks: NotebookMeta[];
  items: Item[];
  recipes: Recipe[];
  objectives: CraftObjective[];
  skillBooks: SkillBook[];
  characters: SurvivorCharacter[];
  initialJoinCode?: string;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSelectLocalNotebook: (localId: string) => void;
  onCreateLocalNotebook: (name: string) => void;
  onRenameLocalNotebook: (localId: string, newName: string) => void;
  onDeleteLocalNotebook: (localId: string) => void;
  onSelectCloudNotebook: (cloudId: string) => void;
  onCreateCloudNotebook: (name: string) => Promise<void>;
  onJoinCloudNotebook: (code: string) => Promise<void>;
  onImportBackup: (backup: NotebookExport) => Promise<void>;
}

export function CoopBackupView({
  firebaseReady,
  user,
  activeNotebook,
  localNotebooks,
  cloudNotebooks,
  items,
  recipes,
  objectives,
  skillBooks,
  characters,
  initialJoinCode = '',
  onSignInGoogle,
  onSignOut,
  onSelectLocalNotebook,
  onCreateLocalNotebook,
  onRenameLocalNotebook,
  onDeleteLocalNotebook,
  onSelectCloudNotebook,
  onCreateCloudNotebook,
  onJoinCloudNotebook,
  onImportBackup,
}: CoopBackupViewProps) {
  const [newLocalName, setNewLocalName] = useState('');
  const [renamingLocalId, setRenamingLocalId] = useState<string | null>(null);
  const [renameLocalText, setRenameLocalText] = useState('');

  const [newCloudName, setNewCloudName] = useState('');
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
      objectives,
      skillBooks,
      characters,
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
    }, `Backup importado dentro de "${activeNotebook.name}".`);
  }

  async function copyInvite(code: string) {
    const shareUrl = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}`;
    await navigator.clipboard.writeText(shareUrl);
    setStatusMsg(`Enlace de invitación copiado (${code}). Pásaselo a tu amigo.`);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {errorMsg && <div className="error-banner">{errorMsg}</div>}
      {statusMsg && <div className="success-banner">{statusMsg}</div>}

      {/* CUADERNOS LOCALES */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <HardDrive size={18} style={{ color: 'var(--amber)' }} />
            Cuadernos Locales (en este navegador)
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          {localNotebooks.map((nb) => {
            const isActive = activeNotebook.mode === 'local' && activeNotebook.id === nb.meta.id;
            const isRenaming = renamingLocalId === nb.meta.id;

            return (
              <div
                key={nb.meta.id}
                className={`list-card ${isActive ? 'selected' : ''}`}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  if (!isRenaming) onSelectLocalNotebook(nb.meta.id);
                }}
              >
                <div className="list-card-top">
                  {isRenaming ? (
                    <div
                      className="inline-row"
                      style={{ flex: 1 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        className="input"
                        style={{ flex: 1 }}
                        value={renameLocalText}
                        onChange={(e) => setRenameLocalText(e.target.value)}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && renameLocalText.trim()) {
                            onRenameLocalNotebook(nb.meta.id, renameLocalText.trim());
                            setRenamingLocalId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingLocalId(null);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          if (renameLocalText.trim()) {
                            onRenameLocalNotebook(nb.meta.id, renameLocalText.trim());
                            setRenamingLocalId(null);
                          }
                        }}
                      >
                        Guardar
                      </button>
                    </div>
                  ) : (
                    <span className="list-card-title">{nb.meta.name}</span>
                  )}

                  <div className="inline-row">
                    <span className="badge">
                      {nb.items.length} objetos · {nb.recipes.length} recetas
                    </span>
                    {isActive && <span className="badge badge-amber">Activo</span>}
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Renombrar"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingLocalId(nb.meta.id);
                        setRenameLocalText(nb.meta.name);
                      }}
                    >
                      <Edit3 size={12} />
                    </button>
                    {localNotebooks.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        title="Eliminar cuaderno local"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteLocalNotebook(nb.meta.id);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="inline-row">
          <input
            className="input"
            style={{ flex: 1 }}
            value={newLocalName}
            onChange={(e) => setNewLocalName(e.target.value)}
            placeholder={`Nuevo cuaderno local (ej. Local ${localNotebooks.length + 1})...`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newLocalName.trim()) {
                onCreateLocalNotebook(newLocalName.trim());
                setNewLocalName('');
                setStatusMsg('Cuaderno local creado y activado.');
              }
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              const name = newLocalName.trim() || `Local ${localNotebooks.length + 1}`;
              onCreateLocalNotebook(name);
              setNewLocalName('');
              setStatusMsg(`Cuaderno "${name}" creado y activado.`);
            }}
          >
            <Plus size={15} /> Crear Local
          </button>
        </div>
      </div>

      {/* CUADERNOS COOPERATIVOS 24/7 */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            {firebaseReady ? (
              <Cloud size={18} style={{ color: 'var(--lime)' }} />
            ) : (
              <CloudOff size={18} style={{ color: 'var(--amber)' }} />
            )}
            Cuadernos Cooperativos 24/7 (en la nube)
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
            <p className="muted" style={{ margin: 0 }}>
              Firebase no está configurado en este entorno. Los cuadernos locales siguen funcionando sin conexión.
            </p>
          </div>
        ) : !user ? (
          <div className="section-box" style={{ marginBottom: 0 }}>
            <p style={{ marginTop: 0 }}>
              Inicia sesión con tu cuenta de Google para crear o abrir cualquiera de tus cuadernos Cooperativos 24/7.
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {cloudNotebooks.length === 0 ? (
              <div className="dim">Aún no tienes cuadernos cooperativos en la nube. Crea uno abajo o únete con un código.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {cloudNotebooks.map((nb) => {
                  const isActive = activeNotebook.mode === 'cloud' && activeNotebook.id === nb.id;
                  return (
                    <div
                      key={nb.id}
                      className={`list-card ${isActive ? 'selected' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onSelectCloudNotebook(nb.id)}
                    >
                      <div className="list-card-top">
                        <span className="list-card-title">
                          <Users size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                          {nb.name}
                        </span>
                        <div className="inline-row">
                          {isActive && <span className="badge badge-lime">Activo</span>}
                          <span className="badge">24/7 Coop</span>
                        </div>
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
                  );
                })}
              </div>
            )}

            <div className="summary-grid" style={{ marginBottom: 0 }}>
              <div className="section-box" style={{ marginBottom: 0 }}>
                <div className="section-label">Crear cuaderno Cooperativo</div>
                <div className="inline-row">
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    value={newCloudName}
                    onChange={(e) => setNewCloudName(e.target.value)}
                    placeholder={`Ej. Cooperativo ${cloudNotebooks.length + 1}`}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const name = newCloudName.trim() || `Cooperativo ${cloudNotebooks.length + 1}`;
                        await onCreateCloudNotebook(name);
                        setNewCloudName('');
                      }, 'Cuaderno Cooperativo creado y activado.')
                    }
                  >
                    <Plus size={15} /> Crear Coop
                  </button>
                </div>
              </div>

              <div className="section-box" style={{ marginBottom: 0 }}>
                <div className="section-label">Unirse a un Cooperativo existente</div>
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
                      }, 'Te has unido al cuaderno Cooperativo.')
                    }
                  >
                    <UserPlus size={15} /> Unirse
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* EXPORTAR / IMPORTAR JSON */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Copia de seguridad (JSON)</h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Exporta o importa recetas dentro del cuaderno que tengas abierto actualmente (<strong>{activeNotebook.name}</strong>).
        </p>
        <div className="inline-row">
          <button type="button" className="btn" onClick={handleExportJson}>
            <Download size={15} /> Exportar ({recipes.length} recetas)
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
