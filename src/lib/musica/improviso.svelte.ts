import { Soundfont, DrumMachine, CacheStorage as CacheSmplr } from "smplr";
import {
  type Acorde,
  type Compasso,
  basePadrao,
  notasAcorde,
  raizBaixo,
  quintaBaixo,
  tercaBaixo,
} from "./harmonia";
import { METRICAS, estiloPorId, iniciosAcordes, padrao, type IdEstilo, type Metrica } from "./estilos";

/** Improviso: toca uma base (acordes em graus + estilo) em loop, no tom escolhido.
 * O estado é um singleton: a base continua tocando ao trocar de aba. */

export const BPM_MIN_IMPROVISO = 40;
export const BPM_MAX_IMPROVISO = 220;
const CHAVE = "fitforge_musica_improviso";

interface Preferencias {
  tom: number;
  bpm: number;
  metrica: Metrica;
  estilo: IdEstilo;
  compassos: Compasso[];
}

function lerPreferencias(): Preferencias {
  const padraoPrefs: Preferencias = { tom: 0, bpm: 100, metrica: "4/4", estilo: "balada", compassos: basePadrao() };
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Partial<Preferencias> | null;
    if (!p) return padraoPrefs;
    return {
      tom: Number.isInteger(p.tom) ? ((p.tom as number) % 12 + 12) % 12 : 0,
      bpm: Math.min(BPM_MAX_IMPROVISO, Math.max(BPM_MIN_IMPROVISO, Number(p.bpm) || 100)),
      metrica: METRICAS.some((m) => m.id === p.metrica) ? (p.metrica as Metrica) : "4/4",
      estilo: ["balada", "poprock", "funk", "samba", "swing"].includes(p.estilo as string) ? (p.estilo as IdEstilo) : "balada",
      compassos: Array.isArray(p.compassos) && p.compassos.length > 0 ? p.compassos : basePadrao(),
    };
  } catch {
    return padraoPrefs;
  }
}

const inicial = lerPreferencias();

export const improviso = $state({
  tom: inicial.tom,
  bpm: inicial.bpm,
  metrica: inicial.metrica as Metrica,
  estilo: inicial.estilo as IdEstilo,
  compassos: inicial.compassos as Compasso[],
  tocando: false,
  carregando: false,
  erro: null as string | null,
  /** Posição que está soando (para destacar na tela). */
  compassoAtual: -1,
  acordeAtual: -1,
  /** Quantas vezes a base completa já tocou desde o início. */
  volta: 0,
});

export function salvarImproviso() {
  const { tom, bpm, metrica, estilo, compassos } = improviso;
  localStorage.setItem(CHAVE, JSON.stringify({ tom, bpm, metrica, estilo, compassos }));
}

export function definirTomImproviso(t: number) {
  improviso.tom = ((Math.round(t) % 12) + 12) % 12;
  salvarImproviso();
}
export function ajustarTomImproviso(delta: number) {
  definirTomImproviso(improviso.tom + delta);
}
export function definirBpmImproviso(b: number) {
  improviso.bpm = Math.min(BPM_MAX_IMPROVISO, Math.max(BPM_MIN_IMPROVISO, Math.round(b)));
  salvarImproviso();
}
export function definirMetricaImproviso(m: Metrica) {
  improviso.metrica = m;
  // Compassos com acordes demais para a nova métrica ficam só com os que cabem.
  const max = METRICAS.find((x) => x.id === m)!.maxAcordes;
  for (const c of improviso.compassos) if (c.acordes.length > max) c.acordes = c.acordes.slice(0, max);
  salvarImproviso();
}
export async function definirEstiloImproviso(e: IdEstilo) {
  improviso.estilo = e;
  salvarImproviso();
  if (improviso.tocando) await prepararInstrumentos();
}

// ---------------------------------------------------------------------------------------------
// Instrumentos (SoundFont), com cópia local para funcionar offline depois do primeiro download.

interface Instrumento {
  start(e: { note: string | number; velocity?: number; time?: number; duration?: number }): unknown;
  stop(): void;
  ready: Promise<void>;
}

let ctx: AudioContext | null = null;
let armazenamento: InstanceType<typeof CacheSmplr> | null = null;
const instrumentos = new Map<string, Instrumento>();

