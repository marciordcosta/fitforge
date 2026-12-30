import { intervalosAcorde, temSetima, type Acorde, type Qualidade } from "./harmonia";
import type { HitBateria, IdEstilo, Metrica } from "./estilos";

/** Arranjador: decide, passo a passo, o que cada instrumento toca. A bateria toca exatamente a grade; o baixo
 * toca a fundamental em cada bumbo e o piano toca o acorde (com condução de vozes) nos bumbos e, nas levadas
 * picadas, em esboços da caixa. */

export interface Memoria {
  /** Notas do último acorde tocado (referência para ligar o próximo com poucos saltos). */
  voz: number[] | null;
  chaveVoz: string;
  /** Última nota do baixo. */
  baixo: number | null;
}

export function novaMemoria(): Memoria {
  return { voz: null, chaveVoz: "", baixo: null };
}

export interface ContextoPasso {
  estiloComp: IdEstilo;
  estiloBaixo: IdEstilo;
  metrica: Metrica;
  tom: number;
  passo: number; // dentro do compasso
  passosCompasso: number;
  barra: number; // índice do compasso na base
  acorde: Acorde;
  eInicio: boolean;
  fimAcorde: number; // passo em que este acorde termina
  /** Toques de acorde de 3/4 e 6/8 (onde os acordes seguem o bumbo da grade). */
  baseComp: { passo: number; dur: number; vel: number }[];
  /** O que a grade da bateria toca neste compasso. */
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

const mod12 = (n: number) => ((n % 12) + 12) % 12;

// ---------------------------------------------------------------------------------------------
// Vozes do acompanhamento

/** Levadas em que os acordes sustentam em vez de picotar (só entram nos bumbos). */
const SEGUE_LONGO: IdEstilo[] = ["balada", "worship", "swing"];

/** Notas (classes de altura) do voicing: no piano de jazz e nas baladas, sem a raiz (o baixo já faz) e com a nona. */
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
  const centro = ["poprock", "paralamas"].includes(c.estiloComp) ? 58 : c.estiloComp === "worship" ? 60 : c.estiloComp === "funk" ? 62 : 63;
  const v = dispor(classesDoVoicing(c.acorde, c.tom, c.estiloComp), centro, c.mem.voz, 46, 78);
  c.mem.voz = v;
  c.mem.chaveVoz = chave;
  return v;
}

/** Toque de acorde (em passos). */
interface HitComp {
  passo: number;
  dur: number;
  vel: number;
  dir?: "d" | "u";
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
  return { passo: c.passo, dur: longo ? Math.max(2, lugar) : Math.max(1, lugar * 0.8), vel: 0.4 + Math.min(1, aqui) * 0.32, dir: c.passo % 4 === 0 ? "d" : "u" };
}

// ---------------------------------------------------------------------------------------------
// Baixo

const FAIXA_BAIXO: [number, number] = [28, 45];

function notaPerto(classe: number, perto: number): number {
  let melhor = FAIXA_BAIXO[0] + mod12(classe - FAIXA_BAIXO[0]);
  for (let m = melhor; m <= FAIXA_BAIXO[1]; m += 12) if (Math.abs(m - perto) < Math.abs(melhor - perto)) melhor = m;
  return melhor;
}

/** Raiz do acorde (classe de altura). */
function raizDoAcorde(a: Acorde, tom: number): number {
  return mod12(tom + a.g);
}

/** Baixo: só a fundamental do acorde, tocando junto com cada batida do bumbo da bateria. */
function baixoNoBumbo(c: ContextoPasso, intens: number): NotaBaixo | null {
  const p = c.passo;
  const kicks = c.baseBateria.filter((h) => h.som === "kick" && h.passo < c.passosCompasso);
  const aqui = kicks.find((h) => h.passo === p);
  if (!aqui && !c.eInicio) return null;
  const ref = c.mem.baixo ?? 33;
  const nota = Math.min(FAIXA_BAIXO[1], Math.max(FAIXA_BAIXO[0], notaPerto(raizDoAcorde(c.acorde, c.tom), ref < 31 ? 33 : ref)));
  c.mem.baixo = nota;
  const seguinte = kicks.map((h) => h.passo).filter((x) => x > p).sort((a, b) => a - b)[0] ?? c.passosCompasso;
  const curto = ["funk", "poprock", "paralamas"].includes(c.estiloBaixo); // notas mais picadas
  const lugar = Math.min(seguinte, c.fimAcorde) - p;
  const vel = aqui ? 0.6 + Math.min(1, aqui.vel) * 0.32 : 0.8;
  return { nota, dur: Math.max(1, lugar * (curto ? 0.8 : 1)), vel: Math.min(1, vel * intens) };
}

// ---------------------------------------------------------------------------------------------

/** A bateria toca exatamente o que a grade desenha (padrão, variações e finalização): sem viradas, pratos nem notas extras. */
function bateriaDoPasso(c: ContextoPasso, intens: number): HitBateria[] {
  return c.baseBateria.filter((h) => h.passo === c.passo).map((h) => ({ ...h, vel: Math.min(1, h.vel * intens) }));
}

/** Dinâmica: cada frase de 4 compassos cresce um pouco e recomeça mais suave; a primeira volta é mais contida. */
export const intensidade = (barra: number, volta: number) => (0.84 + (barra % 4) * 0.055) * (volta === 0 ? 0.94 : 1);

/** Só a bateria, para quando ainda não há acorde preenchido. */
export function bateriaSemAcorde(baseBateria: HitBateria[], passo: number, barra: number, volta: number): HitBateria[] {
  const intens = intensidade(barra, volta);
  return baseBateria.filter((h) => h.passo === passo).map((h) => ({ ...h, vel: Math.min(1, h.vel * intens) }));
}

export function arranjarPasso(c: ContextoPasso, volta: number): SaidaPasso {
  const intens = intensidade(c.barra, volta);

  const bateria = bateriaDoPasso(c, intens);
  const baixo = baixoNoBumbo(c, intens);

  // Os acordes sempre seguem o bumbo da bateria, em todos os estilos.
  let hit: HitComp | undefined;
  if (c.metrica === "4/4") {
    hit = compDaBateria(c);
  } else {
    const b = c.baseComp.find((h) => h.passo === c.passo);
    if (b) hit = { passo: b.passo, dur: b.dur, vel: b.vel };
  }
  if (!hit && c.eInicio) hit = { passo: c.passo, dur: Math.max(1, c.fimAcorde - c.passo), vel: 0.58 };
  let comp: NotaComp | null = null;
  if (hit) {
    // Acento maior na cabeça do compasso.
    const acento = c.passo === 0 ? 1.06 : 1;
    comp = {
      notas: voicing(c),
      dur: Math.max(1, Math.min(hit.dur, c.fimAcorde - c.passo)),
      vel: Math.min(1, hit.vel * intens * acento),
      dir: hit.dir ?? "d",
    };
  }
  return { bateria, comp, baixo };
}

/** Notas do acorde (com a condução de vozes do piano automático), para o piano editado em grade. */
export function notasDoAcorde(estilo: IdEstilo, tom: number, acorde: Acorde, mem: Memoria): number[] {
  return voicing({ estiloComp: estilo, tom, acorde, mem } as ContextoPasso);
}
