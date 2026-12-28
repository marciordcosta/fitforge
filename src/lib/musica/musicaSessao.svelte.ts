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
  salvarCompassoMusicaExercicio,
  salvarRegistroSerieMusica,
  type MusicaRotina,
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
  /** BPM em que estava quando parou (de onde recomeça se você refizer a série). */
  bpmUltimo: number | null;
}

export interface ItemSessao {
  exercicioId: string;
  nome: string;
  compNum: number;
  compDen: number;
  descansoSeg: number | null;
  series: SerieSessao[];
}

interface Estado {
  rotinaId: string;
  nome: string;
  data: string;
  itens: ItemSessao[];
  ativo: { i: number; j: number } | null;
  /** Exercício que está rodando em sequência (séries + descansos); null = nenhum. */
  sequencia: number | null;
  pausado: boolean;
  /** A série tocando agora não tem tempo-alvo: o relógio só conta pra cima, até você parar. */
  livre: boolean;
  /** Refazendo uma série já feita (toque na linha verde): termina nela, sem seguir pra próxima. */
  avulsa: boolean;
  /** Segundos já tocados na série atual (só atualizado enquanto ela toca). */
  decorridoS: number;
  /** Próxima série a tocar quando o descanso acabar. */
  proxima: { i: number; j: number } | null;
  /** Descanso pausado: quanto ainda faltava (ms). */
  descansoRestanteMs: number | null;
  /** Instante (ms) em que o descanso acaba; null = sem descanso rolando. */
  descansoFimEm: number | null;
  descansoTotalSeg: number;
  /** Relógio da tela (ms), atualizado enquanto a sessão existe. */
  agora: number;
}

let estado = $state<Estado | null>(null);
let tocadoMsAcum = 0;
let inicioTrechoMs = 0;
let restantePausaS: number | null = 0;
/** Série refeita sem tempo-alvo: o que ela já tinha de tempo concluído (o novo tempo livre soma a isso no registro). */
let baseLivreS = 0;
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
  if (estado.ativo) {
    const trecho = estado.pausado ? 0 : estado.agora - inicioTrechoMs;
    estado.decorridoS = Math.floor((tocadoMsAcum + trecho) / 1000);
  }
  if (estado.descansoFimEm != null && estado.agora >= estado.descansoFimEm) {
    estado.descansoFimEm = null;
    tocarAvisoFim();
    // O descanso acabou: a próxima série começa sozinha.
    const p = estado.proxima;
    if (p && !estado.pausado) void tocarSerie(p.i, p.j);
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
      series: e.series.map((s) => ({
        serie: s.serie,
        bpm: s.bpm,
        duracaoSeg: s.duracao_seg,
        feito: false,
        bpmMax: null,
        duracaoReal: null,
        bpmUltimo: null,
      })),
    })),
    ativo: null,
    sequencia: null,
    pausado: false,
    livre: false,
    avulsa: false,
    decorridoS: 0,
    proxima: null,
    descansoRestanteMs: null,
    descansoFimEm: null,
    descansoTotalSeg: 0,
    agora: Date.now(),
  };
  relogio = setInterval(pulso, 500);
}

/** Começa o exercício: as séries tocam em sequência, com o descanso entre elas, até a última. Se já havia séries feitas
 * (você parou no meio), continua da primeira que falta; se estava tudo feito, recomeça do zero. */
export async function iniciarExercicioMusica(i: number): Promise<void> {
  const e = estado;
  if (!e || e.sequencia != null) return;
  const item = e.itens[i];
  if (!item?.series.length) return;
  if (item.series.every((s) => s.feito)) {
    for (const s of item.series) {
      s.feito = false;
      s.bpmMax = null;
      s.duracaoReal = null;
      s.bpmUltimo = null;
    }
  }
  const j = item.series.findIndex((s) => !s.feito);
  e.sequencia = i;
  e.avulsa = false;
  e.pausado = false;
  await tocarSerie(i, j);
}

/** Refaz uma série já feita (toque na linha verde). Se parou no meio, continua de onde parou, só com o tempo que faltava;
 * se já tinha zerado o tempo, recomeça sem tempo-alvo: o relógio conta pra cima e você para quando quiser. */
export async function refazerSerieMusica(i: number, j: number): Promise<void> {
  const e = estado;
  if (!e || e.sequencia != null || !e.itens[i]?.series[j]?.feito) return;
  e.sequencia = i;
  e.avulsa = true;
  e.pausado = false;
  await tocarSerie(i, j);
}

/** Toca a série (i, j) com o BPM, o compasso e a duração dela. */
async function tocarSerie(i: number, j: number): Promise<void> {
  const e = estado;
  if (!e) return;
  const item = e.itens[i];
  const serie = item?.series[j];
  if (!serie) return;
  e.descansoFimEm = null;
  e.descansoRestanteMs = null;
  e.proxima = null;
  // Série já feita: se faltou tempo, retoma só o que faltava; se estava completa, roda livre (sem tempo-alvo).
  const anterior = serie.feito ? (serie.duracaoReal ?? 0) : 0;
  const retomar = serie.feito && anterior < serie.duracaoSeg;
  e.livre = serie.feito && !retomar;
  baseLivreS = e.livre ? anterior : 0;
  e.ativo = { i, j };
  e.decorridoS = retomar ? anterior : 0;
  tocadoMsAcum = retomar ? anterior * 1000 : 0;
  inicioTrechoMs = Date.now();
  const bpmInicial = serie.feito ? (serie.bpmUltimo ?? serie.bpm) : serie.bpm;
  bpmMaxAtual = Math.max(bpmInicial, serie.feito ? (serie.bpmMax ?? 0) : 0);
  await iniciarSerieRotina(
    {
      bpm: bpmInicial,
      numerador: item.compNum,
      denominador: item.compDen,
      duracaoS: e.livre ? null : retomar ? serie.duracaoSeg - anterior : serie.duracaoSeg,
    },
    () => finalizarSerie(true),
  );
}

