import { useMemo, useState, type FormEvent } from 'react';
import { Eye, Lock, Plus, Skull, Trash2, UserCheck, Users } from 'lucide-react';
import { createId, markSurvivorAsDead, normalizeName } from '../engine/craftGraph';
import type { CharacterSkill, NotebookMeta, SkillBook, SurvivorCharacter } from '../types/models';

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
  skillBooks,
  onSaveCharacter,
  onDeleteCharacter,
}: SurvivorsViewProps) {
  // Lista única de miembros (incluyendo miembros del cuaderno + autores de personajes históricos)
  const members = useMemo(() => {
    const map = new Map<string, string>();
    map.set(currentOwnerUid, currentOwnerName);

    if (activeNotebook.mode === 'cloud') {
      for (const uid of activeNotebook.memberUids ?? []) {
        const label = activeNotebook.memberNames?.[uid] || (uid === currentOwnerUid ? currentOwnerName : 'Miembro Coop');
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

  // Add skill to current alive character
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillLevel, setNewSkillLevel] = useState('1');

  // Kill confirmation state
  const [killModalOpen, setKillModalOpen] = useState(false);
  const [survivalTimeInput, setSurvivalTimeInput] = useState('');
  const [causeInput, setCauseInput] = useState('');
  const [killError, setKillError] = useState('');

  // Skill name suggestions from existing skillBooks & existing characters (no spoilers!)
  const knownSkillNames = useMemo(() => {
    const set = new Set<string>();
    for (const b of skillBooks) set.add(b.skillName);
    for (const ch of characters) {
      for (const s of ch.skills) {
        if (s.name) set.add(s.name);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [skillBooks, characters]);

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

  async function handleAddSkill(e: FormEvent, presetName?: string) {
    e.preventDefault();
    if (!isOwnMember || !currentAlive) return;
    const clean = (presetName ?? newSkillName).trim();
    if (!clean) return;

    const norm = normalizeName(clean);
    const exists = currentAlive.skills.some((s) => normalizeName(s.name) === norm);
    if (exists) {
      setNewSkillName('');
      return;
    }

    const lvl = Math.max(0, Math.min(10, Math.floor(Number(newSkillLevel) || 0)));
    const nextSkill: CharacterSkill = {
      id: createId('skl'),
      name: clean,
      level: presetName ? 1 : lvl,
    };

    await onSaveCharacter({
      ...currentAlive,
      skills: [...currentAlive.skills, nextSkill],
      updatedAt: Date.now(),
    });
    if (!presetName) {
      setNewSkillName('');
      setNewSkillLevel('1');
    }
  }

  async function handleSetSkillLevel(skillId: string, level: number) {
    if (!isOwnMember || !currentAlive) return;
    await onSaveCharacter({
      ...currentAlive,
      skills: currentAlive.skills.map((s) =>
        s.id === skillId ? { ...s, level: Math.max(0, Math.min(10, level)) } : s
      ),
      updatedAt: Date.now(),
    });
  }

  async function handleRemoveSkill(skillId: string) {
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

              {/* Confirmación obligatoria con tiempo de supervivencia */}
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

            {/* Habilidades del personaje actual */}
            <div className="section-box" style={{ marginBottom: 0 }}>
              <div className="section-label" style={{ color: 'var(--amber)' }}>
                Habilidades ({currentAlive.skills.length})
              </div>

              {currentAlive.skills.length === 0 ? (
                <div className="dim" style={{ marginBottom: isOwnMember ? 10 : 0 }}>
                  Sin habilidades registradas todavía.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: isOwnMember ? 12 : 0 }}>
                  {currentAlive.skills.map((sk) => (
                    <div
                      key={sk.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: 'var(--bg-root)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div className="inline-row">
                        <strong style={{ minWidth: 130 }}>{sk.name}</strong>
                        <span className="qty-pill">Nv. {sk.level}/10</span>
                      </div>

                      <div className="inline-row" style={{ gap: 4 }}>
                        {LEVELS.map((lvl) => {
                          const filled = lvl <= sk.level;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              disabled={!isOwnMember}
                              title={`Nivel ${lvl}`}
                              onClick={() =>
                                void handleSetSkillLevel(
                                  sk.id,
                                  sk.level === lvl ? lvl - 1 : lvl
                                )
                              }
                              style={{
                                width: 18,
                                height: 18,
                                borderRadius: 3,
                                border: `1px solid ${
                                  filled ? 'var(--amber)' : 'var(--border-strong)'
                                }`,
                                background: filled ? '#d97706' : 'var(--bg-elevated)',
                                cursor: isOwnMember ? 'pointer' : 'default',
                                padding: 0,
                              }}
                            />
                          );
                        })}
                        {isOwnMember && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ padding: '2px 6px', marginLeft: 4 }}
                            onClick={() => void handleRemoveSkill(sk.id)}
                            title="Quitar habilidad"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {isOwnMember && (
                <form
                  onSubmit={(e) => void handleAddSkill(e)}
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  <div className="inline-row">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={newSkillName}
                      onChange={(e) => setNewSkillName(e.target.value)}
                      placeholder="Añadir habilidad (ej. Carpentry, Mechanics, Aiming...)"
                    />
                    <input
                      className="input"
                      style={{ width: 68 }}
                      type="number"
                      min={0}
                      max={10}
                      value={newSkillLevel}
                      onChange={(e) => setNewSkillLevel(e.target.value)}
                      title="Nivel inicial (0-10)"
                    />
                    <button
                      type="submit"
                      className="btn btn-lime btn-sm"
                      disabled={!newSkillName.trim()}
                    >
                      <Plus size={14} /> Añadir
                    </button>
                  </div>

                  {knownSkillNames.length > 0 && (
                    <div className="badge-row">
                      {knownSkillNames
                        .filter(
                          (n) =>
                            !currentAlive.skills.some(
                              (s) => normalizeName(s.name) === normalizeName(n)
                            )
                        )
                        .slice(0, 8)
                        .map((n) => (
                          <button
                            key={n}
                            type="button"
                            className="chip-btn"
                            onClick={(e) => void handleAddSkill(e, n)}
                          >
                            + {n}
                          </button>
                        ))}
                    </div>
                  )}
                </form>
              )}
            </div>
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
            {pastDead.map((dead) => (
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

                {dead.skills.length > 0 && (
                  <div className="badge-row">
                    {dead.skills.map((s) => (
                      <span key={s.id} className="badge">
                        {s.name}: Nv. {s.level}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
