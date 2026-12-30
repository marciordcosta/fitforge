/**
 * Afinador: ouve o microfone e mede a frequência da nota tocada com o método YIN (autocorrelação normalizada com
 * interpolação parabólica), que erra bem menos que um simples pico de espectro em notas graves de violão e guitarra.
 * O processamento do navegador (cancelamento de eco, supressão de ruído e ganho automático) é desligado, porque ele
 * distorce justamente a afinação do som.
 */

export const NOTAS = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

/** Cordas soltas do violão e da guitarra (nota MIDI), da 6ª (mais grave) para a 1ª. */
export const CORDAS = [
  { num: 6, midi: 40 },
  { num: 5, midi: 45 },
  { num: 4, midi: 50 },
  { num: 3, midi: 55 },
  { num: 2, midi: 59 },
  { num: 1, midi: 64 },
];

export type ModoAfinador = "violao" | "cromatico";

export interface Leitura {
  /** Frequência medida, em Hz. */
  hz: number;
  /** Nota MIDI inteira mais próxima (ou a corda mais próxima, no modo violão/guitarra). */
  alvo: number;
  /** Quanto a nota está acima (+) ou abaixo (−) do alvo, em centésimos de semitom. */
  cents: number;
}

const CHAVE = "fitforge_musica_afinador";

export const afinador = $state({
  ouvindo: false,
  erro: null as string | null,
  leitura: null as Leitura | null,
  modo: lerModo(),
  referencia: lerReferencia(),
});


function lerSalvo(): { modo?: unknown; referencia?: unknown } {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? "{}");
  } catch {
    return {};
  }
}
function lerModo(): ModoAfinador {
  return lerSalvo().modo === "cromatico" ? "cromatico" : "violao";
}
function lerReferencia(): number {
  const r = Number(lerSalvo().referencia);
  return Number.isFinite(r) ? Math.min(450, Math.max(430, Math.round(r))) : 440;
}
function salvar() {
  localStorage.setItem(CHAVE, JSON.stringify({ modo: afinador.modo, referencia: afinador.referencia }));
}

export function definirModoAfinador(m: ModoAfinador) {
  afinador.modo = m;
  salvar();
}
export function definirReferenciaAfinador(hz: number) {
  afinador.referencia = Math.min(450, Math.max(430, Math.round(hz)));
  salvar();
}

/** Nota MIDI (fracionária) de uma frequência, dada a referência do lá central (A4). */
export function midiDeHz(hz: number, referencia: number): number {
  return 69 + 12 * Math.log2(hz / referencia);
}
export function hzDeMidi(midi: number, referencia: number): number {
  return referencia * Math.pow(2, (midi - 69) / 12);
}
export function nomeNota(midi: number): string {
  return NOTAS[((midi % 12) + 12) % 12];
}
export function oitavaNota(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

// ---------------------------------------------------------------------------------------------
// Detecção de altura (YIN)

const LIMIAR_YIN = 0.12;
const JANELA = 4096; // amostras comparadas (~85 ms a 48 kHz: pelo menos 6 períodos do mi grave do violão)
const HZ_MIN = 60;
const HZ_MAX = 1500;
const VOLUME_MIN = 0.004; // abaixo disso é silêncio ou ruído de fundo

/** Devolve a frequência e a "clareza" (1 = som bem definido) ou null se não há uma nota clara. */
function yin(buf: Float32Array, sr: number): { hz: number; clareza: number } | null {
  const tauMin = Math.floor(sr / HZ_MAX);
  const tauMax = Math.min(Math.ceil(sr / HZ_MIN), buf.length - JANELA - 1);
  const d = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let s = 0;
    for (let j = 0; j < JANELA; j++) {
      const x = buf[j] - buf[j + tau];
      s += x * x;
    }
    d[tau] = s;
  }
  // Diferença normalizada pela média acumulada (evita escolher o "período zero").
  const c = new Float32Array(tauMax + 2);
  c[0] = 1;
  let soma = 0;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    soma += d[tau];
    c[tau] = soma > 0 ? (d[tau] * tau) / soma : 1;
  }
  let achado = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (c[tau] < LIMIAR_YIN) {
      while (tau + 1 <= tauMax && c[tau + 1] < c[tau]) tau++;
      achado = tau;
      break;
    }
  }
  if (achado < 0) {
    let m = tauMin;
    for (let tau = tauMin; tau <= tauMax; tau++) if (c[tau] < c[m]) m = tau;
    if (c[m] > 0.3) return null;
    achado = m;
  }
  // Interpolação parabólica em torno do mínimo: dá a precisão de uma fração de amostra.
  const a = c[achado - 1];
  const b = c[achado];
  const g = c[achado + 1];
  const den = a - 2 * b + g;
  const desvio = den !== 0 ? (0.5 * (a - g)) / den : 0;
  const tau = achado + Math.max(-1, Math.min(1, desvio));
  return { hz: sr / tau, clareza: 1 - b };
}

