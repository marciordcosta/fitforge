import { SoundTouch, WebAudioBufferSource, SimpleFilter } from "soundtouchjs";
import { listarAudiosOuvido, lerAudioOuvido, salvarAudioOuvido, excluirAudioOuvido, type AudioOuvido } from "./ouvidoArmazem";

/** Duração máxima do trecho guardado de cada áudio. */
export const TRECHO_MAX_S = 30;
/** Descida no fim do trecho (e subida curta no início) para não haver corte seco. */
export const FADE_SAIDA_S = 2;
export const FADE_ENTRADA_S = 0.15;
const CHAVE_AUTO = "fitforge_musica_ouvido_auto";

/** Treino de ouvido: sorteia um dos áudios importados e o desloca de −4 a +4 semitons
 * (0 = tom original) sem mudar a velocidade. O tom não é mostrado; o olho revela. */

export const SEMITONS_MAX = 4;

interface Sorteio {
  id: string;
  nome: string;
  semitons: number;
}

export const ouvido = $state({
  audios: [] as AudioOuvido[],
  carregou: false,
  sorteio: null as Sorteio | null,
  preparando: false,
  tocando: false,
  erro: null as string | null,
  /** Automático: ao fim do trecho sorteia o próximo. Comum: repete o mesmo trecho. */
  automatico: localStorage.getItem(CHAVE_AUTO) === "1",
});

let ctx: AudioContext | null = null;
let fonte: AudioBufferSourceNode | null = null;
let inicioCtx = 0; // currentTime do contexto quando o trecho começou (o relógio para com o contexto pausado)
let duracaoTrecho = 0;
let vigia: ReturnType<typeof setInterval> | null = null;
let geracao = 0; // invalida preparos antigos quando outro sorteio começa

export async function carregarAudiosOuvido() {
  ouvido.audios = await listarAudiosOuvido();
  ouvido.carregou = true;
}

export async function guardarTrechoOuvido(wav: Blob, nome: string) {
  await salvarAudioOuvido(wav, nome);
  await carregarAudiosOuvido();
}

export async function removerAudioOuvido(id: string) {
  if (ouvido.sorteio?.id === id) pararOuvido();
  await excluirAudioOuvido(id);
  await carregarAudiosOuvido();
}

