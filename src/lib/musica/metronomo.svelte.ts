/** Metrônomo da aba Música. Um só (módulo único) pra continuar tocando quando você troca de aba/tela; a
 * interface só lê o estado e chama as funções daqui.
 *
 * Tempo: agenda os cliques no relógio do áudio (AudioContext) com uma pequena antecedência, em vez de
 * usar setInterval por batida — assim o andamento não "treme" quando a tela está ocupada. O BPM é de
 * semínima: o denominador do compasso muda a velocidade do clique (x/8 = colcheias, x/2 = mínimas). */

export type SomClique = "clique" | "madeira" | "bipe";

export const BPM_MIN = 20;
export const BPM_MAX = 300;
export const NUMERADOR_MIN = 1;
export const NUMERADOR_MAX = 16;
export const DENOMINADORES = [2, 4, 8, 16] as const;
export const SONS: { valor: SomClique; rotulo: string }[] = [
  { valor: "clique", rotulo: "Clique" },
  { valor: "madeira", rotulo: "Madeira" },
  { valor: "bipe", rotulo: "Bipe" },
];

const CHAVE = "fitforge_musica_metronomo";
const ANTECEDENCIA_S = 0.12;
const PASSO_AGENDADOR_MS = 25;

export const metronomo = $state({
  bpm: 100,
  numerador: 4,
  denominador: 4,
  som: "clique" as SomClique,
  /** 0 a 1. */
  volume: 0.8,
  tocando: false,
  /** Batida que está soando agora (0 = a primeira do compasso); -1 parado. */
  batidaAtual: -1,
});

function limitar(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function carregarPrefs(): void {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return;
    const p = JSON.parse(bruto) as Partial<typeof metronomo>;
    if (typeof p.bpm === "number") metronomo.bpm = limitar(Math.round(p.bpm), BPM_MIN, BPM_MAX);
    if (typeof p.numerador === "number") metronomo.numerador = limitar(Math.round(p.numerador), NUMERADOR_MIN, NUMERADOR_MAX);
    if (typeof p.denominador === "number" && (DENOMINADORES as readonly number[]).includes(p.denominador)) {
      metronomo.denominador = p.denominador;
    }
    if (p.som === "clique" || p.som === "madeira" || p.som === "bipe") metronomo.som = p.som;
    if (typeof p.volume === "number") metronomo.volume = limitar(p.volume, 0, 1);
  } catch {
    // sem armazenamento: usa os padrões
  }
}

function salvarPrefs(): void {
  try {
    const { bpm, numerador, denominador, som, volume } = metronomo;
    localStorage.setItem(CHAVE, JSON.stringify({ bpm, numerador, denominador, som, volume }));
  } catch {
    // só uma conveniência
  }
}

carregarPrefs();

// ---------------- Áudio ----------------

let ctx: AudioContext | null = null;
let ganhoMestre: GainNode | null = null;
let temporizador: ReturnType<typeof setInterval> | null = null;
let proximaBatidaEm = 0;
let proximoIndice = 0;
let travaTela: WakeLockSentinel | null = null;

function garantirAudio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    ganhoMestre = ctx.createGain();
    ganhoMestre.connect(ctx.destination);
  }
  if (ganhoMestre) ganhoMestre.gain.value = metronomo.volume;
  return ctx;
}

/** Um clique no instante `quando` (segundos do relógio do áudio). O primeiro tempo do compasso é mais agudo e forte. */
function tocarClique(quando: number, nivel: 0 | 1 | 2): void {
  const acento = nivel === 2;
  const medio = nivel === 1;
  if (!ctx || !ganhoMestre) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.connect(g);
  g.connect(ganhoMestre);

  let freq: number;
  let duracao: number;
  let pico: number;
  if (metronomo.som === "madeira") {
    osc.type = "triangle";
    freq = acento ? 1200 : medio ? 1000 : 800;
    duracao = 0.05;
    pico = acento ? 1 : medio ? 0.85 : 0.7;
  } else if (metronomo.som === "bipe") {
    osc.type = "sine";
    freq = acento ? 1320 : medio ? 1100 : 880;
    duracao = 0.09;
    pico = acento ? 0.9 : medio ? 0.75 : 0.6;
  } else {
    osc.type = "square";
    freq = acento ? 2000 : medio ? 1700 : 1400;
    duracao = 0.03;
    pico = acento ? 0.7 : medio ? 0.58 : 0.45;
  }
  osc.frequency.setValueAtTime(freq, quando);
  g.gain.setValueAtTime(0.0001, quando);
  g.gain.exponentialRampToValueAtTime(pico, quando + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, quando + duracao);
  osc.start(quando);
  osc.stop(quando + duracao + 0.02);
}

