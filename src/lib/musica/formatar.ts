/** "30s", "5 min", "1 min 30s". */
export function formatarDuracao(seg: number): string {
  if (seg < 60) return `${seg}s`;
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return s === 0 ? `${m} min` : `${m} min ${s}s`;
}

/** Contagem "1:23". */
export function formatarRelogio(seg: number): string {
  const t = Math.max(0, Math.round(seg));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** "28/12". */
export function formatarDiaMes(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export const NOME_FIGURA: Record<number, string> = { 2: "mínima", 4: "semínima", 8: "colcheia", 16: "semicolcheia" };
