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
import type { Item, NotebookExport, NotebookMeta, Recipe } from '../types/models';
import { getFirebaseServices } from './firebaseClient';

const LOCAL_STORAGE_KEY = 'pz_craft_local_notebook_v1';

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
}

export function loadLocalNotebook(): LocalNotebookState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalNotebookState;
      if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.recipes)) {
        return {
          meta: parsed.meta ?? {
            id: 'local-default',
            name: 'Cuaderno Local (Sin spoilers)',
            mode: 'local',
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
          items: parsed.items,
          recipes: parsed.recipes,
        };
      }
    }
  } catch {
    // Fallback to clean empty state
  }

  const now = Date.now();
  return {
    meta: {
      id: 'local-default',
      name: 'Cuaderno Local (Sin spoilers)',
      mode: 'local',
      createdAt: now,
      updatedAt: now,
    },
    items: [],
    recipes: [],
  };
}

export function saveLocalNotebook(state: LocalNotebookState): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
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
  onItems: (items: Item[]) => void,
  onRecipes: (recipes: Recipe[]) => void,
  onError: (err: Error) => void
): () => void {
  const services = getFirebaseServices();
  if (!services) return () => {};

  const unsubItems = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'items'),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as Item);
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      onItems(items);
    },
    (err) => onError(err)
  );

  const unsubRecipes = onSnapshot(
    collection(services.db, 'notebooks', notebookId, 'recipes'),
    (snap) => {
      const recipes = snap.docs.map((d) => d.data() as Recipe);
      recipes.sort((a, b) => b.updatedAt - a.updatedAt);
      onRecipes(recipes);
    },
    (err) => onError(err)
  );

  return () => {
    unsubItems();
    unsubRecipes();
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

export async function importBackupToCloudNotebook(
  notebookId: string,
  backup: NotebookExport
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase no está configurado.');

  const ops: Array<{ ref: ReturnType<typeof doc>; data: Item | Recipe }> = [
    ...backup.items.map((it) => ({
      ref: doc(services.db, 'notebooks', notebookId, 'items', it.id),
      data: stripUndefined(it),
    })),
    ...backup.recipes.map((r) => ({
      ref: doc(services.db, 'notebooks', notebookId, 'recipes', r.id),
      data: stripUndefined(r),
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
