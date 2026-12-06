import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  arrayUnion,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { createId } from '../engine/craftGraph';
import type {
  CraftObjective,
  Item,
  NotebookExport,
  NotebookMeta,
  Recipe,
  SkillBook,
  SurvivorCharacter,
} from '../types/models';
import { getFirebaseServices } from './firebaseClient';

const LEGACY_LOCAL_KEY = 'pz_craft_local_notebook_v1';
const LOCAL_LIBRARY_KEY = 'pz_craft_local_library_v2';

/** Elimina propiedades undefined de forma recursiva para evitar rechazos de Firestore. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface LocalNotebookState {
  meta: NotebookMeta;
  items: Item[];
  recipes: Recipe[];
  objectives: CraftObjective[];
  skillBooks: SkillBook[];
  characters: SurvivorCharacter[];
}

export function createLocalNotebookState(name: string, id?: string): LocalNotebookState {
  const now = Date.now();
  return {
    meta: {
      id: id ?? createId('local'),
      name: name.trim() || 'Cuaderno Local',
      mode: 'local',
      createdAt: now,
      updatedAt: now,
    },
    items: [],
    recipes: [],
    objectives: [],
    skillBooks: [],
    characters: [],
  };
}

export function loadLocalNotebooks(): LocalNotebookState[] {
  try {
    const rawV2 = localStorage.getItem(LOCAL_LIBRARY_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as LocalNotebookState[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((nb, idx) => ({
          meta: {
            id: nb.meta?.id || createId('local'),
            name: nb.meta?.name || `Local ${idx + 1}`,
            mode: 'local',
            createdAt: nb.meta?.createdAt ?? Date.now(),
            updatedAt: nb.meta?.updatedAt ?? Date.now(),
          },
          items: Array.isArray(nb.items) ? nb.items : [],
          recipes: Array.isArray(nb.recipes) ? nb.recipes : [],
          objectives: Array.isArray(nb.objectives) ? nb.objectives : [],
          skillBooks: Array.isArray(nb.skillBooks) ? nb.skillBooks : [],
          characters: Array.isArray(nb.characters) ? nb.characters : [],
        }));
      }
    }

    const rawV1 = localStorage.getItem(LEGACY_LOCAL_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as LocalNotebookState;
      if (parsedV1 && Array.isArray(parsedV1.items) && Array.isArray(parsedV1.recipes)) {
        return [
          {
            meta: {
              id: parsedV1.meta?.id || 'local-1',
              name: parsedV1.meta?.name || 'Local 1',
              mode: 'local',
              createdAt: parsedV1.meta?.createdAt ?? Date.now(),
              updatedAt: parsedV1.meta?.updatedAt ?? Date.now(),
            },
            items: parsedV1.items,
            recipes: parsedV1.recipes,
            objectives: [],
            skillBooks: [],
            characters: [],
          },
        ];
      }
    }
  } catch {
    // Fallback to clean default notebook
  }

  return [createLocalNotebookState('Local 1', 'local-1')];
}

export function saveLocalNotebooks(notebooks: LocalNotebookState[]): void {
  localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(notebooks));
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'PZ-';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function subscribeUserCloudNotebooks(
  uid: string,
  onChange: (notebooks: NotebookMeta[]) => void,
  onError: (err: Error) => void
): () => void {
  const services = getFirebaseServices();
  if (!services) return () => {};

  const q = query(
    collection(services.db, 'notebooks'),
    where('memberUids', 'array-contains', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: NotebookMeta[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || 'Cuaderno Coop'),
          mode: 'cloud',
          ownerUid: String(data.ownerUid || ''),
          memberUids: Array.isArray(data.memberUids) ? data.memberUids : [],
          memberNames:
            data.memberNames && typeof data.memberNames === 'object' ? data.memberNames : {},
          inviteCode: typeof data.inviteCode === 'string' ? data.inviteCode : undefined,
          createdAt: Number(data.createdAt || Date.now()),
          updatedAt: Number(data.updatedAt || Date.now()),
        };
      });
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      onChange(list);
    },
    (err) => onError(err)
  );
}

export function subscribeCloudNotebookContent(
  notebookId: string,
  callbacks: {
    onItems: (items: Item[]) => void;
    onRecipes: (recipes: Recipe[]) => void;
    onObjectives: (objectives: CraftObjective[]) => void;
    onSkillBooks: (books: SkillBook[]) => void;
    onCharacters: (characters: SurvivorCharacter[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const services = getFirebaseServices();
  if (!services) return () => {};

  const unsubItems = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'items'),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as Item);
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      callbacks.onItems(items);
    },
    (err) => callbacks.onError(err)
  );

  const unsubRecipes = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'recipes'),
    (snap) => {
      const recipes = snap.docs.map((d) => d.data() as Recipe);
      recipes.sort((a, b) => b.updatedAt - a.updatedAt);
      callbacks.onRecipes(recipes);
    },
    (err) => callbacks.onError(err)
  );

  const unsubObjectives = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'objectives'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as CraftObjective);
      list.sort((a, b) => Number(a.completed) - Number(b.completed) || b.updatedAt - a.updatedAt);
      callbacks.onObjectives(list);
    },
    (err) => callbacks.onError(err)
  );

  const unsubBooks = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'skillBooks'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as SkillBook);
      list.sort((a, b) => a.skillName.localeCompare(b.skillName, 'es'));
      callbacks.onSkillBooks(list);
    },
    (err) => callbacks.onError(err)
  );

  const unsubChars = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'characters'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as SurvivorCharacter);
      list.sort((a, b) => b.createdAt - a.createdAt);
      callbacks.onCharacters(list);
    },
    (err) => callbacks.onError(err)
  );

  return () => {
    unsubItems();
    unsubRecipes();
    unsubObjectives();
    unsubBooks();
    unsubChars();
  };
}

export async function createCloudNotebook(user: User, name: string): Promise<string> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');

  const now = Date.now();
  const notebookId = createId('nb');
  const inviteCode = generateInviteCode();
  const displayName = user.displayName || user.email || 'Superviviente';

  const batch = writeBatch(services.db);
  batch.set(doc(services.db, 'notebooks', notebookId), {
    id: notebookId,
    name: name.trim() || 'Servidor Coop',
    mode: 'cloud',
    ownerUid: user.uid,
    memberUids: [user.uid],
    memberNames: { [user.uid]: displayName },
    inviteCode,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(services.db, 'invites', inviteCode), {
    notebookId,
    notebookName: name.trim() || 'Servidor Coop',
    ownerUid: user.uid,
    createdAt: now,
  });

  await batch.commit();
  return notebookId;
}

export async function joinCloudNotebookByCode(user: User, rawCode: string): Promise<string> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');

  const code = rawCode.trim().toUpperCase();
  if (!code) throw new Error('Introduce un código de invitación.');

  const inviteSnap = await getDoc(doc(services.db, 'invites', code));
  if (!inviteSnap.exists()) {
    throw new Error('Código de invitación inválido o revocado.');
  }

  const inviteData = inviteSnap.data();
  const notebookId = String(inviteData.notebookId || '');
  if (!notebookId) {
    throw new Error('Invitación malformada.');
  }

  const displayName = user.displayName || user.email || 'Amigo Coop';
  await updateDoc(doc(services.db, 'notebooks', notebookId), {
    memberUids: arrayUnion(user.uid),
    [`memberNames.${user.uid}`]: displayName,
    updatedAt: Date.now(),
  });

  return notebookId;
}

export async function saveCloudItem(notebookId: string, item: Item): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await setDoc(doc(services.db, 'notebooks', notebookId, 'items', item.id), stripUndefined(item));
}

export async function deleteCloudItem(notebookId: string, itemId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await deleteDoc(doc(services.db, 'notebooks', notebookId, 'items', itemId));
}

export async function saveCloudRecipe(notebookId: string, recipe: Recipe): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await setDoc(
    doc(services.db, 'notebooks', notebookId, 'recipes', recipe.id),
    stripUndefined(recipe)
  );
}

export async function deleteCloudRecipe(notebookId: string, recipeId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await deleteDoc(doc(services.db, 'notebooks', notebookId, 'recipes', recipeId));
}

export async function saveCloudObjective(
  notebookId: string,
  objective: CraftObjective
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await setDoc(
    doc(services.db, 'notebooks', notebookId, 'objectives', objective.id),
    stripUndefined(objective)
  );
}

export async function deleteCloudObjective(notebookId: string, objectiveId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await deleteDoc(doc(services.db, 'notebooks', notebookId, 'objectives', objectiveId));
}

export async function saveCloudSkillBook(notebookId: string, book: SkillBook): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await setDoc(
    doc(services.db, 'notebooks', notebookId, 'skillBooks', book.id),
    stripUndefined(book)
  );
}

export async function deleteCloudSkillBook(notebookId: string, bookId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await deleteDoc(doc(services.db, 'notebooks', notebookId, 'skillBooks', bookId));
}

export async function saveCloudCharacter(
  notebookId: string,
  character: SurvivorCharacter
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await setDoc(
    doc(services.db, 'notebooks', notebookId, 'characters', character.id),
    stripUndefined(character)
  );
}

export async function deleteCloudCharacter(notebookId: string, characterId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');
  await deleteDoc(doc(services.db, 'notebooks', notebookId, 'characters', characterId));
}

export async function importBackupToCloudNotebook(
  notebookId: string,
  backup: NotebookExport
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');

  const ops: Array<{ ref: ReturnType<typeof doc>; data: unknown }> = [
    ...backup.items.map((it) => ({
      ref: doc(services.db, 'notebooks', notebookId, 'items', it.id),
      data: stripUndefined(it),
    })),
    ...backup.recipes.map((r) => ({
      ref: doc(services.db, 'notebooks', notebookId, 'recipes', r.id),
      data: stripUndefined(r),
    })),
    ...(backup.objectives ?? []).map((o) => ({
      ref: doc(services.db, 'notebooks', notebookId, 'objectives', o.id),
      data: stripUndefined(o),
    })),
    ...(backup.skillBooks ?? []).map((b) => ({
      ref: doc(services.db, 'notebooks', notebookId, 'skillBooks', b.id),
      data: stripUndefined(b),
    })),
  ];

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(services.db);
    for (const op of ops.slice(i, i + CHUNK_SIZE)) {
      batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}
