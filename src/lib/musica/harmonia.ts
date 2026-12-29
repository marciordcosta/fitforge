/** Teoria básica do Improviso: acordes guardados em graus (independentes do tom), cifras e notas. */

export type Qualidade =
  | "maj" | "m" | "7" | "maj7" | "m7" | "m7b5" | "dim" | "sus4"
  | "mmaj7" | "6" | "m6" | "9" | "m9" | "maj9" | "aug" | "dim7" | "sus2" | "7sus4" | "add9" | "13"
  | "7b9" | "7#9" | "7b5" | "7#5" | "7#11" | "7b13" | "7alt" | "m11" | "maj7#11";

/** Um acorde da base: `g` = semitons acima da tônica (0 = I, 7 = V…). */
export interface Acorde {
  g: number;
  q: Qualidade;
  /** Mudança "quebrada": o acorde entra antes do tempo da caixa. true = uma colcheia antes; "s" = uma semicolcheia antes. */
  ant?: boolean | "s";
}

/** Um compasso tem uma caixa por tempo; caixa vazia (null) mantém o acorde anterior. */
export interface Compasso {
  acordes: (Acorde | null)[];
}

export const NOMES_TOM = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const NOMES_SUSTENIDO = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** Tons que se escrevem com sustenidos (os demais, com bemóis). */
const TONS_SUSTENIDOS = [2, 4, 6, 7, 9, 11];

