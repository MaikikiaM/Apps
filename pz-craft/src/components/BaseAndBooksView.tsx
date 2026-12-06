import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Package, Plus, Search, Trash2 } from 'lucide-react';
import { createId, normalizeName } from '../engine/craftGraph';
import type { Item, SkillBook } from '../types/models';

interface BaseAndBooksViewProps {
  items: Item[];
  skillBooks: SkillBook[];
  onUpdateItemStock: (item: Item, nextStock: number) => Promise<void>;
  onQuickCreateItemWithStock: (name: string, stock: number) => Promise<void>;
  onSaveSkillBook: (book: SkillBook) => Promise<void>;
  onDeleteSkillBook: (bookId: string) => Promise<void>;
}

const STANDARD_VOLUMES = [1, 2, 3, 4, 5] as const;

export function BaseAndBooksView({
  items,
  skillBooks,
  onUpdateItemStock,
  onQuickCreateItemWithStock,
  onSaveSkillBook,
  onDeleteSkillBook,
}: BaseAndBooksViewProps) {
  // Stock state
  const [stockQuery, setStockQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'empty'>('all');
  const [newItemName, setNewItemName] = useState('');
  const [newItemStock, setNewItemStock] = useState('1');

  // Skill books state
  const [bookQuery, setBookQuery] = useState('');
  const [newBookSkill, setNewBookSkill] = useState('');
  const [newBookNotes, setNewBookNotes] = useState('');
  const [customVolByBook, setCustomVolByBook] = useState<Record<string, string>>({});
  const [savingBook, setSavingBook] = useState(false);

  const filteredItems = useMemo(() => {
    const q = normalizeName(stockQuery);
    return items.filter((it) => {
      const stock = it.stockCount ?? 0;
      if (stockFilter === 'in_stock' && stock <= 0) return false;
      if (stockFilter === 'empty' && stock > 0) return false;
      if (!q) return true;
      return normalizeName(`${it.name} ${it.category}`).includes(q);
    });
  }, [items, stockQuery, stockFilter]);

  const filteredBooks = useMemo(() => {
    const q = normalizeName(bookQuery);
    return skillBooks.filter((b) => !q || b.normalizedSkillName.includes(q));
  }, [skillBooks, bookQuery]);

  const totalVolumesOwned = useMemo(
    () => skillBooks.reduce((acc, b) => acc + b.ownedVolumes.length, 0),
    [skillBooks]
  );

  async function handleAddBook(e: FormEvent) {
    e.preventDefault();
    const trimmed = newBookSkill.trim();
    if (!trimmed || savingBook) return;
    const norm = normalizeName(trimmed);
    if (skillBooks.some((b) => b.normalizedSkillName === norm)) {
      setNewBookSkill('');
      return;
    }

    setSavingBook(true);
    try {
      await onSaveSkillBook({
        id: createId('book'),
        skillName: trimmed,
        normalizedSkillName: norm,
        ownedVolumes: [],
        extraNotes: newBookNotes.trim(),
        updatedAt: Date.now(),
      });
      setNewBookSkill('');
      setNewBookNotes('');
    } finally {
      setSavingBook(false);
    }
  }

  async function toggleVolume(book: SkillBook, vol: number) {
    const exists = book.ownedVolumes.includes(vol);
    const nextVolumes = exists
      ? book.ownedVolumes.filter((v) => v !== vol)
      : [...book.ownedVolumes, vol].sort((a, b) => a - b);

    await onSaveSkillBook({
      ...book,
      ownedVolumes: nextVolumes,
      updatedAt: Date.now(),
    });
  }

  async function handleCreateQuickStockItem(e: FormEvent) {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed) return;
    await onQuickCreateItemWithStock(trimmed, Math.max(0, Math.floor(Number(newItemStock) || 0)));
    setNewItemName('');
    setNewItemStock('1');
  }

  return (
    <div className="summary-grid" style={{ alignItems: 'start' }}>
      {/* STOCK EN BASE */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Package size={18} style={{ color: 'var(--lime)' }} />
            Stock en Base
          </h2>
          <span className="badge badge-lime">
            {items.filter((i) => (i.stockCount ?? 0) > 0).length} con stock
          </span>
        </div>

        <p className="dim" style={{ marginTop: 0 }}>
          Todo lo que apuntes aquí se refleja al momento en las ramas del <strong>Mapa</strong>{' '}
          (verde si cubre lo necesario).
        </p>

        <form onSubmit={(e) => void handleCreateQuickStockItem(e)} className="inline-row" style={{ marginBottom: 10 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder="Añadir objeto rápido al stock..."
          />
          <input
            className="input"
            style={{ width: 68 }}
            type="number"
            min={0}
            value={newItemStock}
            onChange={(e) => setNewItemStock(e.target.value)}
          />
          <button type="submit" className="btn btn-lime btn-sm" disabled={!newItemName.trim()}>
            <Plus size={14} /> Añadir
          </button>
        </form>

        <div className="search-box">
          <Search size={15} />
          <input
            className="input"
            value={stockQuery}
            onChange={(e) => setStockQuery(e.target.value)}
            placeholder="Filtrar objetos en base..."
          />
        </div>

        <div className="badge-row" style={{ marginBottom: 10 }}>
          {(
            [
              ['all', 'Todos'],
              ['in_stock', 'Con stock (>0)'],
              ['empty', 'En 0'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`chip-btn ${stockFilter === k ? 'active' : ''}`}
              onClick={() => setStockFilter(k)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="list-stack" style={{ maxHeight: 460 }}>
          {filteredItems.length === 0 ? (
            <div className="dim" style={{ padding: 12, textAlign: 'center' }}>
              No hay objetos que coincidan.
            </div>
          ) : (
            filteredItems.map((it) => {
              const count = it.stockCount ?? 0;
              return (
                <div
                  key={it.id}
                  className="inline-row"
                  style={{
                    justifyContent: 'space-between',
                    padding: '7px 10px',
                    borderRadius: 6,
                    background: 'var(--bg-elevated)',
                    border: `1px solid ${count > 0 ? 'rgba(132, 204, 22, 0.35)' : 'var(--border)'}`,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{it.name}</div>
                    <div className="dim">{it.category}</div>
                  </div>
                  <div className="stepper">
                    <button
                      type="button"
                      onClick={() => void onUpdateItemStock(it, Math.max(0, count - 1))}
                    >
                      -
                    </button>
                    <span>{count}</span>
                    <button type="button" onClick={() => void onUpdateItemStock(it, count + 1)}>
                      +
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* LIBROS DE HABILIDADES EN BASE */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <BookOpen size={18} style={{ color: 'var(--cyan)' }} />
            Libros de Habilidades en Base
          </h2>
          <span className="badge badge-cyan">{totalVolumesOwned} tomos</span>
        </div>

        <p className="dim" style={{ marginTop: 0 }}>
          Registra las habilidades que vayáis encontrando (sin spoilers) y pulsa los números{' '}
          <strong>1–5</strong> para ver al instante qué volúmenes tenéis en la base.
        </p>

        <form onSubmit={(e) => void handleAddBook(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          <div className="inline-row">
            <input
              className="input"
              style={{ flex: 1 }}
              value={newBookSkill}
              onChange={(e) => setNewBookSkill(e.target.value)}
              placeholder="Habilidad del libro (ej. Carpentry, Mechanics...)"
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!newBookSkill.trim() || savingBook}
            >
              <Plus size={14} /> Añadir libro
            </button>
          </div>
          <input
            className="input"
            style={{ fontSize: '0.8rem', padding: '6px 9px' }}
            value={newBookNotes}
            onChange={(e) => setNewBookNotes(e.target.value)}
            placeholder="Nota opcional (ej. Falta tomo 3 / en estantería del garaje)..."
          />
        </form>

        {skillBooks.length > 0 && (
          <div className="search-box">
            <Search size={15} />
            <input
              className="input"
              value={bookQuery}
              onChange={(e) => setBookQuery(e.target.value)}
              placeholder="Buscar libro por habilidad..."
            />
          </div>
        )}

        {filteredBooks.length === 0 ? (
          <div className="empty-state" style={{ padding: 24 }}>
            <div className="muted">
              {skillBooks.length === 0
                ? 'Aún no habéis registrado ningún libro de habilidades.'
                : 'Ningún libro coincide con esa búsqueda.'}
            </div>
          </div>
        ) : (
          <div className="list-stack" style={{ maxHeight: 460 }}>
            {filteredBooks.map((book) => {
              const extraNums = book.ownedVolumes.filter(
                (v) => !(STANDARD_VOLUMES as readonly number[]).includes(v)
              );
              return (
                <div
                  key={book.id}
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div className="list-card-top">
                    <strong>{book.skillName}</strong>
                    <div className="inline-row">
                      <span className="badge badge-cyan">
                        {book.ownedVolumes.length} vol.
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: '2px 6px' }}
                        onClick={() => void onDeleteSkillBook(book.id)}
                        title="Eliminar libro"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Volúmenes 1..5 clicables + extras */}
                  <div className="badge-row">
                    {STANDARD_VOLUMES.map((vol) => {
                      const owned = book.ownedVolumes.includes(vol);
                      return (
                        <button
                          key={vol}
                          type="button"
                          className={`chip-btn ${owned ? 'active' : ''}`}
                          style={
                            owned
                              ? {
                                  borderColor: 'var(--lime)',
                                  background: 'var(--lime-soft)',
                                  color: '#d9f99d',
                                  fontWeight: 700,
                                }
                              : undefined
                          }
                          onClick={() => void toggleVolume(book, vol)}
                        >
                          Vol. {vol} {owned ? '✓' : ''}
                        </button>
                      );
                    })}
                    {extraNums.map((vol) => (
                      <button
                        key={vol}
                        type="button"
                        className="chip-btn active"
                        style={{
                          borderColor: 'var(--lime)',
                          background: 'var(--lime-soft)',
                          color: '#d9f99d',
                        }}
                        onClick={() => void toggleVolume(book, vol)}
                      >
                        Vol. {vol} ×
                      </button>
                    ))}
                  </div>

                  {/* Añadir volumen custom si hiciera falta + nota */}
                  <div className="inline-row" style={{ gap: 6 }}>
                    <input
                      className="input"
                      style={{ width: 88, padding: '3px 7px', fontSize: '0.76rem' }}
                      type="number"
                      min={1}
                      value={customVolByBook[book.id] ?? ''}
                      onChange={(e) =>
                        setCustomVolByBook((p) => ({ ...p, [book.id]: e.target.value }))
                      }
                      placeholder="+ Núm."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const v = Math.floor(Number(customVolByBook[book.id]) || 0);
                          if (v > 0 && !book.ownedVolumes.includes(v)) {
                            void toggleVolume(book, v);
                          }
                          setCustomVolByBook((p) => ({ ...p, [book.id]: '' }));
                        }
                      }}
                    />
                    {book.extraNotes && <span className="dim">{book.extraNotes}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
