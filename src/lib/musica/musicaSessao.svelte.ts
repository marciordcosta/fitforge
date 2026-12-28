import { hojeISO } from "../dates";
import { mostrarToast } from "../toast.svelte";
import {
  metronomo,
  definirNumerador,
  definirDenominador,
  iniciarSerieRotina,
  pararSerieRotina,
  sairDaSessaoRotina,
  tocarAvisoFim,
} from "./metronomo.svelte";
import {
  criarMusicaExercicioAvulso,
  excluirRegistrosSessaoMusica,
  getUltimosRegistrosMusica,
  salvarCompassoMusicaExercicio,
  salvarRegistroSerieMusica,
  type MusicaRotina,
  type UltimoRegistroMusica,
} from "./musicaApi";

/** Sessão ao vivo de uma rotina de música (equivalente ao treino ao vivo): guarda quais séries já foram feitas, qual
 * está tocando e o descanso. Fica num módulo único pra continuar de pé se você trocar de aba/tela no meio. */

export interface SerieSessao {
  serie: number;
  bpm: number;
  duracaoSeg: number;
  feito: boolean;
  /** Maior BPM que o metrônomo chegou nessa série (só preenchido depois de feita). */
  bpmMax: number | null;
  /** Tempo realmente tocado, em segundos. */
  duracaoReal: number | null;
}

export interface ItemSessao {
  exercicioId: string;
  nome: string;
  compNum: number;
  compDen: number;
  descansoSeg: number | null;
  /** Última vez que esse exercício foi feito (BPM mais alto e tempo) — pra saber onde parou. */
  ultimo: UltimoRegistroMusica | null;
  series: SerieSessao[];
}

interface Estado {
  rotinaId: string;
  nome: string;
  data: string;
  itens: ItemSessao[];
  ativo: { i: number; j: number } | null;
  /** Instante (ms) em que o descanso acaba; null = sem descanso rolando. */
  descansoFimEm: number | null;
  descansoTotalSeg: number;
  /** Relógio da tela (ms), atualizado enquanto a sessão existe. */
  agora: number;
}

let estado = $state<Estado | null>(null);
let inicioSerieMs = 0;
let bpmMaxAtual = 0;
let relogio: ReturnType<typeof setInterval> | null = null;
/** Exercícios que já tiveram alguma série registrada nesta sessão (pra descartar sem apagar o resto). */
let exerciciosRegistrados = new Set<string>();
const DURACAO_PADRAO_NOVA_SERIE = 300;
const BPM_PADRAO_NOVO_EXERCICIO = 60;

export const musicaSessao = {
  get atual(): Estado | null {
    return estado;
  },
};

function pulso(): void {
  if (!estado) return;
  estado.agora = Date.now();
  if (estado.ativo && metronomo.bpm > bpmMaxAtual) bpmMaxAtual = metronomo.bpm;
  if (estado.descansoFimEm != null && estado.agora >= estado.descansoFimEm) {
    estado.descansoFimEm = null;
    tocarAvisoFim();
  }
}

export function iniciarSessaoMusica(rotina: MusicaRotina): void {
  if (estado?.rotinaId === rotina.id) return;
  if (estado) encerrarSessaoMusica();
  exerciciosRegistrados = new Set();
  estado = {
    rotinaId: rotina.id,
    nome: rotina.nome,
    data: hojeISO(),
    itens: rotina.exercicios.map((e) => ({
      exercicioId: e.exercicio_id,
      nome: e.exercicio.nome,
      compNum: e.exercicio.compasso_num,
      compDen: e.exercicio.compasso_den,
      descansoSeg: e.descanso_seg,
      ultimo: null,
      series: e.series.map((s) => ({
        serie: s.serie,
        bpm: s.bpm,
        duracaoSeg: s.duracao_seg,
        feito: false,
        bpmMax: null,
        duracaoReal: null,
      })),
    })),
    ativo: null,
    descansoFimEm: null,
    descansoTotalSeg: 0,
    agora: Date.now(),
  };
  relogio = setInterval(pulso, 500);
  // "Onde parei": a última sessão de cada exercício, buscada em segundo plano.
  const ids = rotina.exercicios.map((e) => e.exercicio_id);
  const doId = rotina.id;
  void getUltimosRegistrosMusica(ids)
    .then((mapa) => {
      if (!estado || estado.rotinaId !== doId) return;
      for (const item of estado.itens) item.ultimo = mapa.get(item.exercicioId) ?? null;
    })
    .catch(() => {});
}

