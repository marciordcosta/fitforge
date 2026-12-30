import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/** Gravações do metrônomo (você tocando por cima do clique) ficam só neste aparelho, em IndexedDB própria. */

export interface Gravacao {
  id: string;
  nome: string;
  bpm: number;
  duracaoS: number;
  tamanho: number;
  criadoEm: number;
  /** Gravação de ideia ligada a um projeto do Improviso (fica fora da lista do metrônomo). */
  projetoId?: string;
}

interface GravacoesDB extends DBSchema {
  meta: { key: string; value: Gravacao };
  blobs: { key: string; value: Blob };
}

let dbPromise: Promise<IDBPDatabase<GravacoesDB>> | null = null;

function db(): Promise<IDBPDatabase<GravacoesDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GravacoesDB>("fitforge-musica-gravacoes", 1, {
      upgrade(d) {
        d.createObjectStore("meta", { keyPath: "id" });
        d.createObjectStore("blobs");
      },
    });
  }
  return dbPromise;
}

export async function listarGravacoes(): Promise<Gravacao[]> {
  const todas = await (await db()).getAll("meta");
  return todas.filter((g) => !g.projetoId).sort((a, b) => b.criadoEm - a.criadoEm);
}

export async function listarGravacoesDoProjeto(projetoId: string): Promise<Gravacao[]> {
  const todas = await (await db()).getAll("meta");
  return todas.filter((g) => g.projetoId === projetoId).sort((a, b) => b.criadoEm - a.criadoEm);
}

export async function excluirGravacoesDoProjeto(projetoId: string): Promise<void> {
  for (const g of await listarGravacoesDoProjeto(projetoId)) await excluirGravacao(g.id);
}

export async function salvarGravacao(blob: Blob, dados: Pick<Gravacao, "nome" | "bpm" | "duracaoS" | "projetoId">): Promise<Gravacao> {
  const meta: Gravacao = { id: crypto.randomUUID(), ...dados, tamanho: blob.size, criadoEm: Date.now() };
  const d = await db();
  const tx = d.transaction(["meta", "blobs"], "readwrite");
  await Promise.all([tx.objectStore("meta").put(meta), tx.objectStore("blobs").put(blob, meta.id), tx.done]);
  return meta;
}

export async function lerGravacao(id: string): Promise<Blob | undefined> {
  return (await db()).get("blobs", id);
}

export async function renomearGravacao(id: string, nome: string): Promise<void> {
  const d = await db();
  const m = await d.get("meta", id);
  if (m) await d.put("meta", { ...m, nome: nome.trim() || m.nome });
}

export async function excluirGravacao(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(["meta", "blobs"], "readwrite");
  await Promise.all([tx.objectStore("meta").delete(id), tx.objectStore("blobs").delete(id), tx.done]);
}
