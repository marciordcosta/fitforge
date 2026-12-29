import { intervalosAcorde, temSetima, type Acorde, type Qualidade } from "./harmonia";
import type { HitBateria, IdEstilo, Metrica, SomBateria } from "./estilos";

/** Arranjador: decide, passo a passo, o que cada instrumento toca para soar como músico e não como máquina.
 * Cuida de condução de vozes no acompanhamento, ritmos que variam de compasso para compasso, o baixo de cada
 * estilo (caminhando no swing, com antecipações nos demais), dinâmica por frase e viradas de bateria. */

export interface Memoria {
  /** Notas do último acorde tocado (referência para ligar o próximo com poucos saltos). */
  voz: number[] | null;
  chaveVoz: string;
  /** Última nota do baixo. */
  baixo: number | null;
  /** Padrão de condução escolhido para o compasso atual. */
  compPadrao: number;
  compBarra: number;
  /** Virada de bateria do compasso atual (0 = nenhuma). */
  virada: number;
  viradaBarra: number;
  /** Frase de baixo escolhida para o compasso atual (variação "Frases"). */
  frase: number;
  fraseBarra: number;
}

export function novaMemoria(): Memoria {
  return { voz: null, chaveVoz: "", baixo: null, compPadrao: 0, compBarra: -1, virada: 0, viradaBarra: -1, frase: 0, fraseBarra: -1 };
}

export interface ContextoPasso {
  estiloComp: IdEstilo;
  estiloBaixo: IdEstilo;
  estiloBateria: IdEstilo;
  /** Variação escolhida para a condução dos acordes e para o baixo (0 = automático/padrão). */
  varComp: number;
  varBaixo: number;
  metrica: Metrica;
  tom: number;
  passo: number; // dentro do compasso
  passosCompasso: number;
  barra: number; // índice do compasso na base
  totalBarras: number;
  volta: number;
  acorde: Acorde;
  proximo: Acorde;
  eInicio: boolean;
  fimAcorde: number; // passo em que este acorde termina
  /** Padrão simples (fixo) usado em 3/4 e 6/8 e como base da bateria. */
  baseComp: { passo: number; dur: number; vel: number }[];
  baseBateria: HitBateria[];
  mem: Memoria;
}

export interface NotaComp {
  notas: number[];
  dur: number; // em passos
  vel: number; // 0..1
  /** "d" toca de baixo para cima (palhetada para baixo), "u" ao contrário. */
  dir: "d" | "u";
}
export interface NotaBaixo {
  nota: number;
  dur: number;
  vel: number;
}
export interface SaidaPasso {
  bateria: HitBateria[];
  comp: NotaComp | null;
  baixo: NotaBaixo | null;
}

const rnd = () => Math.random();
const escolher = <T>(l: T[]): T => l[Math.floor(rnd() * l.length)];
const mod12 = (n: number) => ((n % 12) + 12) % 12;

function mesmoAcorde(a: Acorde, b: Acorde): boolean {
  return a.g === b.g && a.q === b.q;
}

// ---------------------------------------------------------------------------------------------
// Vozes do acompanhamento

/** Notas (classes de altura) do voicing: no piano de jazz, sem a raiz (o baixo já faz) e com a nona. */
function classesDoVoicing(a: Acorde, tom: number, estilo: IdEstilo): number[] {
  const raiz = mod12(tom + a.g);
  let iv = [...intervalosAcorde(a.q)];
  const semRaiz = estilo === "swing" || estilo === "balada";
  if (semRaiz && temSetima(a.q)) {
    iv = iv.filter((i) => i !== 0); // sem a raiz: terça, quinta, sétima e nona
    if (!iv.includes(2) && (["7", "maj7", "m7", "maj9", "m9", "9", "13"] as Qualidade[]).includes(a.q)) iv.push(2);
  }
  return [...new Set(iv.map((i) => mod12(raiz + i)))];
}

