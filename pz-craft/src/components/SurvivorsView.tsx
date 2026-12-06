import { useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  Plus,
  Skull,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ALL_PZ_SKILL_NAMES,
  getSkillLevelFromList,
  PZ_SKILL_CATEGORIES,
  setSkillLevelInList,
  upsertCustomSkillInList,
  type PzSkillDef,
} from '../constants/pzSkills';
import { markSurvivorAsDead, normalizeName } from '../engine/craftGraph';
import { createId } from '../engine/craftGraph';
import type { NotebookMeta, SkillBook, SurvivorCharacter } from '../types/models';

interface SurvivorsViewProps {
  activeNotebook: NotebookMeta;
  currentOwnerUid: string;
  currentOwnerName: string;
  characters: SurvivorCharacter[];
  skillBooks: SkillBook[];
  onSaveCharacter: (character: SurvivorCharacter) => Promise<void>;
  onDeleteCharacter: (characterId: string) => Promise<void>;
}

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function SurvivorsView({
  activeNotebook,
  currentOwnerUid,
  currentOwnerName,
  characters,
  skillBooks: _skillBooks,
  onSaveCharacter,
  onDeleteCharacter,
}: SurvivorsViewProps) {
  const members = useMemo(() => {
    const map = new Map<string, string>();
    map.set(currentOwnerUid, currentOwnerName);

    if (activeNotebook.mode === 'cloud') {
      for (const uid of activeNotebook.memberUids ?? []) {
        const label =
          activeNotebook.memberNames?.[uid] ||
          (uid === currentOwnerUid ? currentOwnerName : 'Miembro Coop');
        map.set(uid, label);
      }
    }

    for (const ch of characters) {
      if (!map.has(ch.ownerUid)) {
        map.set(ch.ownerUid, ch.ownerName || 'Superviviente');
      }
    }

    return Array.from(map.entries()).map(([uid, name]) => ({
      uid,
      name,
      isSelf: uid === currentOwnerUid,
    }));
  }, [activeNotebook, currentOwnerUid, currentOwnerName, characters]);

  const [selectedMemberUid, setSelectedMemberUid] = useState(currentOwnerUid);

  const effectiveMemberUid = members.some((m) => m.uid === selectedMemberUid)
    ? selectedMemberUid
    : currentOwnerUid;
  const isOwnMember = effectiveMemberUid === currentOwnerUid;
  const selectedMember = members.find((m) => m.uid === effectiveMemberUid);

  const memberCharacters = useMemo(
    () => characters.filter((c) => c.ownerUid === effectiveMemberUid),
    [characters, effectiveMemberUid]
  );

  const currentAlive = memberCharacters.find((c) => c.status === 'alive') ?? null;
  const pastDead = useMemo(
    () =>
      memberCharacters
        .filter((c) => c.status === 'dead')
        .sort((a, b) => (b.diedAt ?? b.updatedAt) - (a.diedAt ?? a.updatedAt)),
    [memberCharacters]
  );

  // Create new character form (only shown when isOwnMember && !currentAlive)
  const [newName, setNewName] = useState('');
  const [newOccupation, setNewOccupation] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [creatingChar, setCreatingChar] = useState(false);

  // Custom extra skill (mods)
  const [customSkillName, setCustomSkillName] = useState('');
  const [customSkillLevel, setCustomSkillLevel] = useState('1');

  // Kill confirmation state
  const [killModalOpen, setKillModalOpen] = useState(false);
  const [survivalTimeInput, setSurvivalTimeInput] = useState('');
  const [causeInput, setCauseInput] = useState('');
  const [killError, setKillError] = useState('');

  // Custom skills present on current alive character that aren't in standard PZ catalog
  const customSkills = useMemo(() => {
    if (!currentAlive) return [];
    const standardNames = new Set(ALL_PZ_SKILL_NAMES.map((n) => normalizeName(n)));
    const standardEs = new Set(
      PZ_SKILL_CATEGORIES.flatMap((c) => c.skills.map((s) => normalizeName(s.esName)))
    );
    return currentAlive.skills.filter(
      (s) => !standardNames.has(normalizeName(s.name)) && !standardEs.has(normalizeName(s.name))
    );
  }, [currentAlive]);

  async function handleCreateCharacter(e: FormEvent) {
    e.preventDefault();
    if (!isOwnMember || currentAlive || creatingChar) return;
    const cleanName = newName.trim();
    if (!cleanName) return;

    const now = Date.now();
    setCreatingChar(true);
    try {
      await onSaveCharacter({
        id: createId('chr'),
        ownerUid: currentOwnerUid,
        ownerName: currentOwnerName,
        name: cleanName,
        occupation: newOccupation.trim(),
        status: 'alive',
        survivalTime: '',
        causeOfDeath: '',
        skills: [],
        notes: newNotes.trim(),
        createdAt: now,
        updatedAt: now,
      });
      setNewName('');
      setNewOccupation('');
      setNewNotes('');
    } finally {
      setCreatingChar(false);
    }
  }

  async function handleSetCatalogSkillLevel(def: PzSkillDef, nextLevel: number) {
    if (!isOwnMember || !currentAlive) return;
    await onSaveCharacter({
      ...currentAlive,
      skills: setSkillLevelInList(currentAlive.skills, def, nextLevel),
      updatedAt: Date.now(),
    });
  }

  async function handleAddCustomSkill(e: FormEvent) {
    e.preventDefault();
    if (!isOwnMember || !currentAlive || !customSkillName.trim()) return;
    await onSaveCharacter({
      ...currentAlive,
      skills: upsertCustomSkillInList(
        currentAlive.skills,
        customSkillName,
        Number(customSkillLevel) || 0
      ),
      updatedAt: Date.now(),
    });
    setCustomSkillName('');
    setCustomSkillLevel('1');
  }

  async function handleRemoveCustomSkill(skillId: string) {
    if (!isOwnMember || !currentAlive) return;
    await onSaveCharacter({
      ...currentAlive,
      skills: currentAlive.skills.filter((s) => s.id !== skillId),
      updatedAt: Date.now(),
    });
  }

  async function handleConfirmDeath(e: FormEvent) {
    e.preventDefault();
    if (!isOwnMember || !currentAlive) return;
    try {
      const deadChar = markSurvivorAsDead(currentAlive, survivalTimeInput, causeInput);
      setKillError('');
      await onSaveCharacter(deadChar);
      setKillModalOpen(false);
      setSurvivalTimeInput('');
      setCauseInput('');
    } catch (err) {
      setKillError(err instanceof Error ? err.message : 'Error al marcar como muerto.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Selector de miembro del Coop */}
      <div className="panel">
        <div className="panel-header" style={{ marginBottom: 10 }}>
          <h2 className="panel-title">
            <Users size={18} style={{ color: 'var(--amber)' }} />
            Miembros y Habilidades de Personaje
          </h2>
          {!isOwnMember && (
            <span className="badge badge-cyan">
              <Eye size={12} /> Solo lectura ({selectedMember?.name})
            </span>
          )}
        </div>

        <div className="badge-row">
          {members.map((m) => {
            const mChars = characters.filter((c) => c.ownerUid === m.uid);
            const mAlive = mChars.find((c) => c.status === 'alive');
            const mDeadCount = mChars.filter((c) => c.status === 'dead').length;
            const isSelected = m.uid === effectiveMemberUid;

            return (
              <button
                key={m.uid}
                type="button"
                className={`tab-btn ${isSelected ? 'active' : ''}`}
                onClick={() => {
                  setSelectedMemberUid(m.uid);
                  setKillModalOpen(false);
                  setKillError('');
                }}
              >
                {m.isSelf ? <UserCheck size={14} /> : <Eye size={14} />}
                <span>
                  {m.name} {m.isSelf ? '(Tú)' : ''}
                </span>
                <span className="badge">
                  {mAlive ? mAlive.name : 'Sin vivo'} · {mDeadCount} pasado(s)
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* PERSONAJE ACTUAL */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            Personaje actual de {selectedMember?.name ?? 'Superviviente'}
          </h3>
          {!isOwnMember && (
            <span className="badge">
              <Lock size={12} /> Solo {selectedMember?.name} puede editar su personaje
            </span>
          )}
        </div>

        {!currentAlive ? (
          isOwnMember ? (
            <div className="section-box" style={{ marginBottom: 0 }}>
              <div className="section-label" style={{ color: 'var(--lime)' }}>
                Crear nuevo personaje (no tienes ninguno vivo activo)
              </div>
              <form onSubmit={(e) => void handleCreateCharacter(e)} className="form-grid">
                <div className="form-field">
                  <label className="field-label">Nombre del personaje *</label>
                  <input
                    className="input"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ej. Superviviente #1 / Lee..."
                  />
                </div>
                <div className="form-field">
                  <label className="field-label">Profesión / Rasgos (opcional)</label>
                  <input
                    className="input"
                    value={newOccupation}
                    onChange={(e) => setNewOccupation(e.target.value)}
                    placeholder="Ej. Carpintero / Mecánico..."
                  />
                </div>
                <div className="form-field full">
                  <label className="field-label">Notas (opcional)</label>
                  <div className="inline-row">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder="Rol en el equipo, base inicial..."
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!newName.trim() || creatingChar}
                    >
                      <Plus size={15} /> Crear personaje
                    </button>
                  </div>
                </div>
              </form>
            </div>
          ) : (
            <div className="dim">
              {selectedMember?.name} no tiene un personaje vivo registrado actualmente.
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Cabecera del personaje vivo */}
            <div
              className="section-box"
              style={{ marginBottom: 0, borderColor: 'rgba(132, 204, 22, 0.45)' }}
            >
              <div className="panel-header" style={{ marginBottom: 6 }}>
                <div>
                  <div className="inline-row">
                    <span className="badge badge-lime">Vivo</span>
                    <strong style={{ fontSize: '1.1rem' }}>{currentAlive.name}</strong>
                    {currentAlive.occupation && (
                      <span className="badge">{currentAlive.occupation}</span>
                    )}
                  </div>
                  {currentAlive.notes && (
                    <div className="muted" style={{ marginTop: 4 }}>
                      {currentAlive.notes}
                    </div>
                  )}
                </div>

                {isOwnMember && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setKillModalOpen((v) => !v);
                      setKillError('');
                    }}
                  >
                    <Skull size={14} /> Marcar como Muerto
                  </button>
                )}
              </div>

              {isOwnMember && killModalOpen && (
                <form
                  onSubmit={(e) => void handleConfirmDeath(e)}
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 6,
                    background: 'rgba(36, 16, 20, 0.9)',
                    border: '1px solid var(--rose)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div className="field-label" style={{ color: '#fecdd3' }}>
                    Para crear otro personaje primero debes registrar su fallecimiento:
                  </div>
                  {killError && <div className="error-banner">{killError}</div>}
                  <div className="form-grid">
                    <div className="form-field">
                      <label className="field-label">Tiempo de supervivencia *</label>
                      <input
                        className="input"
                        value={survivalTimeInput}
                        onChange={(e) => setSurvivalTimeInput(e.target.value)}
                        placeholder="Ej. 18 días, 6 horas"
                        autoFocus
                      />
                    </div>
                    <div className="form-field">
                      <label className="field-label">Causa (opcional)</label>
                      <input
                        className="input"
                        value={causeInput}
                        onChange={(e) => setCauseInput(e.target.value)}
                        placeholder="Ej. Mordido en Rosewood..."
                      />
                    </div>
                  </div>
                  <div className="inline-row" style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setKillModalOpen(false)}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="btn btn-danger btn-sm">
                      <Skull size={13} /> Confirmar muerte y archivar
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Cuadro completo de habilidades estilo Project Zomboid (2 columnas equilibradas) */}
            <div className="pz-skills-grid">
              {[
                ['passive', 'agility', 'combat', 'survivalist'],
                ['crafting', 'firearm'],
              ].map((colIds, colIdx) => (
                <div key={colIdx} className="pz-skills-col">
                  {colIds
                    .map((cid) => PZ_SKILL_CATEGORIES.find((c) => c.id === cid))
                    .filter((c): c is NonNullable<typeof c> => Boolean(c))
                    .map((category) => (
                      <div key={category.id} className="pz-skill-category">
                        <div className="pz-skill-cat-header">{category.label}</div>
                        <div>
                          {category.skills.map((skillDef) => {
                            const level = getSkillLevelFromList(currentAlive.skills, skillDef);
                            return (
                              <div key={skillDef.key} className="pz-skill-row">
                                <div
                                  className="pz-skill-label"
                                  title={`${skillDef.name} (${skillDef.esName})`}
                                >
                                  <span>{skillDef.name}</span>
                                  <small>({skillDef.esName})</small>
                                </div>

                                <div className="pz-skill-controls">
                                  <div
                                    className="pz-pip-bar"
                                    aria-label={`${skillDef.name} nivel ${level}`}
                                  >
                                    {LEVELS.map((lvl) => (
                                      <button
                                        key={lvl}
                                        type="button"
                                        disabled={!isOwnMember}
                                        className={`pz-pip ${lvl <= level ? 'filled' : ''}`}
                                        title={`${skillDef.name}: Nivel ${lvl}`}
                                        onClick={() =>
                                          void handleSetCatalogSkillLevel(
                                            skillDef,
                                            level === lvl ? lvl - 1 : lvl
                                          )
                                        }
                                      />
                                    ))}
                                  </div>

                                  {isOwnMember && (
                                    <>
                                      <button
                                        type="button"
                                        className="pz-arrow-btn"
                                        disabled={level <= 0}
                                        aria-label={`Bajar ${skillDef.name}`}
                                        title={`Bajar ${skillDef.name}`}
                                        onClick={() =>
                                          void handleSetCatalogSkillLevel(skillDef, level - 1)
                                        }
                                      >
                                        <ChevronDown size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        className="pz-arrow-btn"
                                        disabled={level >= 10}
                                        aria-label={`Subir ${skillDef.name}`}
                                        title={`Subir ${skillDef.name}`}
                                        onClick={() =>
                                          void handleSetCatalogSkillLevel(skillDef, level + 1)
                                        }
                                      >
                                        <ChevronUp size={13} />
                                      </button>
                                    </>
                                  )}

                                  <span className="pz-level-num">{level}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              ))}
            </div>

            {/* Habilidades extra (mods) si existieran o si el dueño quiere añadir una */}
            {(customSkills.length > 0 || isOwnMember) && (
              <div className="section-box" style={{ marginBottom: 0 }}>
                <div className="section-label">Habilidades personalizadas / Mods (opcional)</div>
                {customSkills.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    {customSkills.map((sk) => (
                      <div key={sk.id} className="pz-skill-row" style={{ background: 'var(--bg-root)', borderRadius: 6 }}>
                        <div className="pz-skill-label">
                          <span>{sk.name}</span>
                        </div>
                        <div className="pz-skill-controls">
                          <div className="pz-pip-bar">
                            {LEVELS.map((lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                disabled={!isOwnMember}
                                className={`pz-pip ${lvl <= sk.level ? 'filled' : ''}`}
                                onClick={() =>
                                  void onSaveCharacter({
                                    ...currentAlive,
                                    skills: upsertCustomSkillInList(
                                      currentAlive.skills,
                                      sk.name,
                                      sk.level === lvl ? lvl - 1 : lvl
                                    ),
                                    updatedAt: Date.now(),
                                  })
                                }
                              />
                            ))}
                          </div>
                          {isOwnMember && (
                            <>
                              <button
                                type="button"
                                className="pz-arrow-btn"
                                disabled={sk.level <= 0}
                                onClick={() =>
                                  void onSaveCharacter({
                                    ...currentAlive,
                                    skills: upsertCustomSkillInList(
                                      currentAlive.skills,
                                      sk.name,
                                      sk.level - 1
                                    ),
                                    updatedAt: Date.now(),
                                  })
                                }
                              >
                                <ChevronDown size={13} />
                              </button>
                              <button
                                type="button"
                                className="pz-arrow-btn"
                                disabled={sk.level >= 10}
                                onClick={() =>
                                  void onSaveCharacter({
                                    ...currentAlive,
                                    skills: upsertCustomSkillInList(
                                      currentAlive.skills,
                                      sk.name,
                                      sk.level + 1
                                    ),
                                    updatedAt: Date.now(),
                                  })
                                }
                              >
                                <ChevronUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                style={{ padding: '2px 5px' }}
                                onClick={() => void handleRemoveCustomSkill(sk.id)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </>
                          )}
                          <span className="pz-level-num">{sk.level}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isOwnMember && (
                  <form onSubmit={(e) => void handleAddCustomSkill(e)} className="inline-row">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={customSkillName}
                      onChange={(e) => setCustomSkillName(e.target.value)}
                      placeholder="Añadir habilidad extra de mod (si usáis mods)..."
                    />
                    <input
                      className="input"
                      style={{ width: 64 }}
                      type="number"
                      min={0}
                      max={10}
                      value={customSkillLevel}
                      onChange={(e) => setCustomSkillLevel(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn btn-sm"
                      disabled={!customSkillName.trim()}
                    >
                      <Plus size={13} /> Añadir
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* PERSONAJES PASADOS */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            <Skull size={16} style={{ color: 'var(--rose)' }} />
            Personajes pasados de {selectedMember?.name ?? 'Superviviente'} ({pastDead.length})
          </h3>
        </div>

        {pastDead.length === 0 ? (
          <div className="dim">Todavía no hay personajes fallecidos registrados.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {pastDead.map((dead) => {
              const reachedSkills = dead.skills.filter((s) => s.level > 0);
              return (
                <div
                  key={dead.id}
                  className="section-box"
                  style={{ marginBottom: 0, borderColor: 'rgba(251, 113, 133, 0.35)' }}
                >
                  <div className="list-card-top" style={{ marginBottom: 6 }}>
                    <div className="inline-row">
                      <span className="badge badge-rose">Muerto</span>
                      <strong>{dead.name}</strong>
                      {dead.occupation && <span className="badge">{dead.occupation}</span>}
                      <span className="badge badge-amber">
                        Supervivencia: {dead.survivalTime}
                      </span>
                    </div>
                    {isOwnMember && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: '2px 6px' }}
                        title="Borrar del historial"
                        onClick={() => void onDeleteCharacter(dead.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>

                  {dead.causeOfDeath && (
                    <div className="dim" style={{ marginBottom: 6 }}>
                      Causa: {dead.causeOfDeath}
                    </div>
                  )}

                  {reachedSkills.length > 0 && (
                    <div className="badge-row">
                      {reachedSkills.map((s) => (
                        <span key={s.id} className="badge">
                          {s.name}: Nv. {s.level}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
