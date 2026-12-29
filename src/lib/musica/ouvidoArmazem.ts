import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/** Áudios do treino de ouvido ficam só neste aparelho (IndexedDB própria, separada do cache
 * do app): são arquivos grandes e não vão para o Supabase. */

export interface AudioOuvido {
  id: string;
  nome: string;
  tamanho: number;
  criadoEm: number;
}

interface OuvidoDB extends DBSchema {
  meta: { key: string; value: AudioOuvido };
  blobs: { key: string; value: Blob };
}

let dbPromise: Promise<IDBPDatabase<OuvidoDB>> | null = null;

function db(): Promise<IDBPDatabase<OuvidoDB>> {
  if (!dbPromise) {
    dbPromise = openDB<OuvidoDB>("fitforge-musica-audio", 1, {
      upgrade(d) {
        d.createObjectStore("meta", { keyPath: "id" });
        d.createObjectStore("blobs");
      },
    });
  }
  return dbPromise;
}

export async function listarAudiosOuvido(): Promise<AudioOuvido[]> {
  const todos = await (await db()).getAll("meta");
  return todos.sort((a, b) => a.criadoEm - b.criadoEm);
}

export async function salvarAudioOuvido(arquivo: File): Promise<AudioOuvido> {
  const meta: AudioOuvido = {
    id: crypto.randomUUID(),
    nome: arquivo.name.replace(/\.[^.]+$/, "") || "Áudio",
    tamanho: arquivo.size,
    criadoEm: Date.now(),
  };
  const d = await db();
  const tx = d.transaction(["meta", "blobs"], "readwrite");
  await Promise.all([tx.objectStore("meta").put(meta), tx.objectStore("blobs").put(arquivo, meta.id), tx.done]);
  return meta;
}

export async function lerAudioOuvido(id: string): Promise<Blob | undefined> {
  return (await db()).get("blobs", id);
}

export async function excluirAudioOuvido(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(["meta", "blobs"], "readwrite");
  await Promise.all([tx.objectStore("meta").delete(id), tx.objectStore("blobs").delete(id), tx.done]);
}