/** Pausa a série (o metrônomo cala e o tempo congela) ou o descanso. */
export function pausarMusica(): void {
  const e = estado;
  if (!e || e.sequencia == null || e.pausado) return;
  if (e.ativo) {
    const serie = e.itens[e.ativo.i].series[e.ativo.j];
    restantePausaS = e.livre ? null : (metronomo.restanteS ?? serie.duracaoSeg);
    if (metronomo.bpm > bpmMaxAtual) bpmMaxAtual = metronomo.bpm;
    tocadoMsAcum += Date.now() - inicioTrechoMs;
    pararSerieRotina();
    e.pausado = true;
  } else if (e.descansoFimEm != null) {
    e.descansoRestanteMs = Math.max(0, e.descansoFimEm - Date.now());
    e.descansoFimEm = null;
    e.pausado = true;
  }
}

/** Continua de onde pausou (com o BPM que estiver agora). */
export async function continuarMusica(): Promise<void> {
  const e = estado;
  if (!e || !e.pausado) return;
  if (e.ativo) {
    const item = e.itens[e.ativo.i];
    e.pausado = false;
    inicioTrechoMs = Date.now();
    await iniciarSerieRotina(
      { bpm: metronomo.bpm, numerador: item.compNum, denominador: item.compDen, duracaoS: e.livre || restantePausaS == null ? null : Math.max(1, restantePausaS) },
      () => finalizarSerie(true),
    );
  } else if (e.descansoRestanteMs != null) {
    e.descansoFimEm = Date.now() + e.descansoRestanteMs;
    e.descansoRestanteMs = null;
    e.pausado = false;
  }
}

/** Para o exercício: a série em andamento fica registrada com o que foi tocado, e a sequência termina. */
export function pararExercicioMusica(): void {
  const e = estado;
  if (!e || e.sequencia == null) return;
  if (e.ativo) {
    pararSerieRotina();
    finalizarSerie(false);
  }
  e.sequencia = null;
  e.avulsa = false;
  e.pausado = false;
  e.proxima = null;
  e.descansoFimEm = null;
  e.descansoRestanteMs = null;
}

function finalizarSerie(natural: boolean): void {
  const e = estado;
  if (!e?.ativo) return;
  const { i, j } = e.ativo;
  const item = e.itens[i];
  const serie = item.series[j];
  if (metronomo.bpm > bpmMaxAtual) bpmMaxAtual = metronomo.bpm;
  const trechoMs = e.pausado ? 0 : Date.now() - inicioTrechoMs;
  const decorridoS = Math.max(1, Math.round((tocadoMsAcum + trechoMs) / 1000));
  const real = natural ? serie.duracaoSeg : e.livre ? baseLivreS + decorridoS : Math.min(serie.duracaoSeg, decorridoS);
  serie.feito = true;
  serie.bpmMax = bpmMaxAtual;
  serie.duracaoReal = real;
  serie.bpmUltimo = metronomo.bpm;
  e.ativo = null;
  e.pausado = false;
  e.livre = false;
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

  if (!natural || e.sequencia !== i || e.avulsa) {
    e.sequencia = null;
    e.avulsa = false;
    return;
  }
  // Natural: segue pra próxima série do exercício depois do descanso; sem próxima, o exercício terminou.
  if (j + 1 < item.series.length) {
    e.proxima = { i, j: j + 1 };
    const seg = item.descansoSeg ?? 0;
    if (seg > 0) {
      e.descansoTotalSeg = seg;
      e.descansoFimEm = Date.now() + seg * 1000;
    } else {
      void tocarSerie(i, j + 1);
    }
  } else {
    e.sequencia = null;
  }
}

/** Soma ou tira segundos do descanso que está rolando (ou pausado). */
export function ajustarDescansoMusica(deltaSeg: number): void {
  const e = estado;
  if (!e) return;
  if (e.descansoFimEm != null) e.descansoFimEm = Math.max(Date.now(), e.descansoFimEm + deltaSeg * 1000);
  else if (e.descansoRestanteMs != null) e.descansoRestanteMs = Math.max(0, e.descansoRestanteMs + deltaSeg * 1000);
}

/** Muda o descanso do exercício (vale nesta sessão; a rotina salva não muda). */
export function definirDescansoMusica(i: number, seg: number | null): void {
  const item = estado?.itens[i];
  if (item) item.descansoSeg = seg;
}

/** Pula o descanso: a próxima série começa agora. */
export function pularDescanso(): void {
  const e = estado;
  if (!e) return;
  const p = e.proxima;
  e.descansoFimEm = null;
  e.descansoRestanteMs = null;
  e.pausado = false;
  if (p) void tocarSerie(p.i, p.j);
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
    bpmUltimo: null,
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
    series: [{ serie: 1, bpm: BPM_PADRAO_NOVO_EXERCICIO, duracaoSeg: DURACAO_PADRAO_NOVA_SERIE, feito: false, bpmMax: null, duracaoReal: null, bpmUltimo: null }],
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
