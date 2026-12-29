import { intervalosAcorde, temSetima, type Acorde, type Qualidade } from "./harmonia";
import { NOME_VARIACAO_GERAL, type HitBateria, type IdEstilo, type Metrica, type SomBateria } from "./estilos";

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
  const semRaiz = estilo === "swing" || estilo === "balada" || estilo === "baladamod" || estilo === "baladalenta";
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
  const centro = ["poprock", "paralamas", "pretonobranco"].includes(c.estiloComp) ? 58 : ["worship", "gabriela", "baladalenta"].includes(c.estiloComp) ? 60 : ["funk", "jotaquest"].includes(c.estiloComp) ? 62 : 63;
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
  /** Toca só estas vozes do acorde (índices, da mais grave para a mais aguda). */
  vozes?: number[];
}

const arp = (passos: number[], vozes: number[], vel: number): HitComp[] =>
  passos.map((p, i) => ({ passo: p, dur: 6, vel: p === 0 ? vel + 0.1 : vel, voz: vozes[i % vozes.length] }));

/** Estilos novos: a bateria é a mão do estilo e acordes/baixo a seguem (sem padrões próprios de condução). */
const SEGUE_BATERIA: IdEstilo[] = ["baladamod", "baladalenta", "popmoderno", "jotaquest", "paralamas", "mj", "dembow", "animado", "soul", "asato", "pretonobranco", "gabriela"];
/** Entre os que seguem a bateria, os que sustentam os acordes em vez de picotar. */
const SEGUE_LONGO: IdEstilo[] = ["baladamod", "baladalenta", "gabriela"];
const SEGUIR: { nome: string; peso: number; hits: HitComp[] }[] = [{ nome: "Segue a bateria", peso: 1, hits: [] }];