function dispor(classes: number[], centro: number, anterior: number[] | null, minimo: number, maximo: number): number[] {
  let melhor: number[] = [];
  let custo = Infinity;
  const alvo = anterior && anterior.length ? anterior.reduce((x, y) => x + y, 0) / anterior.length : centro;
  for (let k = 0; k < classes.length; k++) {
    const ordem = [...classes.slice(k), ...classes.slice(0, k)];
    const base = centro - 10;
    const notas = [base + mod12(ordem[0] - base)];
    for (let i = 1; i < ordem.length; i++) {
      const m = notas[i - 1] + 1;
      notas.push(m + mod12(ordem[i] - m));
    }
    if (notas[0] < minimo || notas[notas.length - 1] > maximo) continue;
    const media = notas.reduce((x, y) => x + y, 0) / notas.length;
    // Evita notas coladas (meio tom) e aberturas muito largas: o voicing fica empilhado em terças, soando mais natural.
    let colados = 0;
    for (let i = 1; i < notas.length; i++) if (notas[i] - notas[i - 1] === 1) colados++;
    const c = Math.abs(media - alvo) + (notas[notas.length - 1] - notas[0]) * 0.05 + colados * 6;
    if (c < custo) {
      custo = c;
      melhor = notas;
    }
  }
  if (melhor.length) return melhor;
  // Sem encaixe na faixa: empilha a partir do centro.
  const base = centro - 10;
  const notas = [base + mod12(classes[0] - base)];
  for (let i = 1; i < classes.length; i++) notas.push(notas[i - 1] + 1 + mod12(classes[i] - notas[i - 1] - 1));
  return notas;
}

function voicing(c: ContextoPasso): number[] {
  const chave = `${c.acorde.g}-${c.acorde.q}-${c.tom}-${c.estiloComp}`;
  if (c.mem.chaveVoz === chave && c.mem.voz) return c.mem.voz;
  const centro = c.estiloComp === "poprock" || c.estiloComp === "samba" ? 58 : c.estiloComp === "worship" ? 60 : c.estiloComp === "funk" ? 62 : 63;
  const v = dispor(classesDoVoicing(c.acorde, c.tom, c.estiloComp), centro, c.mem.voz, 46, 78);
  c.mem.voz = v;
  c.mem.chaveVoz = chave;
  return v;
}

// ---------------------------------------------------------------------------------------------
// Padrões de condução (4/4, em semicolcheias). Vários por estilo; a cada compasso um é escolhido.

interface HitComp {
  passo: number;
  dur: number;
  vel: number;
  dir?: "d" | "u";
  /** Em arpejos: toca só esta voz (índice; "topo" = a mais aguda). */
  voz?: number | "topo";
}

const arp = (passos: number[], vozes: number[], vel: number): HitComp[] =>
  passos.map((p, i) => ({ passo: p, dur: 6, vel: p === 0 ? vel + 0.1 : vel, voz: vozes[i % vozes.length] }));

