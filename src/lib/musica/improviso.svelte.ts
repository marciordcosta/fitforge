import { Soundfont, DrumMachine, ElectricPiano, Smolken, SplendidGrandPiano, CacheStorage as CacheSmplr } from "smplr";
import {
  type Acorde,
  type Compasso,
  basePadrao,
  compassoVazio,
  notasAcorde,
  raizBaixo,
  quintaBaixo,
  tercaBaixo,
} from "./harmonia";
import { VARIACOES_BATERIA, AMOSTRA_BATERIA, CAIXAS_POR_COMPASSO, METRICAS, estiloPorId, inicioCaixa, padrao, type FonteSom, type IdEstilo, type Metrica } from "./estilos";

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
  volumes: Volumes;
  variacoes: Record<IdEstilo, number>;
}

export interface Volumes {
  comp: number;
  baixo: number;
  bateria: number;
  metronomo: number;
}
/** Volume de cada instrumento, 0–100 (80 = ganho padrão). O metrônomo começa mudo. */
const VOLUMES_PADRAO: Volumes = { comp: 80, baixo: 80, bateria: 80, metronomo: 0 };
const VARIACOES_PADRAO: Record<IdEstilo, number> = { balada: 0, poprock: 0, funk: 0, samba: 0, swing: 0 };

/** Garante 4 caixas por compasso (formatos antigos tinham só os acordes preenchidos, em lista). */
function normalizarCompasso(c: Compasso): Compasso {
  const v = compassoVazio(CAIXAS_POR_COMPASSO);
  const lista = Array.isArray(c?.acordes) ? c.acordes : [];
  const antigo = lista.every((a) => a !== null) && lista.length < CAIXAS_POR_COMPASSO;
  const posicoes = antigo ? ([[0], [0, 2], [0, 2, 3]][lista.length - 1] ?? [0]) : lista.map((_, i) => i);
  lista.slice(0, CAIXAS_POR_COMPASSO).forEach((a, i) => {
    if (a && typeof a.g === "number") v.acordes[posicoes[i] ?? i] = a;
  });
  return v;
}

function limitarVolume(v: unknown, padrao: number): number {
  const n = Number(v);
  return v !== undefined && v !== null && Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : padrao;
}