function contexto(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

function instrumento(chave: string, criar: () => Instrumento): Instrumento {
  let i = instrumentos.get(chave);
  if (!i) {
    i = criar();
    instrumentos.set(chave, i);
  }
  return i;
}

function soundfont(nome: string, volume: number): Instrumento {
  return instrumento(`sf:${nome}`, () => {
    armazenamento ??= new CacheSmplr("fitforge-smplr");
    return new Soundfont(contexto(), { kit: "FluidR3_GM", instrument: nome, storage: armazenamento, volume }) as unknown as Instrumento;
  });
}

function bateriaKit(): Instrumento {
  return instrumento("dm", () => {
    armazenamento ??= new CacheSmplr("fitforge-smplr");
    return new DrumMachine(contexto(), { instrument: "Casio-RZ1", storage: armazenamento, volume: 90 }) as unknown as Instrumento;
  });
}

function trio() {
  const e = estiloPorId(improviso.estilo);
  return { comp: soundfont(e.instrumento, 95), baixo: soundfont(e.baixoInstrumento, 110), bateria: bateriaKit() };
}

async function prepararInstrumentos(): Promise<void> {
  improviso.carregando = true;
  improviso.erro = null;
  try {
    const t = trio();
    await Promise.all([t.comp.ready, t.baixo.ready, t.bateria.ready]);
  } catch {
    improviso.erro = "Não deu para carregar os instrumentos. Conecte à internet na primeira vez para baixá-los.";
    throw new Error("instrumentos");
  } finally {
    improviso.carregando = false;
  }
}

// ---------------------------------------------------------------------------------------------
// Agendador: usa o relógio do AudioContext com antecedência, como no metrônomo.

const ANTECEDENCIA_S = 0.15;
const PASSO_TIMER_MS = 25;

let timer: ReturnType<typeof setInterval> | null = null;
let passoGlobal = 0;
let proximoTempo = 0;
let travaTela: WakeLockSentinel | null = null;
const avisos = new Set<ReturnType<typeof setTimeout>>();

function agendarEm(tempo: number, fn: () => void) {
  const c = contexto();
  const t = setTimeout(
    () => {
      avisos.delete(t);
      fn();
    },
    Math.max(0, (tempo - c.currentTime) * 1000),
  );
  avisos.add(t);
}

function agendarPasso(tempo: number, duracaoPasso: number) {
  const m = METRICAS.find((x) => x.id === improviso.metrica)!;
  const est = estiloPorId(improviso.estilo);
  const pad = padrao(improviso.estilo, improviso.metrica);
  const total = improviso.compassos.length;
  const indiceCompasso = Math.floor(passoGlobal / m.passos) % total;
  const p = passoGlobal % m.passos;
  const compasso = improviso.compassos[indiceCompasso];
  const acordes = compasso.acordes.slice(0, m.maxAcordes);
  if (acordes.length === 0) return;

  const inicios = iniciosAcordes(acordes.length, improviso.metrica);
  let ativo = 0;
  for (let i = 0; i < inicios.length; i++) if (inicios[i] <= p) ativo = i;
  const acorde: Acorde = acordes[ativo];
  const eInicio = inicios.includes(p);
  const fimAcorde = inicios[ativo + 1] ?? m.passos;

  // Próximo acorde (para a nota de aproximação do baixo).
  const proximo: Acorde = acordes[ativo + 1] ?? improviso.compassos[(indiceCompasso + 1) % total].acordes[0] ?? acorde;

  const balanco = est.swing && improviso.metrica === "4/4" && p % 4 === 2 ? duracaoPasso * 0.67 : 0;
  const t = tempo + balanco;
  const { comp, baixo, bateria } = trio();

  if (eInicio) {
    const volta = Math.floor(passoGlobal / (m.passos * total));
    agendarEm(tempo, () => {
      improviso.compassoAtual = indiceCompasso;
      improviso.acordeAtual = ativo;
      improviso.volta = volta;
    });
  }

  for (const h of pad.bateria) {
    if (h.passo === p) bateria.start({ note: h.som, time: t, velocity: Math.round(h.vel * 110) });
  }

  let hitComp = pad.comp.find((h) => h.passo === p);
  if (!hitComp && eInicio) hitComp = { passo: p, dur: fimAcorde - p, vel: 0.6 };
  if (hitComp) {
    const dur = Math.max(1, Math.min(hitComp.dur, fimAcorde - p)) * duracaoPasso * 0.95;
    notasAcorde(acorde, improviso.tom).forEach((nota, i) => {
      comp.start({ note: nota, time: t + i * est.arpejo, duration: dur, velocity: Math.round(hitComp.vel * 100) });
    });
  }

  let hitBaixo = pad.baixo.find((h) => h.passo === p);
  if (eInicio) hitBaixo = { passo: p, nota: "R", dur: hitBaixo?.dur ?? fimAcorde - p, vel: hitBaixo?.vel ?? 0.8 };
  if (hitBaixo) {
    let nota: number;
    switch (hitBaixo.nota) {
      case "5":
        nota = quintaBaixo(acorde, improviso.tom);
        break;
      case "3":
        nota = tercaBaixo(acorde, improviso.tom);
        break;
      case "8":
        nota = raizBaixo(acorde, improviso.tom) + 12;
        break;
      case "A":
        nota = raizBaixo(proximo, improviso.tom) - 1;
        break;
      default:
        nota = raizBaixo(acorde, improviso.tom);
    }
    const dur = Math.max(1, Math.min(hitBaixo.dur, fimAcorde - p)) * duracaoPasso * 0.92;
    baixo.start({ note: nota, time: t, duration: dur, velocity: Math.round(hitBaixo.vel * 110) });
  }
}

function tique() {
  const c = contexto();
  const duracaoPasso = 60 / improviso.bpm / 4; // semicolcheia; o BPM é de semínima
  while (proximoTempo < c.currentTime + ANTECEDENCIA_S) {
    agendarPasso(proximoTempo, duracaoPasso);
    proximoTempo += duracaoPasso;
    passoGlobal++;
  }
}

async function pedirTravaTela() {
  try {
    if ("wakeLock" in navigator) travaTela = await navigator.wakeLock.request("screen");
  } catch {
    /* sem suporte ou negado: segue sem */
  }
}

export async function iniciarImproviso() {
  if (improviso.tocando || improviso.carregando) return;
  try {
    const c = contexto();
    if (c.state === "suspended") await c.resume();
    await prepararInstrumentos();
  } catch {
    return;
  }
  passoGlobal = 0;
  improviso.volta = 0;
  improviso.compassoAtual = -1;
  improviso.acordeAtual = -1;
  proximoTempo = contexto().currentTime + 0.12;
  improviso.tocando = true;
  tique();
  timer = setInterval(tique, PASSO_TIMER_MS);
  void pedirTravaTela();
}

export function pararImproviso() {
  if (timer) clearInterval(timer);
  timer = null;
  for (const t of avisos) clearTimeout(t);
  avisos.clear();
  for (const i of instrumentos.values()) i.stop();
  improviso.tocando = false;
  improviso.compassoAtual = -1;
  improviso.acordeAtual = -1;
  void travaTela?.release().catch(() => {});
  travaTela = null;
}

export function alternarImproviso() {
  if (improviso.tocando) pararImproviso();
  else void iniciarImproviso();
}

// ---------------------------------------------------------------------------------------------
// Edição da base

export function adicionarCompassoImproviso() {
  improviso.compassos.push({ acordes: [{ g: 0, q: "maj" }] });
  salvarImproviso();
}
export function removerCompassoImproviso(i: number) {
  if (improviso.compassos.length <= 1) return;
  improviso.compassos.splice(i, 1);
  salvarImproviso();
}
export function duplicarCompassoImproviso(i: number) {
  const c = improviso.compassos[i];
  if (!c) return;
  improviso.compassos.splice(i + 1, 0, { acordes: c.acordes.map((a) => ({ ...a })) });
  salvarImproviso();
}
export function adicionarAcordeImproviso(i: number, a: Acorde): boolean {
  const max = METRICAS.find((x) => x.id === improviso.metrica)!.maxAcordes;
  const c = improviso.compassos[i];
  if (!c || c.acordes.length >= max) return false;
  c.acordes.push({ ...a });
  salvarImproviso();
  return true;
}
export function removerAcordeImproviso(i: number, j: number) {
  const c = improviso.compassos[i];
  if (!c || c.acordes.length <= 1) return;
  c.acordes.splice(j, 1);
  salvarImproviso();
}
export function limparBaseImproviso() {
  improviso.compassos = [{ acordes: [{ g: 0, q: "maj" }] }];
  salvarImproviso();
}