const PADROES: Record<IdEstilo, { nome: string; peso: number; hits: HitComp[] }[]> = {
  balada: [
    { nome: "Acordes", peso: 5, hits: [{ passo: 0, dur: 8, vel: 0.62 }, { passo: 8, dur: 6, vel: 0.5 }, { passo: 14, dur: 2, vel: 0.42 }] },
    { nome: "Arpejo", peso: 3, hits: arp([0, 2, 4, 6, 8, 10, 12, 14], [0, 2, 1, 2, 0, 2, 1, 2], 0.45) },
    { nome: "Longo + topo", peso: 2, hits: [{ passo: 0, dur: 16, vel: 0.6 }, { passo: 10, dur: 6, vel: 0.42, voz: "topo" }] },
    { nome: "Batidas no tempo", peso: 2, hits: [0, 4, 8, 12].map((p) => ({ passo: p, dur: 3, vel: p === 0 ? 0.62 : 0.46 })) },
    { nome: "Colcheias suaves", peso: 2, hits: [0, 2, 4, 6, 8, 10, 12, 14].map((p) => ({ passo: p, dur: 2, vel: p % 4 === 0 ? 0.5 : 0.36 })) },
  ],
  poprock: [
    {
      nome: "Levada",
      peso: 5,
      hits: [
        { passo: 0, dur: 4, vel: 0.8, dir: "d" }, { passo: 4, dur: 3, vel: 0.6, dir: "d" }, { passo: 6, dur: 2, vel: 0.42, dir: "u" },
        { passo: 8, dur: 4, vel: 0.72, dir: "d" }, { passo: 12, dur: 2, vel: 0.58, dir: "d" }, { passo: 14, dur: 2, vel: 0.46, dir: "u" },
      ],
    },
    { nome: "Colcheias", peso: 3, hits: [0, 2, 4, 6, 8, 10, 12, 14].map((p) => ({ passo: p, dur: 1.5, vel: p % 4 === 0 ? 0.68 : 0.5, dir: "d" as const })) },
    { nome: "Acordes abertos", peso: 2, hits: [{ passo: 0, dur: 8, vel: 0.72, dir: "d" }, { passo: 8, dur: 6, vel: 0.62, dir: "d" }, { passo: 14, dur: 2, vel: 0.5, dir: "u" }] },
    { nome: "Semínimas", peso: 2, hits: [0, 4, 8, 12].map((p) => ({ passo: p, dur: 3, vel: p === 0 ? 0.78 : 0.62, dir: "d" as const })) },
    { nome: "Contratempo", peso: 2, hits: [{ passo: 0, dur: 4, vel: 0.78, dir: "d" }, ...[2, 6, 10, 14].map((p) => ({ passo: p, dur: 2, vel: 0.56, dir: "u" as const }))] },
  ],
  funk: [
    { nome: "Stabs", peso: 4, hits: [{ passo: 2, dur: 1, vel: 0.7 }, { passo: 3, dur: 1, vel: 0.58 }, { passo: 6, dur: 1, vel: 0.75 }, { passo: 10, dur: 1, vel: 0.7 }, { passo: 11, dur: 1, vel: 0.58 }, { passo: 14, dur: 1, vel: 0.7 }] },
    { nome: "Cabeça + stabs", peso: 3, hits: [{ passo: 0, dur: 3, vel: 0.72 }, { passo: 6, dur: 1, vel: 0.72 }, { passo: 10, dur: 2, vel: 0.66 }, { passo: 13, dur: 1, vel: 0.6 }] },
    { nome: "Sincopado", peso: 3, hits: [{ passo: 3, dur: 1, vel: 0.62 }, { passo: 7, dur: 2, vel: 0.72 }, { passo: 11, dur: 1, vel: 0.66 }, { passo: 14, dur: 2, vel: 0.72 }] },
    { nome: "Semicolcheias (scratch)", peso: 2, hits: [2, 3, 6, 7, 10, 11, 14, 15].map((p) => ({ passo: p, dur: 0.7, vel: p % 4 === 2 ? 0.62 : 0.4 })) },
    { nome: "Longo na cabeça", peso: 2, hits: [{ passo: 0, dur: 6, vel: 0.7 }, { passo: 8, dur: 2, vel: 0.62 }, { passo: 11, dur: 1, vel: 0.6 }, { passo: 14, dur: 2, vel: 0.66 }] },
  ],
  samba: [
    { nome: "Batida", peso: 5, hits: [0, 3, 6, 8, 11, 14].map((p) => ({ passo: p, dur: 2, vel: p === 3 || p === 11 ? 0.7 : 0.58, dir: (p % 2 ? "u" : "d") as "d" | "u" })) },
    { nome: "Batida B", peso: 3, hits: [0, 3, 6, 10, 12, 14].map((p) => ({ passo: p, dur: 2, vel: p === 6 || p === 14 ? 0.7 : 0.56, dir: (p % 2 ? "u" : "d") as "d" | "u" })) },
    { nome: "Marcação", peso: 2, hits: [0, 4, 8, 12].map((p) => ({ passo: p, dur: 3, vel: p % 8 === 0 ? 0.68 : 0.56, dir: "d" as const })) },
    { nome: "Contratempo", peso: 2, hits: [0, 2, 6, 10, 14].map((p) => ({ passo: p, dur: 2, vel: p === 0 ? 0.68 : 0.56, dir: (p % 4 === 2 ? "u" : "d") as "d" | "u" })) },
  ],
  worship: [
    { nome: "Longo", peso: 5, hits: [{ passo: 0, dur: 16, vel: 0.6 }] },
    { nome: "Longo + topo", peso: 3, hits: [{ passo: 0, dur: 10, vel: 0.6 }, { passo: 10, dur: 6, vel: 0.5, voz: "topo" }] },
    { nome: "Dois acordes", peso: 2, hits: [{ passo: 0, dur: 8, vel: 0.6 }, { passo: 8, dur: 8, vel: 0.54 }] },
    { nome: "Arpejo lento", peso: 2, hits: arp([0, 4, 8, 12], [0, 1, 2, 1], 0.46) },
    { nome: "Pulsado", peso: 2, hits: [0, 4, 8, 12].map((p) => ({ passo: p, dur: 4, vel: p === 0 ? 0.58 : 0.44 })) },
  ],
  swing: [
    { nome: "Charleston", peso: 4, hits: [{ passo: 0, dur: 5, vel: 0.6 }, { passo: 6, dur: 3, vel: 0.5 }, { passo: 10, dur: 3, vel: 0.46 }] },
    { nome: "Contratempo", peso: 3, hits: [{ passo: 6, dur: 4, vel: 0.6 }, { passo: 12, dur: 3, vel: 0.5 }] },
    { nome: "Cabeça e meio", peso: 3, hits: [{ passo: 0, dur: 3, vel: 0.55 }, { passo: 8, dur: 5, vel: 0.58 }] },
    { nome: "Esparso", peso: 2, hits: [{ passo: 4, dur: 2, vel: 0.5 }, { passo: 10, dur: 4, vel: 0.58 }] },
    { nome: "Silêncio (só baixo e bateria)", peso: 1, hits: [] },
  ],
};