function lerPreferencias(): Preferencias {
  const padraoPrefs: Preferencias = { tom: 0, bpm: 100, metrica: "4/4", estilo: "balada", compassos: basePadrao(), volumes: { ...VOLUMES_PADRAO }, variacoes: { ...VARIACOES_PADRAO } };
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Partial<Preferencias> | null;
    if (!p) return padraoPrefs;
    return {
      tom: Number.isInteger(p.tom) ? ((p.tom as number) % 12 + 12) % 12 : 0,
      bpm: Math.min(BPM_MAX_IMPROVISO, Math.max(BPM_MIN_IMPROVISO, Number(p.bpm) || 100)),
      metrica: METRICAS.some((m) => m.id === p.metrica) ? (p.metrica as Metrica) : "4/4",
      estilo: ["balada", "poprock", "funk", "samba", "swing"].includes(p.estilo as string) ? (p.estilo as IdEstilo) : "balada",
      compassos: Array.isArray(p.compassos) && p.compassos.length > 0 ? p.compassos.map(normalizarCompasso) : basePadrao(),
      volumes: {
        comp: limitarVolume(p.volumes?.comp, 80),
        baixo: limitarVolume(p.volumes?.baixo, 80),
        bateria: limitarVolume(p.volumes?.bateria, 80),
        metronomo: limitarVolume(p.volumes?.metronomo, 0),
      },
      variacoes: Object.fromEntries(
        (Object.keys(VARIACOES_PADRAO) as IdEstilo[]).map((id) => {
          const n = Number(p.variacoes?.[id]);
          return [id, Number.isInteger(n) && n >= 0 && n < VARIACOES_BATERIA[id].length ? n : 0];
        }),
      ) as Record<IdEstilo, number>,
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
  volumes: inicial.volumes as Volumes,
  variacoes: inicial.variacoes as Record<IdEstilo, number>,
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
  const { tom, bpm, metrica, estilo, compassos, volumes, variacoes } = improviso;
  localStorage.setItem(CHAVE, JSON.stringify({ tom, bpm, metrica, estilo, compassos, volumes, variacoes }));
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
  salvarImproviso();
}
export function definirVolumeImproviso(canal: keyof Volumes, v: number) {
  improviso.volumes[canal] = limitarVolume(v, 0);
  if (canais) canais[canal].gain.value = improviso.volumes[canal] / 80;
  salvarImproviso();
}
/** Passa para a próxima variação de bateria do estilo atual (volta à primeira depois da última). */
export function proximaVariacaoImproviso() {
  const n = VARIACOES_BATERIA[improviso.estilo].length;
  improviso.variacoes[improviso.estilo] = (improviso.variacoes[improviso.estilo] + 1) % n;
  salvarImproviso();
}
export async function definirEstiloImproviso(e: IdEstilo) {
  improviso.estilo = e;
  salvarImproviso();
  if (improviso.tocando) await prepararInstrumentos();
}

// ---------------------------------------------------------------------------------------------
// Instrumentos gravados (amostras), com cópia local para funcionar offline depois do primeiro download.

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

// Mixer: cada grupo tem seu canal, com um pouco de reverb ("sala") e um compressor geral para colar tudo.
interface Canais {
  comp: GainNode;
  baixo: GainNode;
  bateria: GainNode;
  metronomo: GainNode;
}
let canais: Canais | null = null;

function respostaSala(c: AudioContext, segundos: number, curva: number): AudioBuffer {
  const n = Math.floor(c.sampleRate * segundos);
  const b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, curva);
  }
  return b;
}

function mixer(): Canais {
  if (canais) return canais;
  const c = contexto();
  const geral = c.createGain();
  geral.gain.value = 0.9;
  const compressor = c.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 20;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.01;
  compressor.release.value = 0.2;
  geral.connect(compressor).connect(c.destination);
  const sala = c.createConvolver();
  sala.buffer = respostaSala(c, 1.5, 2.6);
  sala.connect(geral);
  const canal = (envioSala: number) => {
    const g = c.createGain();
    g.connect(geral);
    const envio = c.createGain();
    envio.gain.value = envioSala;
    g.connect(envio).connect(sala);
    return g;
  };
  canais = { comp: canal(0.26), baixo: canal(0.04), bateria: canal(0.12), metronomo: canal(0) };
  for (const k of ["comp", "baixo", "bateria", "metronomo"] as const) canais[k].gain.value = improviso.volumes[k] / 80;
  return canais;
}

const intervalo = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);

function criarFonte(f: FonteSom, destino: GainNode, faixa: "comp" | "baixo"): Instrumento {
  armazenamento ??= new CacheSmplr("fitforge-smplr");
  const c = contexto();
  const notas = faixa === "comp" ? intervalo(53, 70) : intervalo(33, 52);
  switch (f.tipo) {
    case "piano":
      return new SplendidGrandPiano(c, {
        storage: armazenamento,
        destination: destino,
        volume: 105,
        notesToLoad: { notes: notas, velocityRange: [30, 110], fallback: "nearest" },
      }) as unknown as Instrumento;
    case "ep":
      return new ElectricPiano(c, { instrument: f.nome, storage: armazenamento, destination: destino, volume: 105 }) as unknown as Instrumento;
    case "contrabaixo":
      return new Smolken(c, { instrument: "Pizzicato", storage: armazenamento, destination: destino, volume: 115 }) as unknown as Instrumento;
    case "sf":
      return new Soundfont(c, {
        kit: "MusyngKite",
        instrument: f.nome,
        storage: armazenamento,
        destination: destino,
        volume: faixa === "comp" ? 100 : 112,
        notesToLoad: { notes: notas, fallback: "nearest" },
      }) as unknown as Instrumento;
  }
}

