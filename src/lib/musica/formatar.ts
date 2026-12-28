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

/** Roleta do descanso entre séries (30 s a 10 min). */
export const OPCOES_DESCANSO: { valor: number | null; label: string }[] = [
  { valor: null, label: "Desativado" },
  ...[30, 45, 60, 90, 120, 180, 240, 300, 420, 600].map((s) => ({ valor: s, label: formatarDuracao(s) })),
];