const INTERVALOS: Record<Qualidade, number[]> = {
  maj: [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim: [0, 3, 6],
  sus4: [0, 5, 7],
  mmaj7: [0, 3, 7, 11],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  "9": [0, 4, 7, 10, 2],
  m9: [0, 3, 7, 10, 2],
  maj9: [0, 4, 7, 11, 2],
  aug: [0, 4, 8],
  dim7: [0, 3, 6, 9],
  sus2: [0, 2, 7],
  "7sus4": [0, 5, 7, 10],
  add9: [0, 4, 7, 2],
  "13": [0, 4, 7, 10, 9],
  "7b9": [0, 4, 7, 10, 1],
  "7#9": [0, 4, 7, 10, 3],
  "7b5": [0, 4, 6, 10],
  "7#5": [0, 4, 8, 10],
  "7#11": [0, 4, 7, 10, 6],
  "7b13": [0, 4, 7, 10, 8],
  "7alt": [0, 4, 10, 1, 8],
  m11: [0, 3, 7, 10, 5],
  "maj7#11": [0, 4, 7, 11, 6],
};

const SUFIXO_CIFRA: Record<Qualidade, string> = {
  maj: "", m: "m", "7": "7", maj7: "maj7", m7: "m7", m7b5: "m7♭5", dim: "dim", sus4: "sus4",
  mmaj7: "m(maj7)", "6": "6", m6: "m6", "9": "9", m9: "m9", maj9: "maj9", aug: "aug", dim7: "dim7", sus2: "sus2", "7sus4": "7sus4", add9: "add9", "13": "13",
  "7b9": "7♭9", "7#9": "7♯9", "7b5": "7♭5", "7#5": "7♯5", "7#11": "7♯11", "7b13": "7♭13", "7alt": "7alt", m11: "m11", "maj7#11": "maj7♯11",
};

/** Sufixos aceitos na digitação (sem espaços), e a qualidade que cada um representa. */
const SUFIXOS: Record<string, Qualidade> = {
  "": "maj", maj: "maj", M: "maj",
  m: "m", min: "m", "-": "m",
  "7": "7", dom7: "7",
  maj7: "maj7", M7: "maj7", ma7: "maj7", "7M": "maj7", "7+": "maj7",
  mmaj7: "mmaj7", m7M: "mmaj7", "m7+": "mmaj7", mM7: "mmaj7", "Δ": "maj7", "Δ7": "maj7", "△": "maj7", "△7": "maj7",
  m7: "m7", min7: "m7", "-7": "m7",
  m7b5: "m7b5", min7b5: "m7b5", "-7b5": "m7b5", "ø": "m7b5", "ø7": "m7b5",
  dim: "dim", o: "dim", "°": "dim",
  dim7: "dim7", o7: "dim7", "°7": "dim7",
  sus4: "sus4", sus: "sus4", sus2: "sus2", "4": "sus4", "7/4": "7sus4",
  "7sus4": "7sus4", "7sus": "7sus4",
  "6": "6", maj6: "6", M6: "6",
  m6: "m6", min6: "m6", "-6": "m6",
  "9": "9", m9: "m9", min9: "m9", "-9": "m9",
  maj9: "maj9", M9: "maj9", "Δ9": "maj9", "7M9": "maj9", "9M": "maj9",
  aug: "aug", "+": "aug", "#5": "aug",
  add9: "add9",
  "13": "13",
  // Notação brasileira com a extensão depois da barra ou entre parênteses: E7/9, E7(9), Dm7/9, C7M/9, G7/13, C6/9
  "7/9": "9", "79": "9", "m7/9": "m9", "m79": "m9", "-7/9": "m9",
  "7M/9": "maj9", "maj7/9": "maj9", "maj79": "maj9", "M7/9": "maj9",
  "7b913": "7b9", "7b9/13": "7b9", "7b9": "7b9", "7-9": "7b9", "7/b9": "7b9", "7(b9)": "7b9",
  "7#9": "7#9", "7+9": "7#9", "7/#9": "7#9",
  "7b5": "7b5", "7-5": "7b5", "7/b5": "7b5", "9b5": "7b5",
  "7#5": "7#5", "7+5": "7#5", "7/#5": "7#5", "aug7": "7#5", "7aug": "7#5", "+7": "7#5",
  "7#11": "7#11", "7+11": "7#11", "7/#11": "7#11", "9#11": "7#11",
  "7b13": "7b13", "7-13": "7b13", "7/b13": "7b13", "7b6": "7b13",
  "7alt": "7alt", "7b9b13": "7alt", "7b9#5": "7alt", "7#5b9": "7alt", "7b13b9": "7alt", "7#9b13": "7alt", "7#9#5": "7alt", "7b9#9": "7alt",
  m11: "m11", min11: "m11", "-11": "m11", "m7/11": "m11", "m711": "m11",
  "maj7#11": "maj7#11", "7M#11": "maj7#11", "7M/#11": "maj7#11", "Δ#11": "maj7#11",
  "7/13": "13", "713": "13", "6/9": "6", "69": "6", "m6/9": "m6",
};

const PC_LETRA: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Lê uma cifra digitada no tom dado (ex.: "Dm7", "F#maj7", "Bb"). Devolve null se não reconhecer. */
export function lerCifra(texto: string, tom: number): Acorde | null {
  const t = texto
    .trim()
    .replace(/\s+/g, "")
    .replace(/[(),]/g, "")
    .replace(/♭/g, "b")
    .replace(/♯/g, "#")
    .replace(/−/g, "-");
  if (!t) return null;
  const letra = t[0].toUpperCase();
  if (!(letra in PC_LETRA)) return null;
  let pc = PC_LETRA[letra];
  let resto = t.slice(1);
  if (resto[0] === "#") {
    pc += 1;
    resto = resto.slice(1);
  } else if (resto[0] === "b" && (resto.length === 1 || resto[1] !== "5" || resto.length > 2)) {
    // "b" logo depois da letra é bemol ("Bb", "Ebm7"); "Bb5" não existe como acorde aqui.
    pc -= 1;
    resto = resto.slice(1);
  }
  const q = SUFIXOS[resto];
  if (!q) return null;
  return { g: (((pc - tom) % 12) + 12) % 12, q };
}

export function nomeTom(tom: number): string {
  return NOMES_TOM[((tom % 12) + 12) % 12].replace("b", "♭").replace("#", "♯");
}

/** Cifra do acorde no tom dado, ex.: tom 0 + {g:2,q:"m7"} → "Dm7". Escreve com bemóis ou sustenidos conforme o tom. */
export function cifra(a: Acorde, tom: number): string {
  const t = ((tom % 12) + 12) % 12;
  const nomes = TONS_SUSTENIDOS.includes(t) ? NOMES_SUSTENIDO : NOMES_TOM;
  return (nomes[(t + a.g) % 12] + SUFIXO_CIFRA[a.q]).replace("b", "♭").replace("#", "♯");
}

export function intervalosAcorde(q: Qualidade): number[] {
  return INTERVALOS[q];
}

/** Acordes com sétima (ou extensão que a inclui). */
const COM_SETIMA: Qualidade[] = ["7", "maj7", "m7", "m7b5", "dim7", "mmaj7", "9", "m9", "maj9", "7sus4", "13", "7b9", "7#9", "7b5", "7#5", "7#11", "7b13", "7alt", "m11", "maj7#11"];
export function temSetima(q: Qualidade): boolean {
  return COM_SETIMA.includes(q);
}

/** Notas MIDI do acorde para a mão que acompanha, sempre na faixa 55–66 (voicing estável entre acordes). */
export function notasAcorde(a: Acorde, tom: number): number[] {
  const raiz = (tom + a.g) % 12;
  const pcs = INTERVALOS[a.q].map((i) => (raiz + i) % 12);
  return pcs.map((pc) => 55 + ((pc - 55 + 120) % 12));
}

/** Raiz do baixo na faixa grave (MIDI 36–47). */
export function raizBaixo(a: Acorde, tom: number): number {
  return 36 + ((((tom + a.g) % 12) - 36 + 120) % 12);
}

/** Quinta do acorde (diminuta nos acordes diminutos), recolhida para a faixa do baixo. */
export function quintaBaixo(a: Acorde, tom: number): number {
  const r = raizBaixo(a, tom);
  const q = a.q === "m7b5" || a.q === "dim" || a.q === "dim7" || a.q === "7b5" ? 6 : a.q === "aug" || a.q === "7#5" || a.q === "7alt" ? 8 : 7;
  return r + q > 50 ? r + q - 12 : r + q;
}

/** Terça do acorde (para linhas de baixo caminhando). */
export function tercaBaixo(a: Acorde, tom: number): number {
  const r = raizBaixo(a, tom);
  const menor: Qualidade[] = ["m", "m7", "m7b5", "dim", "dim7", "m6", "m9", "mmaj7", "m11"];
  const t = a.q === "sus4" || a.q === "7sus4" ? 5 : a.q === "sus2" ? 2 : menor.includes(a.q) ? 3 : 4;
  return r + t;
}

export function compassoVazio(caixas: number): Compasso {
  return { acordes: Array.from({ length: caixas }, () => null) };
}

/** ii–V–I de exemplo em 4/4 (uma caixa por tempo; a primeira de cada compasso preenchida). */
export function basePadrao(): Compasso[] {
  const c = (a: Acorde): Compasso => ({ acordes: [a, null, null, null] });
  return [c({ g: 2, q: "m7" }), c({ g: 7, q: "7" }), c({ g: 0, q: "maj7" }), c({ g: 0, q: "maj7" })];
}
