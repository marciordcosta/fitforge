import { metronomo, iniciarMetronomo, pararMetronomo } from "./metronomo.svelte";
import { listarGravacoes, salvarGravacao, lerGravacao, renomearGravacao, excluirGravacao, type Gravacao } from "./gravacoesArmazem";

/**
 * Gravador do metrônomo: grava o microfone (você tocando) enquanto o clique corre e guarda no aparelho, para ouvir
 * de volta em laço, sem emenda, como uma base simples. O clique não entra na gravação (use fones). O processamento
 * automático de voz do celular fica desligado, para o instrumento não ser "tratado".
 */

const DURACAO_MAX_S = 600;

export const gravador = $state({
  gravando: false,
  /** Contagem regressiva antes de gravar: quantos tempos faltam (null = sem contagem). */
  contagem: null as number | null,
  tempoS: 0,
  erro: null as string | null,
  gravacoes: [] as Gravacao[],
  /** Gravação tocando em laço agora. */
  tocandoId: null as string | null,
});

let fluxo: MediaStream | null = null;
let gravadorMidia: MediaRecorder | null = null;
let pedacos: Blob[] = [];
let inicioEm = 0;
let relogio: ReturnType<typeof setInterval> | null = null;
let iniciouMetronomo = false;
let bpmDaGravacao = 100;
let temporizadorContagem: ReturnType<typeof setTimeout> | null = null;

export async function carregarGravacoes(): Promise<void> {
  try {
    gravador.gravacoes = await listarGravacoes();
  } catch {
    gravador.erro = "Não foi possível ler as gravações deste aparelho.";
  }
}

function escolherFormato(): string | undefined {
  for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) return t;
  }
  return undefined;
}

export async function iniciarGravacao(): Promise<void> {
  if (gravador.gravando || gravador.contagem !== null) return;
  pararReproducao();
  gravador.erro = null;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch {
    gravador.erro = "Não consegui acessar o microfone. Permita o uso do microfone para o app e tente de novo.";
    return;
  }
  const formato = escolherFormato();
  gravadorMidia = new MediaRecorder(fluxo, formato ? { mimeType: formato } : undefined);
  pedacos = [];
  gravadorMidia.ondataavailable = (e) => {
    if (e.data.size) pedacos.push(e.data);
  };
  gravadorMidia.onstop = () => void finalizar(gravadorMidia?.mimeType || formato || "audio/webm");
  bpmDaGravacao = metronomo.bpm;
  // Contagem regressiva de um compasso (um número por tempo, ao som do clique) antes de começar a gravar.
  iniciouMetronomo = !metronomo.tocando;
  if (iniciouMetronomo) await iniciarMetronomo();
  const tempoMs = 60000 / metronomo.bpm;
  let restante = Math.max(1, metronomo.numerador);
  gravador.contagem = restante;
  const passo = () => {
    restante--;
    if (restante > 0) {
      gravador.contagem = restante;
      temporizadorContagem = setTimeout(passo, tempoMs);
    } else {
      temporizadorContagem = null;
      gravador.contagem = null;
      comecarGravacao();
    }
  };
  temporizadorContagem = setTimeout(passo, tempoMs);
}

function comecarGravacao(): void {
  if (!gravadorMidia) return;
  gravadorMidia.start(1000);
  inicioEm = performance.now();
  gravador.tempoS = 0;
  gravador.gravando = true;
  relogio = setInterval(() => {
    gravador.tempoS = Math.floor((performance.now() - inicioEm) / 1000);
    if (gravador.tempoS >= DURACAO_MAX_S) pararGravacao();
  }, 250);
}

export function pararGravacao(): void {
  // Durante a contagem, parar cancela: nada foi gravado ainda.
  if (gravador.contagem !== null) {
    if (temporizadorContagem) clearTimeout(temporizadorContagem);
    temporizadorContagem = null;
    gravador.contagem = null;
    if (iniciouMetronomo && metronomo.tocando) pararMetronomo();
    iniciouMetronomo = false;
    gravadorMidia = null;
    fluxo?.getTracks().forEach((t) => t.stop());
    fluxo = null;
    return;
  }
  if (!gravador.gravando) return;
  if (relogio) clearInterval(relogio);
  relogio = null;
  gravador.gravando = false;
  if (iniciouMetronomo && metronomo.tocando) pararMetronomo();
  iniciouMetronomo = false;
  if (gravadorMidia && gravadorMidia.state !== "inactive") gravadorMidia.stop();
  fluxo?.getTracks().forEach((t) => t.stop());
  fluxo = null;
}

async function finalizar(tipo: string): Promise<void> {
  const duracaoS = Math.round((performance.now() - inicioEm) / 100) / 10;
  const blob = new Blob(pedacos, { type: tipo });
  pedacos = [];
  gravadorMidia = null;
  if (blob.size === 0 || duracaoS < 0.5) return;
  try {
    const n = gravador.gravacoes.length + 1;
    await salvarGravacao(blob, { nome: `Base ${n}`, bpm: bpmDaGravacao, duracaoS });
    await carregarGravacoes();
  } catch {
    gravador.erro = "Não foi possível guardar a gravação.";
  }
}

// ---------------------------------------------------------------------------------------------
// Reprodução em laço (sem emenda) por Web Audio

let ctxTocar: AudioContext | null = null;
let fonte: AudioBufferSourceNode | null = null;

export async function tocarGravacao(id: string): Promise<void> {
  pararReproducao();
  const blob = await lerGravacao(id);
  if (!blob) return;
  ctxTocar ??= new AudioContext();
  if (ctxTocar.state === "suspended") await ctxTocar.resume();
  try {
    const buffer = await ctxTocar.decodeAudioData(await blob.arrayBuffer());
    fonte = ctxTocar.createBufferSource();
    fonte.buffer = buffer;
    fonte.loop = true;
    fonte.connect(ctxTocar.destination);
    fonte.start();
    gravador.tocandoId = id;
  } catch {
    gravador.erro = "Não foi possível tocar esta gravação.";
  }
}

export function pararReproducao(): void {
  try {
    fonte?.stop();
  } catch {
    /* já parada */
  }
  fonte?.disconnect();
  fonte = null;
  gravador.tocandoId = null;
}

export async function renomearGravacaoLista(id: string, nome: string): Promise<void> {
  await renomearGravacao(id, nome);
  await carregarGravacoes();
}

export async function excluirGravacaoLista(id: string): Promise<void> {
  if (gravador.tocandoId === id) pararReproducao();
  await excluirGravacao(id);
  await carregarGravacoes();
}