const PADROES: Record<IdEstilo, { nome: string; peso: number; hits: HitComp[] }[]> = {
  baladamod: SEGUIR, baladalenta: SEGUIR, popmoderno: SEGUIR, jotaquest: SEGUIR, paralamas: SEGUIR, mj: SEGUIR, dembow: SEGUIR, animado: SEGUIR, soul: SEGUIR, asato: SEGUIR, pretonobranco: SEGUIR, gabriela: SEGUIR,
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

/** Variações dos acordes e do baixo: a 0 é a levada própria do estilo; as demais fixam 1, 2 ou 4 notas por compasso. */
const NOMES_DENSIDADE = ["Padrão da levada", "1 nota por compasso", "2 notas por compasso", "4 notas por compasso", NOME_VARIACAO_GERAL];
export const VARIACOES_COMP: Record<IdEstilo, string[]> = Object.fromEntries((Object.keys(PADROES) as IdEstilo[]).map((id) => [id, NOMES_DENSIDADE])) as Record<IdEstilo, string[]>;
export const VARIACOES_BAIXO: Record<IdEstilo, string[]> = VARIACOES_COMP;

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

// Variações por densidade (valem para baixo e acordes): 1, 2 ou 4 notas por compasso, igualmente espaçadas.
// A levada decide o que tocar em cada posição, e o desenho muda de compasso para compasso.

const DENSIDADES = [1, 2, 4] as const;

type Grau = "R" | "3" | "5" | "7" | "8" | "A";
/** Desenhos de baixo para 2 e 4 notas por compasso. A é a nota de aproximação do acorde seguinte. */
const DESENHOS_BAIXO: Record<number, Grau[][]> = {
  2: [["R", "5"], ["R", "3"], ["R", "8"], ["R", "7"], ["R", "A"], ["R", "5"]],
  4: [
    ["R", "3", "5", "A"], ["R", "5", "8", "5"], ["R", "5", "3", "A"], ["R", "3", "5", "7"],
    ["R", "8", "5", "3"], ["R", "R", "5", "A"], ["R", "5", "7", "8"], ["R", "3", "5", "3"],
  ],
};

/** Passos em que o baixo toca: acompanha o bumbo da bateria. Com mais notas por compasso, entra nas batidas
 * de bumbo mais fortes ("bum... bum bum, bum..."); se faltarem bumbos, completa com posições igualmente espaçadas. */
function passosDoBaixo(c: ContextoPasso, d: number): number[] {
  const kicks = new Map<number, number>();
  for (const h of c.baseBateria) if (h.som === "kick" && h.passo < c.passosCompasso) kicks.set(h.passo, Math.max(h.vel, kicks.get(h.passo) ?? 0));
  const escolhidos = new Set<number>([0]);
  const porForca = [...kicks.entries()].filter(([passo]) => passo !== 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (const [passo] of porForca) {
    if (escolhidos.size >= d) break;
    escolhidos.add(passo);
  }
  for (let i = 1; escolhidos.size < d && i < d * 2; i++) {
    const passo = Math.round((i * c.passosCompasso) / d) % c.passosCompasso;
    if (![...escolhidos].some((e) => Math.abs(e - passo) < 2)) escolhidos.add(passo);
  }
  return [...escolhidos].sort((a, b) => a - b);
}

/** O baixo só toca a raiz do acorde que está soando (na oitava mais próxima): sem quintas, terças nem notas de aproximação,
 * que soavam estranhas na troca de acorde. Para voltar às linhas com passagem, ponha false. */
const BAIXO_SO_RAIZ = true;
function snapRaiz(c: ContextoPasso, nota: number): number {
  return BAIXO_SO_RAIZ ? notaPerto(tonsBaixo(c.acorde, c.tom).raiz, nota) : nota;
}

function baixoVariado(c: ContextoPasso, intens: number, d: number): NotaBaixo | null {
  const p = c.passo;
  // O swing caminha em partes iguais; nas demais levadas o baixo segue o bumbo.
  const seguirBumbo = c.estiloBaixo !== "swing";
  const passos = seguirBumbo ? passosDoBaixo(c, d) : Array.from({ length: d }, (_, i) => (i * c.passosCompasso) / d);
  if (!passos.includes(p) && !c.eInicio) return null;
  const posicao = passos.indexOf(p);
  const proximoPasso = passos.find((x) => x > p) ?? c.passosCompasso;
  const passoNota = proximoPasso - p;
  const t = tonsBaixo(c.acorde, c.tom);
  const ref = c.mem.baixo ?? 33;
  const raiz = notaPerto(t.raiz, ref < 31 ? 33 : ref);
  const muda = !mesmoAcorde(c.acorde, c.proximo);
  const curto = ["funk", "poprock", "jotaquest", "paralamas"].includes(c.estiloBaixo); // notas mais picadas
  const indice = Math.max(0, posicao);
  const ultima = proximoPasso >= c.passosCompasso;
  const oitava = raiz + 12 <= FAIXA_BAIXO[1] ? raiz + 12 : raiz;
  let nota: number;
  let vel = indice === 0 ? 0.9 : indice % 2 === 0 ? 0.72 : 0.62;

  if (c.eInicio || p === 0) {
    nota = raiz;
    vel = 0.9;
  } else if (c.estiloBaixo === "swing" && d === 4) {
    // Swing com quatro notas: caminhando pelos tons do acorde, aproximando o acorde seguinte na última.
    if (ultima && muda) nota = aproximacao(c, ref);
    else {
      const tons = [t.terca, t.quinta, ...(t.setima !== null ? [t.setima] : []), t.raiz];
      let n = notaPerto(escolher(tons), ref);
      if (n === ref) n = notaPerto(escolher(tons), ref + 4);
      nota = n;
    }
  } else {
    // Um desenho de compasso (escolhido ao entrar nele) pelos tons do acorde, com notas de passagem.
    const marca = c.barra + c.volta * c.totalBarras;
    const lista = DESENHOS_BAIXO[d] ?? DESENHOS_BAIXO[2];
    if (c.mem.fraseBarra !== marca) {
      c.mem.fraseBarra = marca;
      c.mem.frase = Math.floor(rnd() * lista.length);
    }
    const g = lista[c.mem.frase % lista.length][indice] ?? "R";
    nota =
      g === "R" ? raiz
      : g === "3" ? notaPerto(t.terca, raiz)
      : g === "5" ? notaPerto(t.quinta, raiz)
      : g === "7" ? notaPerto(t.setima ?? t.quinta, raiz)
      : g === "8" ? oitava
      : muda ? aproximacao(c, ref) : notaPerto(t.quinta, raiz);
    // Nas notas de aproximação e de passagem, a força cai um pouco.
    if (g === "A") vel = 0.64;
  }

  nota = snapRaiz(c, nota);
  nota = Math.min(FAIXA_BAIXO[1], Math.max(FAIXA_BAIXO[0], nota));
  c.mem.baixo = nota;
  // Uma nota por compasso fica segurada até o acorde acabar; com mais notas, cada uma dura quase o seu espaço.
  const duracao = d === 1 ? Math.max(2, c.fimAcorde - p - 1) : passoNota * (curto ? 0.85 : 1);
  return { nota, dur: Math.max(0.5, Math.min(duracao, c.fimAcorde - p + (ultima ? 2 : 0))), vel: Math.min(1, vel * intens) };
}

/** Acordes com 1, 2 ou 4 batidas por compasso, com desenhos diferentes a cada compasso:
 * acorde inteiro, vozes de cima como resposta, arpejos subindo, descendo ou quebrados. */
function compVariado(c: ContextoPasso, d: number): HitComp | undefined {
  const passoNota = c.passosCompasso / d;
  const p = c.passo;
  if (p % passoNota !== 0) return undefined;
  const estilo = c.estiloComp;
  const indice = Math.round(p / passoNota);
  const picado = ["funk", "poprock", "swing", "popmoderno", "jotaquest", "paralamas", "mj", "dembow", "animado", "soul", "asato", "pretonobranco"].includes(estilo);
  const compasso = (c.barra + c.volta * c.totalBarras) % 3; // alterna o desenho
  const arpejar = ["balada", "worship", "baladamod", "baladalenta", "gabriela"].includes(estilo);
  const acento = indice === 0 ? 0.72 : indice % 2 === 0 ? 0.62 : 0.54;

  if (d === 1) return { passo: p, dur: Math.max(2, c.fimAcorde - p - 1), vel: 0.7, dir: "d" };

  if (d === 2) {
    // Cabeça com o acorde inteiro; na segunda, resposta com as vozes de cima (ou o acorde, alternando).
    if (indice === 0) return { passo: p, dur: passoNota * (picado ? 0.8 : 0.98), vel: acento, dir: "d" };
    return compasso === 1
      ? { passo: p, dur: passoNota * 0.95, vel: 0.5, voz: "topo" }
      : { passo: p, dur: passoNota * (picado ? 0.7 : 0.95), vel: 0.54, vozes: [1, 2, 3], dir: "u" };
  }

  if (arpejar) {
    // Arpejos de quatro notas: subindo, subindo e descendo ou quebrado.
    const desenhos = [[0, 1, 2, 3], [0, 2, 3, 1], [0, 3, 1, 2]];
    const v = desenhos[compasso][indice];
    return { passo: p, dur: passoNota * 2.6, vel: indice === 0 ? 0.5 : 0.4, voz: v };
  }
  // Outras levadas: acorde, resposta nas vozes de cima, acorde e uma nota de cima fechando o compasso.
  const desenhos: ({ vozes?: number[]; topo?: boolean } | null)[][] = [
    [{}, { vozes: [1, 2, 3] }, {}, { topo: true }],
    [{}, { topo: true }, { vozes: [1, 2, 3] }, { vozes: [2, 3] }],
    [{}, { vozes: [2, 3] }, { vozes: [1, 2, 3] }, {}],
  ];
  const f = desenhos[compasso][indice] ?? {};
  return {
    passo: p,
    dur: passoNota * (picado ? 0.7 : 0.95),
    vel: indice === 0 ? 0.72 : f.topo ? 0.5 : acento,
    dir: indice % 2 === 0 ? "d" : "u",
    ...(f.topo ? { voz: "topo" as const } : f.vozes ? { vozes: f.vozes } : {}),
  };
}

/** Acordes que seguem a bateria: entram junto com o bumbo (e, nas levadas picadas, esboçam a caixa). */
function compDaBateria(c: ContextoPasso): HitComp | undefined {
  const longo = SEGUE_LONGO.includes(c.estiloComp);
  const marcas = new Map<number, number>();
  for (const h of c.baseBateria) {
    if (h.passo >= c.passosCompasso) continue;
    if (h.som === "kick") marcas.set(h.passo, Math.max(h.vel, marcas.get(h.passo) ?? 0));
    else if (!longo && h.som === "snare" && h.vel > 0.5 && !marcas.has(h.passo)) marcas.set(h.passo, h.vel * 0.55);
  }
  const aqui = marcas.get(c.passo);
  if (aqui === undefined) return undefined;
  const seguinte = [...marcas.keys()].filter((x) => x > c.passo).sort((a, b) => a - b)[0] ?? c.passosCompasso;
  const lugar = seguinte - c.passo;
  return { passo: c.passo, dur: longo ? Math.max(2, lugar + (c.passo + lugar >= c.passosCompasso ? 0 : 0)) : Math.max(1, lugar * 0.8), vel: 0.4 + Math.min(1, aqui) * 0.32, dir: c.passo % 4 === 0 ? "d" : "u" };
}

/** Baixo "padrão": só a fundamental do acorde, tocando junto com cada batida do bumbo da bateria. */
function baixoNoBumbo(c: ContextoPasso, intens: number): NotaBaixo | null {
  const p = c.passo;
  const kicks = c.baseBateria.filter((h) => h.som === "kick" && h.passo < c.passosCompasso);
  const aqui = kicks.find((h) => h.passo === p);
  if (!aqui && !c.eInicio) return null;
  const t = tonsBaixo(c.acorde, c.tom);
  const ref = c.mem.baixo ?? 33;
  const nota = Math.min(FAIXA_BAIXO[1], Math.max(FAIXA_BAIXO[0], notaPerto(t.raiz, ref < 31 ? 33 : ref)));
  c.mem.baixo = nota;
  const seguinte = kicks.map((h) => h.passo).filter((x) => x > p).sort((a, b) => a - b)[0] ?? c.passosCompasso;
  const curto = ["funk", "poprock", "jotaquest", "paralamas"].includes(c.estiloBaixo);
  const lugar = Math.min(seguinte, c.fimAcorde) - p;
  const vel = aqui ? 0.6 + Math.min(1, aqui.vel) * 0.32 : 0.8;
  return { nota, dur: Math.max(1, lugar * (curto ? 0.8 : 1)), vel: Math.min(1, vel * intens) };
}

function baixoDoPasso(c: ContextoPasso, intens: number): NotaBaixo | null {
  if (c.varBaixo === 0 && c.estiloBaixo !== "swing") return baixoNoBumbo(c, intens);
  if (c.varBaixo > 0 && c.varBaixo < VARIACOES_BAIXO[c.estiloBaixo].length) return baixoVariado(c, intens, DENSIDADES[c.varBaixo - 1]);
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
  }

  // Início de acorde sempre toca a raiz, mesmo que o padrão do estilo não tenha nota ali.
  if (nota === null && c.eInicio) {
    nota = raiz;
    dur = Math.max(1, c.fimAcorde - p);
    vel = 0.78;
  }
  if (nota === null) return null;
  nota = snapRaiz(c, nota);
  nota = Math.min(FAIXA_BAIXO[1], Math.max(FAIXA_BAIXO[0], nota));
  c.mem.baixo = nota;
  return { nota, dur: Math.max(1, Math.min(dur, c.fimAcorde - p + (p === 14 ? 2 : 0))), vel: Math.min(1, vel * intens) };
}

// ---------------------------------------------------------------------------------------------
// Bateria: viradas e crash

type Virada = HitBateria[];
const v = (passo: number, som: SomBateria, vel: number): HitBateria => ({ passo, som, vel });
const rufo = (de: number, som: SomBateria, v0: number, v1: number): Virada =>
  passos16(de, 16).map((p, i, l) => v(p, som, v0 + ((v1 - v0) * i) / Math.max(1, l.length - 1)));
const passos16 = (de: number, ate: number) => Array.from({ length: ate - de }, (_, i) => de + i);

type Familia = "suave" | "worship" | "pop" | "funk" | "reggae" | "dembow" | "swing";
const FAMILIA: Record<IdEstilo, Familia> = {
  balada: "suave", baladamod: "suave", baladalenta: "suave", asato: "suave", soul: "suave",
  worship: "worship", gabriela: "worship",
  poprock: "pop", animado: "pop", pretonobranco: "pop", jotaquest: "pop", popmoderno: "pop",
  funk: "funk", mj: "funk", paralamas: "reggae", dembow: "dembow", swing: "swing",
};

/** Viradas de cada família: "pequenas" fecham as frases de 4 compassos (vazio = só segue o groove) e "finais"
 * fecham a base inteira, antes de ela recomeçar com o prato na cabeça. */
const VIRADAS: Record<Familia, { pequenas: Virada[]; finais: Virada[] }> = {
  suave: {
    pequenas: [[], [], [v(15, "snare", 0.5)], [v(14, "snare", 0.4), v(15, "snare", 0.55)], [v(12, "tom", 0.5), v(14, "tom", 0.6)], [v(14, "hihat-open", 0.4)]],
    finais: [
      [v(12, "snare", 0.5), v(13, "snare", 0.55), v(14, "tom", 0.65), v(15, "tom", 0.75)],
      [v(10, "tom", 0.45), v(12, "tom", 0.55), v(14, "tom", 0.65), v(15, "tom", 0.75)],
      [v(14, "snare", 0.5), v(15, "snare", 0.7), v(15, "kick", 0.7)],
    ],
  },
  worship: {
    pequenas: [[], [v(14, "tom", 0.55), v(15, "tom", 0.7)], [v(12, "tom", 0.5), v(14, "tom", 0.6), v(15, "tom", 0.7)], [v(15, "tom", 0.6)]],
    finais: [
      [v(10, "tom", 0.45), v(12, "tom", 0.55), v(13, "tom", 0.6), v(14, "tom", 0.7), v(15, "tom", 0.8)],
      [v(12, "snare", 0.6), v(13, "snare", 0.55), v(14, "tom", 0.75), v(15, "tom", 0.85)],
      [...rufo(8, "tom", 0.4, 0.85).filter((h) => h.passo % 2 === 0 || h.passo > 12)],
    ],
  },
  pop: {
    pequenas: [
      [], [v(14, "snare", 0.6), v(15, "snare", 0.8)],
      [v(12, "snare", 0.7), v(13, "snare", 0.5), v(14, "tom", 0.8), v(15, "tom", 0.9)],
      [v(12, "snare", 0.6), v(14, "snare", 0.7), v(15, "snare", 0.85)],
      [v(10, "snare", 0.5), v(12, "snare", 0.7), v(13, "snare", 0.6), v(14, "tom", 0.75), v(15, "tom", 0.9)],
    ],
    finais: [
      [v(8, "snare", 0.5), v(10, "snare", 0.6), v(12, "snare", 0.75), v(13, "snare", 0.75), v(14, "tom", 0.85), v(15, "tom", 0.95)],
      [v(12, "tom", 0.7), v(13, "tom", 0.75), v(14, "tom", 0.85), v(15, "snare", 1)],
      [...rufo(12, "snare", 0.55, 1), v(12, "kick", 0.8)],
    ],
  },
  funk: {
    pequenas: [[], [v(15, "snare", 0.6)], [v(14, "snare", 0.5), v(15, "snare", 0.7)], [v(13, "snare", 0.4), v(14, "snare", 0.5), v(15, "snare", 0.7)]],
    finais: [
      [v(12, "snare", 0.8), v(13, "snare", 0.4), v(14, "snare", 0.6), v(15, "snare", 0.9)],
      [v(12, "snare", 0.8), v(14, "tom", 0.7), v(15, "tom", 0.85), v(15, "kick", 0.8)],
    ],
  },
  reggae: {
    pequenas: [[], [v(15, "snare", 0.6), v(14, "snare", 0.4)], [v(14, "tom", 0.6), v(15, "tom", 0.7)]],
    finais: [
      [v(12, "snare", 0.6), v(13, "snare", 0.7), v(14, "snare", 0.8), v(15, "snare", 0.9)],
      [v(12, "tom", 0.6), v(13, "tom", 0.65), v(14, "tom", 0.75), v(15, "snare", 0.9)],
    ],
  },
  dembow: {
    pequenas: [[], [v(14, "snare", 0.6), v(15, "snare", 0.7)], [v(13, "snare", 0.5), v(14, "snare", 0.6), v(15, "snare", 0.8)]],
    finais: [[v(12, "snare", 0.6), v(13, "snare", 0.65), v(14, "snare", 0.75), v(15, "snare", 0.9)], [v(14, "snare", 0.7), v(15, "snare", 0.85), v(15, "kick", 0.85)]],
  },
  swing: { pequenas: [], finais: [] },
};

function viradaDoCompasso(c: ContextoPasso): HitBateria[] {
  if (c.metrica !== "4/4" || c.estiloBateria === "swing") return [];
  const ultimaDoCiclo = c.totalBarras >= 2 && c.barra === c.totalBarras - 1;
  const ultimaDaFrase = c.barra % 4 === 3 || c.barra === c.totalBarras - 1;
  if (!ultimaDaFrase) return [];
  const marca = c.barra + c.volta * c.totalBarras;
  if (c.mem.viradaBarra !== marca) {
    c.mem.viradaBarra = marca;
    const lista = ultimaDoCiclo ? VIRADAS[FAMILIA[c.estiloBateria]].finais : VIRADAS[FAMILIA[c.estiloBateria]].pequenas;
    c.mem.virada = lista.length ? Math.floor(rnd() * lista.length) : -1;
  }
  const lista = ultimaDoCiclo ? VIRADAS[FAMILIA[c.estiloBateria]].finais : VIRADAS[FAMILIA[c.estiloBateria]].pequenas;
  return lista[c.mem.virada] ?? [];
}

function bateriaDoPasso(c: ContextoPasso, intens: number): HitBateria[] {
  let hits = c.baseBateria.filter((h) => h.passo === c.passo);
  const virada = viradaDoCompasso(c);
  const inicioVirada = virada.length ? Math.min(...virada.map((h) => h.passo)) : 99;
  if (virada.length && c.passo >= inicioVirada) {
    // A virada substitui o groove nos últimos tempos.
    hits = hits.filter((h) => h.som === "kick" && h.passo < 12 && !virada.some((x) => x.passo === h.passo));
    hits = [...hits, ...virada.filter((h) => h.passo === c.passo)];
  }
  // Prato de ataque na volta do ciclo.
  if (c.passo === 0 && c.barra === 0 && c.volta > 0 && c.estiloBateria !== "swing") hits = [...hits, { passo: 0, som: "crash", vel: 0.6 }];
  // Prato macio na cabeça de cada frase de 4 compassos, nas levadas que crescem.
  else if (c.passo === 0 && c.barra % 4 === 0 && c.barra > 0 && ["worship", "gabriela", "animado", "pretonobranco", "baladamod", "popmoderno"].includes(c.estiloBateria) && c.metrica === "4/4") hits = [...hits, { passo: 0, som: "crash", vel: 0.45 }];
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
    c.mem.compPadrao = sortearPadrao(c.estiloComp, c.mem.compPadrao);
    c.mem.compBarra = marca;
  }
  let hit: HitComp | undefined;
  if (c.varComp > 0 && c.varComp <= DENSIDADES.length) {
    hit = compVariado(c, DENSIDADES[c.varComp - 1]);
  } else if (c.metrica === "4/4" && SEGUE_BATERIA.includes(c.estiloComp)) {
    hit = compDaBateria(c);
  } else if (c.metrica === "4/4") {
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
    else if (hit.vozes) notas = [...new Set(hit.vozes.map((i) => v[Math.min(i, v.length - 1)]))];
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
