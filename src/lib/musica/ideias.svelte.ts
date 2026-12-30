import { improviso } from "./improviso.svelte";
import { listarGravacoesDoProjeto, salvarGravacao, lerGravacao, renomearGravacao, excluirGravacao, type Gravacao } from "./gravacoesArmazem";

/** Gravador de ideias de um projeto do Improviso: grava o microfone (a base pode estar tocando; use fones) e guarda
 * no aparelho, ligado ao projeto. */

const DURACAO_MAX_S = 600;

export const ideias = $state({
  gravando: false,
  tempoS: 0,
  erro: null as string | null,
  lista: [] as Gravacao[],
  tocandoId: null as string | null,
});

let projeto: string | null = null;
let fluxo: MediaStream | null = null;
let gravadorMidia: MediaRecorder | null = null;
let pedacos: Blob[] = [];
let inicioEm = 0;
let relogio: ReturnType<typeof setInterval> | null = null;
let audio: HTMLAudioElement | null = null;
let urlAudio: string | null = null;

export async function carregarIdeias(projetoId: string | null): Promise<void> {
  if (projeto !== projetoId) {
    pararIdeia();
    pararReproducaoIdeia();
  }
  projeto = projetoId;
  if (!projetoId) {
    ideias.lista = [];
    return;
  }
  try {
    const l = await listarGravacoesDoProjeto(projetoId);
    if (projeto === projetoId) ideias.lista = l;
  } catch {
    ideias.erro = "Não foi possível ler as gravações deste aparelho.";
  }
}

export async function iniciarIdeia(): Promise<void> {
  if (ideias.gravando || !projeto) return;
  pararReproducaoIdeia();
  ideias.erro = null;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch {
    ideias.erro = "Não consegui acessar o microfone. Permita o uso do microfone para o app e tente de novo.";
    return;
  }
  const formato = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
  gravadorMidia = new MediaRecorder(fluxo, formato ? { mimeType: formato } : undefined);
  pedacos = [];
  const dono = projeto;
  gravadorMidia.ondataavailable = (e) => {
    if (e.data.size) pedacos.push(e.data);
  };
  gravadorMidia.onstop = () => void finalizar(dono, gravadorMidia?.mimeType || formato || "audio/webm");
  gravadorMidia.start(1000);
  inicioEm = performance.now();
  ideias.tempoS = 0;
  ideias.gravando = true;
  relogio = setInterval(() => {
    ideias.tempoS = Math.floor((performance.now() - inicioEm) / 1000);
    if (ideias.tempoS >= DURACAO_MAX_S) pararIdeia();
  }, 250);
}

export function pararIdeia(): void {
  if (!ideias.gravando) return;
  if (relogio) clearInterval(relogio);
  relogio = null;
  ideias.gravando = false;
  if (gravadorMidia && gravadorMidia.state !== "inactive") gravadorMidia.stop();
  fluxo?.getTracks().forEach((t) => t.stop());
  fluxo = null;
}

async function finalizar(dono: string | null, tipo: string): Promise<void> {
  const duracaoS = Math.round((performance.now() - inicioEm) / 100) / 10;
  const blob = new Blob(pedacos, { type: tipo });
  pedacos = [];
  gravadorMidia = null;
  if (!dono || blob.size === 0 || duracaoS < 0.5) return;
  try {
    const n = (await listarGravacoesDoProjeto(dono)).length + 1;
    await salvarGravacao(blob, { nome: `Ideia ${n}`, bpm: improviso.bpm, duracaoS, projetoId: dono });
    await carregarIdeias(projeto);
  } catch {
    ideias.erro = "Não foi possível guardar a gravação.";
  }
}

export async function tocarIdeia(id: string): Promise<void> {
  pararReproducaoIdeia();
  const blob = await lerGravacao(id);
  if (!blob) return;
  urlAudio = URL.createObjectURL(blob);
  audio = new Audio(urlAudio);
  audio.onended = () => pararReproducaoIdeia();
  ideias.tocandoId = id;
  try {
    await audio.play();
  } catch {
    ideias.erro = "Não foi possível tocar esta gravação.";
    pararReproducaoIdeia();
  }
}

export function pararReproducaoIdeia(): void {
  audio?.pause();
  audio = null;
  if (urlAudio) URL.revokeObjectURL(urlAudio);
  urlAudio = null;
  ideias.tocandoId = null;
}

export async function renomearIdeia(id: string, nome: string): Promise<void> {
  await renomearGravacao(id, nome);
  await carregarIdeias(projeto);
}

export async function excluirIdeia(id: string): Promise<void> {
  if (ideias.tocandoId === id) pararReproducaoIdeia();
  await excluirGravacao(id);
  await carregarIdeias(projeto);
}