function agendar(): void {
  if (!ctx) return;
  while (proximaBatidaEm < ctx.currentTime + ANTECEDENCIA_S) {
    const indice = proximoIndice % metronomo.numerador;
    // Compassos compostos (6/8, 9/8, 12/8...): o começo de cada grupo de 3 colcheias leva um acento médio.
    const composto = metronomo.denominador === 8 && metronomo.numerador % 3 === 0 && metronomo.numerador >= 6;
    tocarClique(proximaBatidaEm, indice === 0 ? 2 : composto && indice % 3 === 0 ? 1 : 0);
    // A batida na tela acompanha o som (o relógio do áudio é a referência, não o do JS).
    const atrasoMs = Math.max(0, (proximaBatidaEm - ctx.currentTime) * 1000);
    setTimeout(() => {
      if (metronomo.tocando) metronomo.batidaAtual = indice;
    }, atrasoMs);
    // O BPM é de semínima: a batida do compasso dura 4/denominador dela (em x/8 o clique é duas vezes mais
    // rápido que em x/4; em x/2, duas vezes mais lento).
    proximaBatidaEm += (60 / metronomo.bpm) * (4 / metronomo.denominador);
    proximoIndice = (indice + 1) % metronomo.numerador;
  }
}

async function pedirTelaLigada(): Promise<void> {
  try {
    if ("wakeLock" in navigator) travaTela = await navigator.wakeLock.request("screen");
  } catch {
    // sem suporte ou negado: o metrônomo toca do mesmo jeito
  }
}

function soltarTelaLigada(): void {
  void travaTela?.release().catch(() => {});
  travaTela = null;
}

// O Android solta a trava de tela ao ir pro segundo plano; ao voltar com o metrônomo tocando, pede de novo.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && metronomo.tocando && !travaTela) void pedirTelaLigada();
});

export async function iniciarMetronomo(): Promise<void> {
  if (metronomo.tocando) return;
  const c = garantirAudio();
  if (c.state === "suspended") await c.resume();
  metronomo.tocando = true;
  proximoIndice = 0;
  proximaBatidaEm = c.currentTime + 0.06;
  agendar();
  temporizador = setInterval(agendar, PASSO_AGENDADOR_MS);
  void pedirTelaLigada();
}

export function pararMetronomo(): void {
  if (temporizador) clearInterval(temporizador);
  temporizador = null;
  metronomo.tocando = false;
  metronomo.batidaAtual = -1;
  soltarTelaLigada();
}

export function alternarMetronomo(): void {
  if (metronomo.tocando) pararMetronomo();
  else void iniciarMetronomo();
}

// ---------------- Ajustes ----------------

export function definirBpm(valor: number): void {
  if (!Number.isFinite(valor)) return;
  metronomo.bpm = limitar(Math.round(valor), BPM_MIN, BPM_MAX);
  salvarPrefs();
}

export function ajustarBpm(delta: number): void {
  definirBpm(metronomo.bpm + delta);
}

export function definirNumerador(valor: number): void {
  metronomo.numerador = limitar(Math.round(valor), NUMERADOR_MIN, NUMERADOR_MAX);
  // O compasso novo recomeça no primeiro tempo.
  proximoIndice = 0;
  salvarPrefs();
}

export function definirDenominador(valor: number): void {
  if (!(DENOMINADORES as readonly number[]).includes(valor)) return;
  metronomo.denominador = valor;
  salvarPrefs();
}

export function definirSom(valor: SomClique): void {
  metronomo.som = valor;
  salvarPrefs();
}

export function definirVolume(valor: number): void {
  metronomo.volume = limitar(valor, 0, 1);
  if (ganhoMestre) ganhoMestre.gain.value = metronomo.volume;
  salvarPrefs();
}

// ---------------- Toque de andamento ----------------

let toques: number[] = [];

/** Toque de andamento: a média dos intervalos entre os últimos toques vira o BPM. Passou de 2 s sem tocar, recomeça. */
export function tocarAndamento(): void {
  // Cada toque soa um clique na hora (resposta imediata, como se fosse o próprio metrônomo).
  const c = garantirAudio();
  if (c.state === "suspended") void c.resume();
  tocarClique(c.currentTime, 0);
  const agora = performance.now();
  if (toques.length && agora - toques[toques.length - 1] > 2000) toques = [];
  toques.push(agora);
  if (toques.length > 6) toques.shift();
  if (toques.length < 2) return;
  const intervalos: number[] = [];
  for (let i = 1; i < toques.length; i++) intervalos.push(toques[i] - toques[i - 1]);
  const media = intervalos.reduce((a, b) => a + b, 0) / intervalos.length;
  definirBpm(60000 / media);
}