/** Variações da condução dos acordes (a 0 deixa o arranjador alternar sozinho entre as condições do estilo). */
export const VARIACOES_COMP: Record<IdEstilo, string[]> = Object.fromEntries(
  (Object.keys(PADROES) as IdEstilo[]).map((id) => [id, ["Misto (varia sozinho)", ...PADROES[id].map((p) => p.nome)]]),
) as Record<IdEstilo, string[]>;

/** Variações do baixo, iguais para todas as levadas (a 0 é o baixo próprio da levada). */
export const VARIACOES_BAIXO: Record<IdEstilo, string[]> = {
  balada: ["Padrão", "Só na cabeça", "Pulsado (colcheias)", "Groove sincopado", "Frases"],
  poprock: ["Padrão", "Só na cabeça", "Pulsado (colcheias)", "Groove sincopado", "Frases"],
  funk: ["Padrão", "Só na cabeça", "Pulsado (colcheias)", "Groove sincopado", "Frases"],
  samba: ["Padrão", "Só na cabeça", "Pulsado (colcheias)", "Groove sincopado", "Frases"],
  worship: ["Padrão", "Só na cabeça", "Pulsado (colcheias)", "Groove sincopado", "Frases"],
  swing: ["Caminhando (padrão)", "Só na cabeça", "Dois por compasso", "Groove sincopado", "Frases"],
};