export function contexto(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

/** Deslocamento de tom em semitons mantendo a duração (SoundTouch). Processa em blocos e cede
 * o fio principal entre eles para a tela não travar em áudios longos. */
async function deslocar(buf: AudioBuffer, semitons: number): Promise<AudioBuffer> {
  const st = new SoundTouch();
  st.pitchSemitones = semitons;
  const filtro = new SimpleFilter(new WebAudioBufferSource(buf), st);
  const saida = contexto().createBuffer(2, buf.length + 16384, buf.sampleRate);
  const esq = saida.getChannelData(0);
  const dir = saida.getChannelData(1);
  const BLOCO = 8192;
  const amostras = new Float32Array(BLOCO * 2);
  let escritos = 0;
  let blocos = 0;
  while (escritos < saida.length) {
    const n = filtro.extract(amostras, Math.min(BLOCO, saida.length - escritos));
    if (n === 0) break;
    for (let i = 0; i < n; i++) {
      esq[escritos + i] = amostras[i * 2];
      dir[escritos + i] = amostras[i * 2 + 1];
    }
    escritos += n;
    if (++blocos % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  // Recorta ao que foi gerado (o fim do filtro pode trazer um rabo de silêncio).
  const util = Math.min(escritos, buf.length);
  const final = contexto().createBuffer(2, Math.max(1, util), buf.sampleRate);
  final.getChannelData(0).set(esq.subarray(0, util));
  final.getChannelData(1).set(dir.subarray(0, util));
  return final;
}

function sortearEntre(audios: AudioOuvido[], evitarId?: string): AudioOuvido {
  const candidatos = audios.length > 1 ? audios.filter((a) => a.id !== evitarId) : audios;
  return candidatos[Math.floor(Math.random() * candidatos.length)];
}

function sortearSemitons(): number {
  return Math.floor(Math.random() * (2 * SEMITONS_MAX + 1)) - SEMITONS_MAX;
}

function pararFonte() {
  pararVigia();
  if (fonte) {
    try {
      fonte.stop();
    } catch {
      /* já parada */
    }
    fonte.disconnect();
    fonte = null;
  }
}

export function pararOuvido() {
  geracao++;
  pararFonte();
  ouvido.tocando = false;
  ouvido.preparando = false;
  ouvido.sorteio = null;
}

/** Sorteia e começa a tocar em loop. Também serve de "Redefinir". */
export async function sortearOuvido() {
  if (ouvido.audios.length === 0 || ouvido.preparando) return;
  const minha = ++geracao;
  ouvido.erro = null;
  pararFonte();
  ouvido.tocando = false;
  const escolhido = sortearEntre(ouvido.audios, ouvido.sorteio?.id);
  const semitons = sortearSemitons();
  ouvido.sorteio = { id: escolhido.id, nome: escolhido.nome, semitons };
  ouvido.preparando = true;
  try {
    const c = contexto();
    if (c.state === "suspended") await c.resume();
    const blob = await lerAudioOuvido(escolhido.id);
    if (!blob) throw new Error("Arquivo não encontrado neste aparelho.");
    const original = await c.decodeAudioData(await blob.arrayBuffer());
    if (minha !== geracao) return;
    const pronto = semitons === 0 ? original : await deslocar(original, semitons);
    if (minha !== geracao) return;
    const no = c.createBufferSource();
    no.buffer = pronto;
    no.loop = !ouvido.automatico;
    no.connect(c.destination);
    no.start();
    fonte = no;
    inicioCtx = c.currentTime;
    duracaoTrecho = pronto.duration;
    ouvido.tocando = true;
    // No automático, passa para o próximo ao terminar o trecho.
    vigia = setInterval(() => {
      if (ouvido.automatico && ctx && ctx.currentTime - inicioCtx >= duracaoTrecho - 0.05) {
        pararVigia();
        void sortearOuvido();
      }
    }, 200);
  } catch (e) {
    if (minha !== geracao) return;
    ouvido.sorteio = null;
    ouvido.erro = (e as Error).message || "Não deu para tocar este áudio.";
  } finally {
    if (minha === geracao) ouvido.preparando = false;
  }
}

export async function alternarOuvido() {
  if (!ctx || !fonte) return;
  if (ctx.state === "running") {
    await ctx.suspend();
    ouvido.tocando = false;
  } else {
    await ctx.resume();
    ouvido.tocando = true;
  }
}

export function definirAutomatico(v: boolean) {
  ouvido.automatico = v;
  localStorage.setItem(CHAVE_AUTO, v ? "1" : "0");
  if (fonte) fonte.loop = !v;
}

function pararVigia() {
  if (vigia) clearInterval(vigia);
  vigia = null;
}

export async function decodificarArquivo(arq: Blob): Promise<AudioBuffer> {
  return contexto().decodeAudioData(await arq.arrayBuffer());
}

/** Recorta [inicio, inicio+duracao] do áudio e devolve como WAV 16 bits. */
export function recortarParaWav(buf: AudioBuffer, inicio: number, duracao: number): Blob {
  const sr = buf.sampleRate;
  const ini = Math.floor(inicio * sr);
  const n = Math.min(buf.length - ini, Math.floor(duracao * sr));
  const canais = Math.min(2, buf.numberOfChannels);
  const fadeOut = Math.max(1, Math.min(FADE_SAIDA_S * sr, n / 2));
  const fadeIn = Math.max(1, Math.min(FADE_ENTRADA_S * sr, n / 4));
  const dados = new DataView(new ArrayBuffer(44 + n * canais * 2));
  const txt = (o: number, t: string) => [...t].forEach((c, i) => dados.setUint8(o + i, c.charCodeAt(0)));
  txt(0, "RIFF");
  dados.setUint32(4, 36 + n * canais * 2, true);
  txt(8, "WAVEfmt ");
  dados.setUint32(16, 16, true);
  dados.setUint16(20, 1, true);
  dados.setUint16(22, canais, true);
  dados.setUint32(24, sr, true);
  dados.setUint32(28, sr * canais * 2, true);
  dados.setUint16(32, canais * 2, true);
  dados.setUint16(34, 16, true);
  txt(36, "data");
  dados.setUint32(40, n * canais * 2, true);
  const dc = Array.from({ length: canais }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < canais; c++) {
      const ganho = Math.min(1, i / fadeIn, (n - 1 - i) / fadeOut);
      const v = Math.max(-1, Math.min(1, dc[c][ini + i] * ganho));
      dados.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([dados], { type: "audio/wav" });
}
