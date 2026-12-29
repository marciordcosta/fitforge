/** Teoria básica do Improviso: acordes em graus (independentes do tom), cifras e notas. */

export type Qualidade = "maj" | "m" | "7" | "maj7" | "m7" | "m7b5" | "dim" | "sus4";

/** Um acorde da base: `g` = semitons acima da tônica (0 = I, 7 = V…). */
export interface Acorde {
  g: number;
  q: Qualidade;
}

export interface Compasso {
  acordes: Acorde[];
}

export const NOMES_TOM = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

export const GRAUS = ["I", "♭II", "II", "♭III", "III", "IV", "♯IV", "V", "♭VI", "VI", "♭VII", "VII"];

export const QUALIDADES: { q: Qualidade; rotulo: string }[] = [
  { q: "maj", rotulo: "maior" },
  { q: "m", rotulo: "menor" },
  { q: "7", rotulo: "7" },
  { q: "maj7", rotulo: "maj7" },
  { q: "m7", rotulo: "m7" },
  { q: "m7b5", rotulo: "m7♭5" },
  { q: "dim", rotulo: "dim" },
  { q: "sus4", rotulo: "sus4" },
];

const INTERVALOS: Record<Qualidade, number[]> = {
  maj: [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim: [0, 3, 6],
  sus4: [0, 5, 7],
};

const SUFIXO_CIFRA: Record<Qualidade, string> = {
  maj: "",
  m: "m",
  "7": "7",
  maj7: "maj7",
  m7: "m7",
  m7b5: "m7♭5",
  dim: "dim",
  sus4: "sus4",
};

const MENOR: Qualidade[] = ["m", "m7", "m7b5", "dim"];

export function nomeTom(tom: number): string {
  return NOMES_TOM[((tom % 12) + 12) % 12].replace("b", "♭").replace("#", "♯");
}

/** Cifra do acorde no tom dado, ex.: tom 0 + {g:2,q:"m7"} → "Dm7". */
export function cifra(a: Acorde, tom: number): string {
  return nomeTom(tom + a.g) + SUFIXO_CIFRA[a.q];
}

/** Grau em algarismos romanos: minúsculo para acordes menores, ex.: "ii7", "V7", "Imaj7". */
export function grauRomano(a: Acorde): string {
  const base = GRAUS[a.g];
  const nome = MENOR.includes(a.q) ? base.toLowerCase() : base;
  const suf: Record<Qualidade, string> = { maj: "", m: "", "7": "7", maj7: "maj7", m7: "7", m7b5: "ø", dim: "°", sus4: "sus4" };
  return nome + suf[a.q];
}

/** Notas MIDI do acorde para a mão que acompanha, sempre na faixa 55–66 (voicing estável entre acordes). */
export function notasAcorde(a: Acorde, tom: number): number[] {
  const raiz = (tom + a.g) % 12;
  return INTERVALOS[a.q].map((i) => {
    const pc = (raiz + i) % 12;
    return 55 + ((pc - 55 + 120) % 12);
  });
}

/** Raiz do baixo na faixa grave (MIDI 36–47). */
export function raizBaixo(a: Acorde, tom: number, oitavaExtra = 0): number {
  const pc = (tom + a.g) % 12;
  return 36 + ((pc - 36 + 120) % 12) + oitavaExtra * 12;
}

/** Quinta do acorde, abaixo ou acima da raiz conforme couber na faixa do baixo. */
export function quintaBaixo(a: Acorde, tom: number): number {
  const r = raizBaixo(a, tom);
  const q = a.q === "m7b5" || a.q === "dim" ? 6 : 7;
  return r + q > 50 ? r + q - 12 : r + q;
}

/** Terça do acorde (para linhas de baixo caminhando). */
export function tercaBaixo(a: Acorde, tom: number): number {
  const r = raizBaixo(a, tom);
  const t = a.q === "sus4" ? 5 : MENOR.includes(a.q) ? 3 : 4;
  return r + t;
}

export function acordeDefault(): Acorde {
  return { g: 0, q: "maj" };
}

export function basePadrao(): Compasso[] {
  return [
    { acordes: [{ g: 2, q: "m7" }] },
    { acordes: [{ g: 7, q: "7" }] },
    { acordes: [{ g: 0, q: "maj7" }] },
    { acordes: [{ g: 0, q: "maj7" }] },
  ];
}