function sortearPadrao(estilo: IdEstilo, anterior: number): number {
  const lista = PADROES[estilo];
  // Tende a manter o padrão do compasso anterior (coerência) e muda de vez em quando.
  if (anterior >= 0 && anterior < lista.length && rnd() < 0.55) return anterior;
  const total = lista.reduce((x, p) => x + p.peso, 0);
  let r = rnd() * total;
  for (let i = 0; i < lista.length; i++) {
    r -= lista[i].peso;
    if (r <= 0) return i;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// Baixo

const FAIXA_BAIXO: [number, number] = [28, 45];

function notaPerto(classe: number, perto: number): number {
  let melhor = FAIXA_BAIXO[0] + mod12(classe - FAIXA_BAIXO[0]);
  for (let m = melhor; m <= FAIXA_BAIXO[1]; m += 12) if (Math.abs(m - perto) < Math.abs(melhor - perto)) melhor = m;
  return melhor;
}

function tonsBaixo(a: Acorde, tom: number): { raiz: number; terca: number; quinta: number; setima: number | null } {
  const raiz = mod12(tom + a.g);
  const menor = ["m", "m7", "m7b5", "dim", "dim7", "m6", "m9", "mmaj7"].includes(a.q);
  const sus = a.q === "sus4" || a.q === "7sus4";
  const quinta = ["m7b5", "dim", "dim7"].includes(a.q) ? 6 : a.q === "aug" ? 8 : 7;
  const setima = !temSetima(a.q) ? null : ["maj7", "maj9", "mmaj7"].includes(a.q) ? 11 : a.q === "dim7" ? 9 : 10;
  return {
    raiz,
    terca: mod12(raiz + (sus ? 5 : menor ? 3 : 4)),
    quinta: mod12(raiz + quinta),
    setima: setima === null ? null : mod12(raiz + setima),
  };
}

/** Nota de aproximação (meio tom abaixo ou acima) da raiz do próximo acorde. */
function aproximacao(c: ContextoPasso, de: number): number {
  const alvo = notaPerto(tonsBaixo(c.proximo, c.tom).raiz, de);
  if (alvo === de) return alvo;
  const d = rnd() < 0.55 ? -1 : 1;
  const r = alvo + d;
  return r <= FAIXA_BAIXO[1] && r >= FAIXA_BAIXO[0] ? r : alvo - d;
}

// Variações do baixo (válidas para todas as levadas)

interface NotaFrase {
  passo: number;
  nota: "R" | "3" | "5" | "7" | "8" | "A";
  dur: number;
  vel: number;
}

/** Frases de um compasso de 4/4: o baixo anda pelos tons do acorde e termina preparando o próximo. */
const FRASES: NotaFrase[][] = [
  [{ passo: 0, nota: "R", dur: 3, vel: 0.85 }, { passo: 4, nota: "5", dur: 3, vel: 0.65 }, { passo: 8, nota: "8", dur: 3, vel: 0.7 }, { passo: 12, nota: "5", dur: 2, vel: 0.62 }, { passo: 14, nota: "A", dur: 2, vel: 0.62 }],
  [{ passo: 0, nota: "R", dur: 2, vel: 0.85 }, { passo: 3, nota: "R", dur: 1, vel: 0.55 }, { passo: 6, nota: "3", dur: 2, vel: 0.62 }, { passo: 8, nota: "5", dur: 3, vel: 0.7 }, { passo: 12, nota: "7", dur: 2, vel: 0.62 }, { passo: 14, nota: "A", dur: 2, vel: 0.62 }],
  [{ passo: 0, nota: "R", dur: 6, vel: 0.85 }, { passo: 6, nota: "3", dur: 2, vel: 0.6 }, { passo: 8, nota: "5", dur: 2, vel: 0.68 }, { passo: 10, nota: "3", dur: 2, vel: 0.58 }, { passo: 12, nota: "R", dur: 2, vel: 0.65 }, { passo: 14, nota: "A", dur: 2, vel: 0.62 }],
  [{ passo: 0, nota: "R", dur: 2, vel: 0.85 }, { passo: 2, nota: "5", dur: 2, vel: 0.55 }, { passo: 4, nota: "8", dur: 2, vel: 0.68 }, { passo: 6, nota: "7", dur: 2, vel: 0.58 }, { passo: 8, nota: "5", dur: 2, vel: 0.68 }, { passo: 10, nota: "3", dur: 2, vel: 0.58 }, { passo: 12, nota: "R", dur: 2, vel: 0.68 }, { passo: 14, nota: "A", dur: 2, vel: 0.6 }],
  [{ passo: 0, nota: "R", dur: 4, vel: 0.88 }, { passo: 5, nota: "R", dur: 1, vel: 0.5 }, { passo: 7, nota: "3", dur: 1, vel: 0.55 }, { passo: 8, nota: "5", dur: 3, vel: 0.7 }, { passo: 11, nota: "7", dur: 1, vel: 0.55 }, { passo: 12, nota: "8", dur: 2, vel: 0.65 }, { passo: 15, nota: "A", dur: 1, vel: 0.6 }],
];

function baixoVariado(c: ContextoPasso, intens: number, modo: number): NotaBaixo | null {
  const t = tonsBaixo(c.acorde, c.tom);
  const ref = c.mem.baixo ?? 33;
  const raiz = notaPerto(t.raiz, ref < 31 ? 33 : ref);
  const p = c.passo;
  const muda = !mesmoAcorde(c.acorde, c.proximo);
  const quatro = c.passosCompasso === 16;
  const batida = c.metrica === "6/8" ? 6 : 4;
  let nota: number | null = null;
  let dur = 4;
  let vel = 0.75;

  if (modo === 1) {
    // Só na cabeça: a raiz no início de cada acorde, segurada até o próximo.
    if (c.eInicio) {
      nota = raiz;
      dur = Math.max(2, c.fimAcorde - p - 1);
      vel = 0.82;
    }
  } else if (modo === 2) {
    if (c.estiloBaixo === "swing") {
      // Dois por compasso: raiz e quinta, como o "feel em dois" do jazz.
      const meio = c.passosCompasso / 2;
      if (p === 0 || p === meio || c.eInicio) {
        nota = p === meio && !c.eInicio ? (muda ? aproximacao(c, ref) : notaPerto(t.quinta, raiz)) : raiz;
        dur = meio - 1;
        vel = p === 0 ? 0.82 : 0.66;
      }
    } else if (quatro) {
      // Colcheias: raiz batendo junto com o bumbo, quinta e oitava nas pontas.
      if (p % 2 === 0) {
        nota = raiz;
        if (p === 14 && muda) nota = aproximacao(c, ref);
        else if (p === 6) nota = notaPerto(t.quinta, raiz);
        else if (p === 10 && rnd() < 0.4) nota = raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz;
        dur = 2;
        vel = p % 8 === 0 ? 0.85 : p % 4 === 0 ? 0.72 : 0.56;
      }
    } else if (p % batida === 0) {
      nota = p === 0 || c.eInicio ? raiz : notaPerto(t.quinta, raiz);
      dur = batida - 1;
      vel = p === 0 ? 0.82 : 0.62;
    }
  } else if (modo === 3) {
    // Groove sincopado: cabeça longa, fantasmas curtas, quinta no "e" do 2 e antecipação no fim.
    if (quatro) {
      const grade = rnd() < 0.5 ? [0, 3, 7, 10, 14] : [0, 3, 6, 10, 13];
      if (grade.includes(p)) {
        dur = p === 0 ? 3 : p === 10 ? 2 : 1;
        vel = p === 0 ? 0.9 : p === 10 ? 0.8 : 0.6;
        const r = rnd();
        nota = p === 6 || p === 7 ? notaPerto(t.quinta, raiz) : p === 13 || p === 14 ? (r < 0.5 ? notaPerto(t.terca, raiz) : raiz) : raiz;
        if ((p === 13 || p === 14) && muda) nota = aproximacao(c, ref);
      }
    } else if (p === 0 || p === batida + 2) {
      nota = p === 0 ? raiz : notaPerto(t.quinta, raiz);
      dur = 2;
      vel = p === 0 ? 0.88 : 0.6;
    }
  } else if (modo === 4) {
    // Frases: um desenho de compasso inteiro (escolhido ao entrar no compasso) pelos tons do acorde.
    const marca = c.barra + c.volta * c.totalBarras;
    if (c.mem.fraseBarra !== marca) {
      c.mem.fraseBarra = marca;
      c.mem.frase = Math.floor(rnd() * FRASES.length);
    }
    if (quatro) {
      const nf = FRASES[c.mem.frase].find((n) => n.passo === p);
      if (nf) {
        const aprox = nf.nota === "A";
        nota =
          nf.nota === "R" ? raiz
          : nf.nota === "3" ? notaPerto(t.terca, raiz)
          : nf.nota === "5" ? notaPerto(t.quinta, raiz)
          : nf.nota === "7" ? notaPerto(t.setima ?? t.quinta, raiz)
          : nf.nota === "8" ? (raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz)
          : muda ? aproximacao(c, ref) : notaPerto(t.quinta, raiz);
        dur = nf.dur;
        vel = aprox && !muda ? nf.vel * 0.9 : nf.vel;
      }
    } else if (p % batida === 0) {
      nota = p === 0 || c.eInicio ? raiz : notaPerto(rnd() < 0.5 ? t.terca : t.quinta, raiz);
      dur = batida - 1;
      vel = p === 0 ? 0.82 : 0.62;
    }
  }

  // O início de um acorde sempre toca a raiz.
  if (c.eInicio && nota !== raiz) {
    nota = raiz;
    dur = Math.max(2, Math.min(dur, c.fimAcorde - p - 1));
  }
  if (c.eInicio) vel = Math.max(vel, 0.8);
  if (nota === null) return null;
  nota = Math.min(FAIXA_BAIXO[1], Math.max(FAIXA_BAIXO[0], nota));
  c.mem.baixo = nota;
  return { nota, dur: Math.max(1, Math.min(dur, c.fimAcorde - p + (p === 14 ? 2 : 0))), vel: Math.min(1, vel * intens) };
}

function baixoDoPasso(c: ContextoPasso, intens: number): NotaBaixo | null {
  if (c.varBaixo > 0 && c.varBaixo < VARIACOES_BAIXO[c.estiloBaixo].length) return baixoVariado(c, intens, c.varBaixo);
  const t = tonsBaixo(c.acorde, c.tom);
  const ref = c.mem.baixo ?? 33;
  const raiz = notaPerto(t.raiz, ref < 31 ? 33 : ref);
  const p = c.passo;
  const muda = !mesmoAcorde(c.acorde, c.proximo);
  const compasso4 = c.metrica === "4/4";
  const ultimaBatida = c.passosCompasso - 4;
  let nota: number | null = null;
  let dur = 4;
  let vel = 0.75;

  if (c.estiloBaixo === "swing") {
    const passoBatida = c.metrica === "6/8" ? p % 6 === 0 : p % 4 === 0;
    if (!passoBatida) return null;
    const batida = c.metrica === "6/8" ? p / 6 : p / 4;
    const ultima = c.metrica === "6/8" ? batida === 1 : p === ultimaBatida;
    dur = c.metrica === "6/8" ? 6 : 4;
    vel = batida === 0 ? 0.8 : 0.66;
    if (c.eInicio || batida === 0) nota = raiz;
    else if (ultima && muda) nota = aproximacao(c, ref);
    else {
      const tons = [t.terca, t.quinta, ...(t.setima !== null ? [t.setima] : []), t.raiz];
      let n = notaPerto(escolher(tons), ref);
      if (n === ref) n = notaPerto(escolher(tons), ref + 4);
      nota = n;
    }
  } else if (c.estiloBaixo === "balada") {
    if (c.eInicio || p === 0) {
      nota = raiz;
      dur = Math.max(2, c.fimAcorde - p - 1);
      vel = 0.8;
    } else if (compasso4 && p === 8 && !c.eInicio) {
      const r = rnd();
      nota = r < 0.6 ? raiz : r < 0.88 ? notaPerto(t.quinta, raiz) : raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz;
      dur = 6;
      vel = 0.62;
    } else if (compasso4 && p === 14 && muda && rnd() < 0.6) {
      nota = notaPerto(tonsBaixo(c.proximo, c.tom).raiz, ref);
      dur = 2;
      vel = 0.62;
    }
  } else if (c.estiloBaixo === "poprock") {
    if (c.passosCompasso === 16 && p % 2 === 0) {
      nota = raiz;
      dur = 2;
      vel = p % 4 === 0 ? 0.82 : 0.58;
      if (p === 14 && muda) nota = aproximacao(c, ref);
      else if (p === 6 && rnd() < 0.3) nota = raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz;
    } else if (c.passosCompasso !== 16 && (p === 0 || c.eInicio)) {
      nota = raiz;
      dur = 4;
      vel = 0.8;
    }
  } else if (c.estiloBaixo === "funk") {
    const grade = rnd() < 0.5 ? [0, 3, 6, 8, 10, 14] : [0, 3, 6, 10, 11, 14];
    if (c.passosCompasso === 16 && grade.includes(p)) {
      dur = p === 0 || p === 8 ? 2 : 1;
      vel = p === 0 ? 0.92 : 0.7;
      const r = rnd();
      nota = p === 6 || p === 11 ? (r < 0.5 ? raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz : notaPerto(t.setima ?? t.quinta, raiz)) : raiz;
      if (p === 14 && muda) nota = aproximacao(c, ref);
      else if (p === 14) nota = notaPerto(t.quinta, raiz);
    } else if (c.passosCompasso !== 16 && (p === 0 || c.eInicio)) {
      nota = raiz;
      dur = 2;
      vel = 0.85;
    }
  } else if (c.estiloBaixo === "worship") {
    // Raiz sustentada; só uma oitava ou quinta no meio do compasso e uma aproximação suave antes da troca.
    if (c.eInicio || p === 0) {
      nota = raiz;
      dur = Math.max(4, c.fimAcorde - p - 1);
      vel = 0.8;
    } else if (c.passosCompasso === 16 && p === 8 && !c.eInicio && rnd() < 0.35) {
      nota = rnd() < 0.5 && raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz;
      dur = 6;
      vel = 0.6;
    } else if (c.passosCompasso === 16 && p === 14 && muda && rnd() < 0.4) {
      nota = aproximacao(c, ref);
      dur = 2;
      vel = 0.55;
    }
  } else if (c.estiloBaixo === "samba") {
    if (c.passosCompasso === 16) {
      if (p === 0 || c.eInicio) {
        nota = raiz;
        dur = 5;
        vel = 0.85;
      } else if (p === 6) {
        nota = notaPerto(t.quinta, raiz);
        dur = 2;
        vel = 0.62;
      } else if (p === 8) {
        nota = raiz;
        dur = 5;
        vel = 0.75;
      } else if (p === 14) {
        nota = muda ? notaPerto(tonsBaixo(c.proximo, c.tom).raiz, ref) : notaPerto(t.quinta, raiz);
        dur = 2;
        vel = 0.62;
      }
    } else if (p === 0 || c.eInicio) {
      nota = raiz;
      dur = 4;
      vel = 0.8;
    }
  }

  // Início de acorde sempre toca a raiz, mesmo que o padrão do estilo não tenha nota ali.
  if (nota === null && c.eInicio) {
    nota = raiz;
    dur = Math.max(1, c.fimAcorde - p);
    vel = 0.78;
  }
  if (nota === null) return null;
  nota = Math.min(FAIXA_BAIXO[1], Math.max(FAIXA_BAIXO[0], nota));
  c.mem.baixo = nota;
  return { nota, dur: Math.max(1, Math.min(dur, c.fimAcorde - p + (p === 14 ? 2 : 0))), vel: Math.min(1, vel * intens) };
}

// ---------------------------------------------------------------------------------------------
// Bateria: viradas e crash

const TOM_VIRADA: SomBateria = "tom";

function viradaDoCompasso(c: ContextoPasso): HitBateria[] {
  if (c.metrica !== "4/4" || c.estiloBateria === "swing") return [];
  const ultimaDaFrase = c.barra % 4 === 3 || c.barra === c.totalBarras - 1;
  if (!ultimaDaFrase) return [];
  if (c.mem.viradaBarra !== c.barra + c.volta * c.totalBarras) {
    c.mem.viradaBarra = c.barra + c.volta * c.totalBarras;
    c.mem.virada = c.estiloBateria === "worship" ? (rnd() < 0.65 ? (rnd() < 0.5 ? 2 : 4) : 0) : rnd() < 0.7 ? 1 + Math.floor(rnd() * 3) : 0;
  }
  switch (c.mem.virada) {
    case 1:
      return [12, 13, 14, 15].map((p, i): HitBateria => ({ passo: p, som: "snare", vel: 0.5 + i * 0.12 }));
    case 2:
      return [
        { passo: 12, som: "snare", vel: 0.7 }, { passo: 13, som: "snare", vel: 0.5 },
        { passo: 14, som: TOM_VIRADA, vel: 0.8 }, { passo: 15, som: TOM_VIRADA, vel: 0.9 },
      ];
    case 4:
      return [10, 12, 13, 14, 15].map((p, i): HitBateria => ({ passo: p, som: TOM_VIRADA, vel: 0.5 + i * 0.1 }));
    case 3:
      return [{ passo: 10, som: "snare", vel: 0.5 }, { passo: 12, som: "snare", vel: 0.75 }, { passo: 14, som: "snare", vel: 0.85 }, { passo: 15, som: "snare", vel: 0.95 }];
    default:
      return [];
  }
}

function bateriaDoPasso(c: ContextoPasso, intens: number): HitBateria[] {
  let hits = c.baseBateria.filter((h) => h.passo === c.passo);
  const virada = viradaDoCompasso(c);
  if (virada.length && c.passo >= 10) {
    // A virada substitui o groove nos últimos tempos.
    hits = hits.filter((h) => h.som === "kick" && h.passo < 12);
    hits = [...hits, ...virada.filter((h) => h.passo === c.passo)];
  }
  // Prato de ataque na volta do ciclo.
  if (c.passo === 0 && c.barra === 0 && c.volta > 0 && c.estiloBateria !== "swing") hits = [...hits, { passo: 0, som: "crash", vel: 0.6 }];
  // Worship: prato macio na cabeça de cada frase de 4 compassos.
  else if (c.passo === 0 && c.barra % 4 === 0 && c.barra > 0 && c.estiloBateria === "worship" && c.metrica === "4/4") hits = [...hits, { passo: 0, som: "crash", vel: 0.45 }];
  // Swing: caixa de apoio esporádica, como o baterista de jazz que provoca.
  if (c.estiloBateria === "swing" && c.metrica === "4/4" && (c.passo === 10 || c.passo === 14) && rnd() < 0.22) {
    hits = [...hits, { passo: c.passo, som: "snare", vel: 0.3 }];
  }
  // Notas fantasma na caixa (funk e samba).
  if ((c.estiloBateria === "funk" || c.estiloBateria === "balada") && c.metrica === "4/4" && [7, 9, 15].includes(c.passo) && rnd() < 0.25) {
    hits = [...hits, { passo: c.passo, som: "snare", vel: 0.2 }];
  }
  return hits.map((h) => ({ ...h, vel: Math.min(1, h.vel * intens) }));
}

// ---------------------------------------------------------------------------------------------

export function arranjarPasso(c: ContextoPasso): SaidaPasso {
  // Dinâmica: cada frase de 4 compassos cresce um pouco e recomeça mais suave; a primeira volta é mais contida.
  const fase = c.barra % 4;
  const intens = (0.84 + fase * 0.055) * (c.volta === 0 ? 0.94 : 1);

  const bateria = bateriaDoPasso(c, intens);
  const baixo = baixoDoPasso(c, intens);

  // Condução
  let comp: NotaComp | null = null;
  const marca = c.barra + c.volta * c.totalBarras;
  // Um padrão de condução por compasso, escolhido ao entrar nele.
  if (c.mem.compBarra !== marca) {
    const fixa = c.varComp > 0 && c.varComp <= PADROES[c.estiloComp].length;
    c.mem.compPadrao = fixa ? c.varComp - 1 : sortearPadrao(c.estiloComp, c.mem.compPadrao);
    c.mem.compBarra = marca;
  }
  let hit: HitComp | undefined;
  if (c.metrica === "4/4") {
    hit = (PADROES[c.estiloComp][c.mem.compPadrao] ?? PADROES[c.estiloComp][0]).hits.find((h) => h.passo === c.passo);
  } else {
    const b = c.baseComp.find((h) => h.passo === c.passo);
    if (b) hit = { passo: b.passo, dur: b.dur, vel: b.vel };
  }
  if (!hit && c.eInicio) hit = { passo: c.passo, dur: Math.max(1, c.fimAcorde - c.passo), vel: 0.58 };
  if (hit) {
    const v = voicing(c);
    let notas = v;
    if (hit.voz !== undefined) notas = [hit.voz === "topo" ? v[v.length - 1] : v[Math.min(hit.voz, v.length - 1)]];
    // Acento maior na cabeça do compasso; pequenas variações de força dão vida.
    const acento = c.passo === 0 ? 1.06 : 1;
    comp = {
      notas,
      dur: Math.max(1, Math.min(hit.dur, c.fimAcorde - c.passo)),
      vel: Math.min(1, hit.vel * intens * acento),
      dir: hit.dir ?? "d",
    };
  }
  return { bateria, comp, baixo };
}