/** Toca a série (i, j) com o BPM, o compasso e a duração dela. Só uma série por vez. */
export async function iniciarSerieMusica(i: number, j: number): Promise<void> {
  if (!estado || estado.ativo) return;
  const item = estado.itens[i];
  const serie = item?.series[j];
  if (!serie) return;
  estado.descansoFimEm = null;
  estado.ativo = { i, j };
  inicioSerieMs = Date.now();
  bpmMaxAtual = serie.bpm;
  await iniciarSerieRotina(
    { bpm: serie.bpm, numerador: item.compNum, denominador: item.compDen, duracaoS: serie.duracaoSeg },
    () => finalizarSerie(true),
  );
}

/** Para a série antes do fim: o que foi tocado até aqui fica registrado do mesmo jeito. */
export function pararSerieMusica(): void {
  if (!estado?.ativo) return;
  pararSerieRotina();
  finalizarSerie(false);
}

function finalizarSerie(natural: boolean): void {
  const e = estado;
  if (!e?.ativo) return;
  const { i, j } = e.ativo;
  const item = e.itens[i];
  const serie = item.series[j];
  if (metronomo.bpm > bpmMaxAtual) bpmMaxAtual = metronomo.bpm;
  const real = natural ? serie.duracaoSeg : Math.min(serie.duracaoSeg, Math.max(1, Math.round((Date.now() - inicioSerieMs) / 1000)));
  serie.feito = true;
  serie.bpmMax = bpmMaxAtual;
  serie.duracaoReal = real;
  e.ativo = null;
  if (natural) tocarAvisoFim();

  exerciciosRegistrados.add(item.exercicioId);
  void salvarRegistroSerieMusica({
    rotina_id: e.rotinaId,
    exercicio_id: item.exercicioId,
    data: e.data,
    serie: serie.serie,
    bpm_max: serie.bpmMax,
    duracao_seg: real,
    ordem: i,
  }).catch((err: Error) => mostrarToast(`Não salvou a série: ${err.message}`, 4000));

  // Descanso do exercício (se não foi a última série da rotina).
  const ultimaDaRotina = e.itens.every((it) => it.series.every((s) => s.feito));
  if (!ultimaDaRotina && item.descansoSeg) {
    e.descansoTotalSeg = item.descansoSeg;
    e.descansoFimEm = Date.now() + item.descansoSeg * 1000;
  }
}

export function pularDescanso(): void {
  if (estado) estado.descansoFimEm = null;
}

/** Compasso do exercício: vale na hora (se estiver tocando) e fica salvo pra próxima sessão. */
export function definirCompassoMusica(i: number, num: number, den: number): void {
  if (!estado) return;
  const item = estado.itens[i];
  if (!item) return;
  item.compNum = num;
  item.compDen = den;
  if (estado.ativo?.i === i) {
    definirNumerador(num);
    definirDenominador(den);
  }
  void salvarCompassoMusicaExercicio(item.exercicioId, num, den).catch(() => {});
}

/** Sai da sessão (séries já feitas continuam registradas) e devolve o metrônomo livre ao que era. */
export function encerrarSessaoMusica(): void {
  if (relogio) clearInterval(relogio);
  relogio = null;
  sairDaSessaoRotina();
  estado = null;
}

/** Mais uma série no exercício, só nesta sessão (a rotina salva não muda): copia a última. */
export function adicionarSerieMusica(i: number): void {
  const item = estado?.itens[i];
  if (!item) return;
  const ultima = item.series[item.series.length - 1];
  item.series.push({
    serie: (ultima?.serie ?? 0) + 1,
    bpm: ultima?.bpm ?? BPM_PADRAO_NOVO_EXERCICIO,
    duracaoSeg: ultima?.duracaoSeg ?? DURACAO_PADRAO_NOVA_SERIE,
    feito: false,
    bpmMax: null,
    duracaoReal: null,
  });
}

/** Exercício novo no meio da sessão (só desta sessão). */
export async function adicionarExercicioMusica(nome: string): Promise<void> {
  if (!estado) return;
  const ex = await criarMusicaExercicioAvulso(nome);
  estado?.itens.push({
    exercicioId: ex.id,
    nome: ex.nome,
    compNum: ex.compasso_num,
    compDen: ex.compasso_den,
    descansoSeg: 60,
    ultimo: null,
    series: [{ serie: 1, bpm: BPM_PADRAO_NOVO_EXERCICIO, duracaoSeg: DURACAO_PADRAO_NOVA_SERIE, feito: false, bpmMax: null, duracaoReal: null }],
  });
}

/** Descarta a sessão: para tudo e apaga o que ela registrou. */
export async function descartarSessaoMusica(): Promise<void> {
  const e = estado;
  if (!e) return;
  const ids = [...exerciciosRegistrados];
  const { rotinaId, data } = e;
  encerrarSessaoMusica();
  await excluirRegistrosSessaoMusica(rotinaId, data, ids);
}