// ---------------------------------------------------------------------------------------------
// Captura do microfone

let ctx: AudioContext | null = null;
let fluxo: MediaStream | null = null;
let analisador: AnalyserNode | null = null;
let relogio: ReturnType<typeof setInterval> | null = null;
let travaTela: WakeLockSentinel | null = null;
let historico: number[] = [];
let ultimoValido = 0;

function mediana(v: number[]): number {
  const o = [...v].sort((x, y) => x - y);
  return o[Math.floor(o.length / 2)];
}

function medir() {
  if (!analisador || !ctx) return;
  const tamanho = analisador.fftSize;
  const buf = new Float32Array(tamanho);
  analisador.getFloatTimeDomainData(buf);
  // Volume da janela: sem som, nada de leitura (e nada de gastar conta à toa).
  let soma = 0;
  for (let i = tamanho - JANELA; i < tamanho; i++) soma += buf[i] * buf[i];
  const rms = Math.sqrt(soma / JANELA);
  const agora = performance.now();
  if (rms >= VOLUME_MIN) {
    const r = yin(buf.subarray(tamanho - (JANELA + Math.ceil(ctx.sampleRate / HZ_MIN) + 2)), ctx.sampleRate);
    if (r && r.clareza >= 0.85) {
      // Nota nova (salto de mais de meio tom): esquece o histórico. Dentro da mesma nota, a mediana das últimas leituras
      // segura o número parado.
      const ultimo = historico.length ? historico[historico.length - 1] : null;
      if (ultimo !== null && Math.abs(1200 * Math.log2(r.hz / ultimo)) > 60) historico = [];
      historico.push(r.hz);
      if (historico.length > 5) historico.shift();
      ultimoValido = agora;
      afinador.leitura = montarLeitura(mediana(historico));
      return;
    }
  }
  // Sem nota clara: segura a última leitura por um instante (a corda decai) e depois limpa.
  if (agora - ultimoValido > 700) {
    historico = [];
    afinador.leitura = null;
  }
}

function montarLeitura(hz: number): Leitura {
  const midi = midiDeHz(hz, afinador.referencia);
  let alvo = Math.round(midi);
  if (afinador.modo === "violao") {
    alvo = CORDAS.reduce((melhor, c) => (Math.abs(midi - c.midi) < Math.abs(midi - melhor) ? c.midi : melhor), CORDAS[0].midi);
  }
  return { hz, alvo, cents: (midi - alvo) * 100 };
}

export async function iniciarAfinador(): Promise<void> {
  if (afinador.ouvindo) return;
  afinador.erro = null;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch {
    afinador.erro = "Não consegui acessar o microfone. Permita o uso do microfone para o app e tente de novo.";
    return;
  }
  ctx = new AudioContext();
  if (ctx.state === "suspended") await ctx.resume();
  analisador = ctx.createAnalyser();
  analisador.fftSize = 8192;
  analisador.smoothingTimeConstant = 0;
  ctx.createMediaStreamSource(fluxo).connect(analisador);
  historico = [];
  ultimoValido = 0;
  afinador.leitura = null;
  afinador.ouvindo = true;
  relogio = setInterval(medir, 50);
  try {
    if ("wakeLock" in navigator) travaTela = await navigator.wakeLock.request("screen");
  } catch {
    /* sem suporte ou negado */
  }
}

export function pararAfinador(): void {
  if (relogio) clearInterval(relogio);
  relogio = null;
  fluxo?.getTracks().forEach((t) => t.stop());
  fluxo = null;
  analisador = null;
  void ctx?.close().catch(() => {});
  ctx = null;
  void travaTela?.release().catch(() => {});
  travaTela = null;
  afinador.ouvindo = false;
  afinador.leitura = null;
}