function fonte(f: FonteSom, faixa: "comp" | "baixo"): Instrumento {
  const chave = `${faixa}:${JSON.stringify(f)}`;
  let i = instrumentos.get(chave);
  if (!i) {
    i = criarFonte(f, mixer()[faixa], faixa);
    instrumentos.set(chave, i);
  }
  return i;
}

function bateriaKit(): Instrumento {
  let i = instrumentos.get("bateria");
  if (!i) {
    armazenamento ??= new CacheSmplr("fitforge-smplr");
    i = new DrumMachine(contexto(), { instrument: "LM-2", storage: armazenamento, destination: mixer().bateria, volume: 105 }) as unknown as Instrumento;
    instrumentos.set("bateria", i);
  }
  return i;
}

function trio() {
  const e = estiloPorId(improviso.estilo);
  return { comp: fonte(e.comp, "comp"), baixo: fonte(e.baixo, "baixo"), bateria: bateriaKit() };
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

/** Clique do metrônomo (oscilador curto), pelo canal próprio do mixer. */
function clique(tempo: number, acento: boolean) {
  const c = contexto();
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.frequency.value = acento ? 1600 : 1000;
  env.gain.setValueAtTime(0.9, tempo);
  env.gain.exponentialRampToValueAtTime(0.001, tempo + 0.04);
  osc.connect(env).connect(mixer().metronomo);
  osc.start(tempo);
  osc.stop(tempo + 0.05);
}

/** Humanização: atraso e força levemente diferentes a cada nota, para não soar como máquina. */
const atraso = (max: number) => Math.random() * max;
const forca = (v: number, escala: number) => Math.min(127, Math.max(1, Math.round(v * escala * (0.88 + Math.random() * 0.24))));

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

/** Último acorde preenchido antes deste compasso (circular). */
function acordeAnterior(indice: number): Acorde | null {
  const n = improviso.compassos.length;
  for (let k = 1; k <= n; k++) {
    const c = improviso.compassos[(((indice - k) % n) + n) % n];
    for (let s = CAIXAS_POR_COMPASSO - 1; s >= 0; s--) if (c.acordes[s]) return c.acordes[s];
  }
  return null;
}

/** Primeiro acorde preenchido nos compassos seguintes (circular). */
function acordeSeguinte(indice: number): Acorde | null {
  const n = improviso.compassos.length;
  for (let k = 1; k <= n; k++) {
    const c = improviso.compassos[(indice + k) % n];
    for (let s = 0; s < CAIXAS_POR_COMPASSO; s++) if (c.acordes[s]) return c.acordes[s];
  }
  return null;
}

function agendarPasso(tempo: number, duracaoPasso: number) {
  const m = METRICAS.find((x) => x.id === improviso.metrica)!;
  const est = estiloPorId(improviso.estilo);
  const pad = padrao(improviso.estilo, improviso.metrica, improviso.variacoes[improviso.estilo]);
  const total = improviso.compassos.length;
  const indiceCompasso = Math.floor(passoGlobal / m.passos) % total;
  const p = passoGlobal % m.passos;
  const compasso = improviso.compassos[indiceCompasso];
  const proxCompasso = improviso.compassos[(indiceCompasso + 1) % total];

  // Mudanças de acorde que valem neste compasso, ordenadas pelo passo em que realmente entram.
  // Acorde antecipado entra 2 passos (uma colcheia) antes; na caixa 1 isso cai no fim do compasso anterior.
  interface Mudanca {
    eff: number;
    acorde: Acorde;
    barra: number;
    slot: number;
    inicia: boolean;
  }
  const mudancas: Mudanca[] = [];
  compasso.acordes.forEach((a, s) => {
    if (!a) return;
    const base = inicioCaixa(s, improviso.metrica);
    if (a.ant && s === 0) mudancas.push({ eff: 0, acorde: a, barra: indiceCompasso, slot: s, inicia: false });
    else mudancas.push({ eff: Math.max(0, base - (a.ant ? 2 : 0)), acorde: a, barra: indiceCompasso, slot: s, inicia: true });
  });
  const cabeca = proxCompasso.acordes[0];
  if (cabeca?.ant) mudancas.push({ eff: m.passos - 2, acorde: cabeca, barra: (indiceCompasso + 1) % total, slot: 0, inicia: true });
  mudancas.sort((x, y) => x.eff - y.eff);

  let vigente: Mudanca | null = null;
  for (const x of mudancas) if (x.eff <= p) vigente = x;
  const acorde: Acorde | null = vigente?.acorde ?? acordeAnterior(indiceCompasso);
  if (!acorde) return;
  const eInicio = !!vigente && vigente.inicia && vigente.eff === p;
  const seguinte = mudancas.find((x) => x.eff > p);
  const fimAcorde = seguinte ? seguinte.eff : m.passos;
  const proximo: Acorde = seguinte?.acorde ?? acordeSeguinte(indiceCompasso) ?? acorde;
  const ativo = vigente && vigente.barra === indiceCompasso ? vigente.slot : -1;

  const balanco = est.swing && improviso.metrica === "4/4" && p % 4 === 2 ? duracaoPasso * 0.67 : 0;
  const t = tempo + balanco;
  const { comp, baixo, bateria } = trio();

  if (eInicio || p === 0) {
    const volta = Math.floor(passoGlobal / (m.passos * total));
    const barraAtual = eInicio && vigente ? vigente.barra : indiceCompasso;
    const slotAtual = eInicio && vigente ? vigente.slot : ativo;
    agendarEm(tempo, () => {
      improviso.compassoAtual = barraAtual;
      improviso.acordeAtual = slotAtual;
      improviso.volta = volta;
    });
  }

  // Metrônomo: um clique por pulso (6/8 sente em 2), mais agudo no início do compasso. Mudo por padrão.
  const pulsos = improviso.metrica === "6/8" ? [0, 6] : improviso.metrica === "3/4" ? [0, 4, 8] : [0, 4, 8, 12];
  if (improviso.volumes.metronomo > 0 && pulsos.includes(p)) clique(tempo, p === 0);

  for (const h of pad.bateria) {
    if (h.passo === p) bateria.start({ note: AMOSTRA_BATERIA[h.som], time: t + atraso(0.01), velocity: forca(h.vel, 110) });
  }

  let hitComp = pad.comp.find((h) => h.passo === p);
  if (!hitComp && eInicio) hitComp = { passo: p, dur: fimAcorde - p, vel: 0.6 };
  if (hitComp) {
    const dur = Math.max(1, Math.min(hitComp.dur, fimAcorde - p)) * duracaoPasso * 0.95;
    notasAcorde(acorde, improviso.tom).forEach((nota, i) => {
      comp.start({ note: nota, time: t + atraso(0.012) + i * est.arpejo, duration: dur, velocity: forca(hitComp.vel, 100) });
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
    baixo.start({ note: nota, time: t + atraso(0.006), duration: dur, velocity: forca(hitBaixo.vel, 110) });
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
  improviso.compassos.push(compassoVazio(CAIXAS_POR_COMPASSO));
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
  improviso.compassos.splice(i + 1, 0, { acordes: c.acordes.map((a) => (a ? { ...a } : null)) });
  salvarImproviso();
}
export function definirAcordeImproviso(i: number, j: number, a: Acorde | null) {
  const c = improviso.compassos[i];
  if (!c) return;
  const antes = c.acordes[j];
  c.acordes[j] = a ? { ...a, ...(antes?.ant ? { ant: true } : {}) } : null;
  salvarImproviso();
}
export function alternarAnteciparImproviso(i: number, j: number) {
  const a = improviso.compassos[i]?.acordes[j];
  if (!a) return;
  a.ant = !a.ant;
  salvarImproviso();
}
export function limparBaseImproviso() {
  improviso.compassos = [compassoVazio(CAIXAS_POR_COMPASSO)];
  salvarImproviso();
}
