import type { ClasseVolumeSemanal, MarcadorExercicio } from "./treinoApi";
import { chaveSemana, parseISODate, somarDias } from "./dates";
import { calcularProgressaoMusculo, type StatusProgressao } from "./progressaoMusculo";
import { classificarTendencia, leituraVolumeSessao, pontosParaTendencia, variacaoExercicio, type LeituraVolume, type TendenciaStatus } from "./tendenciaExercicio";

/** Monta o modelo do relatório de decisão do Treino (aba Realizado → PDF): tudo que decide "mudo o
 * foco? aumento ou diminuo séries? ajusto exercícios?" num período escolhido. Só cálculo — a tela
 * levanta os dados e relatorioPdf.ts desenha. Sem esforço percebido (RIR/RPE) nem sono: o app não
 * tem, e o relatório avisa que "estagnado" pode ser falta de intensidade. */

export interface EntradaRelatorio {
  inicio: string;
  fim: string;
  geradoEm: string;
  musculos: { id: string; nome: string; grupo: string | null }[];
  /** Volume realizado ponderado (séries equivalentes) por dia e músculo, já no período. */
  volume: { data: string; musculoId: string; series: number }[];
  /** Planejado semanal (ponderado) por músculo. */
  metaSemanal: Map<string, number>;
  /** Distribuição semanal planejada (todas as rotinas somadas), nas três leituras da tela de Distribuição:
   * total (bruto), ponderado e acumulado (ponderado descontado pela posição na rotina). */
  planejadoSemanal: { id: string; total: number; ponderado: number; acumulado: number }[];
  /** Grade da Distribuição Semanal: uma coluna por dia (seg a dom) com a rotina do dia e as séries
   * ponderadas planejadas por músculo naquele dia. */
  gradeSemanal: { dias: { rotulo: string; rotina: string | null }[]; porMusculo: Map<string, number[]>; porMusculoPond?: Map<string, number[]> };
  /** Rotinas atuais (plano de hoje), já ordenadas por dia da semana. */
  rotinas: RotinaRelatorio[];
  /** Vezes que cada rotina foi feita no período contra as vezes que o dia dela ocorreu (null = rotina sem dia fixo). */
  consistencia: ConsistenciaRotinaRelatorio[];
  classificar: (musculoId: string, seriesSemana: number) => ClasseVolumeSemanal;
  /** Janela de séries/semana própria de cada músculo (Músculos > Detalhe): é ela que define abaixo/dentro/acima. */
  janela: (musculoId: string) => { min: number; max: number };
  exercicios: {
    id: string;
    nome: string;
    musculoPrincipalId: string | null;
    contribuicoes: { musculoId: string; peso: number }[];
    /** Séries planejadas (somadas nas rotinas) — base do ponderamento no músculo. */
    series: number;
    pontos: { data: string; melhor1rm: number; volumeTotal?: number; numSeries?: number }[];
    marcadores: MarcadorExercicio[];
  }[];
  /** % do volume planejado de cada músculo que cai no bloco C (fim do treino); null se a fadiga está desligada. */
  fimDoTreino: Map<string, number> | null;
  sessoes: { realizadas: number; planejadasPorSemana: number };
  /** Meta média de calorias do período, só informativo (null = sem dados da dieta). */
  calorias: { diasPeriodo: number; metaMediaKcal: number | null } | null;
  peso: {
    pontos: { data: string; peso: number }[];
    mediaMovel: { data: string; peso: number }[];
    meta: Map<string, number | null>;
  };
}

export type CurvaABC = "A" | "B" | "C";

/** Curva ABC relativa à média: o volume de cada músculo contra a média dos músculos treinados (volume
 * total ÷ nº de músculos com volume). A = 125% da média ou mais (prioridade), B = de 60% a 125%,
 * C = abaixo de 60% (secundário). Funciona mesmo quando o volume é parecido entre vários músculos,
 * onde uma regra de Pareto (acumulado) deixaria quase todos em A. */
export const CORTE_CURVA_A = 1.25;
export const CORTE_CURVA_B = 0.6;

export function curvaPorRazaoDaMedia(razao: number): CurvaABC {
  if (razao >= CORTE_CURVA_A) return "A";
  if (razao >= CORTE_CURVA_B) return "B";
  return "C";
}

/** Limites de séries TOTAIS (sem ponderar) de um músculo num mesmo dia: acima de 8 pede atenção, acima de 10
 * passa do que cabe num dia (fracionar). O mínimo do dia é o MENOR entre 5 e a metade do máximo semanal da
 * janela do músculo, arredondada pra baixo (máximo 9 → 4; máximo 6 → 3): um dia abaixo disso rende pouco. O
 * volume da SEMANA não tem número fixo: cada músculo usa a janela dele. */
const LIMITE_DIA_ATENCAO = 8;
const LIMITE_DIA_MAXIMO = 10;
const MINIMO_DIA = 5;
/** Piso do ideal de séries PONDERADAS por sessão (o teto é LIMITE_DIA_ATENCAO). */
const IDEAL_POND_MIN = 4;

export interface LinhaMusculoRelatorio {
  id: string;
  nome: string;
  grupo: string | null;
  mediaSemanal: number;
  planejado: number;
  /** Distribuição semanal planejada do músculo (todas as rotinas): total bruto, ponderado e acumulado. */
  planTotal: number;
  planPond: number;
  planAcum: number;
  /** Realizado contra o planejado ponderado, em % (null sem planejado). */
  deltaPct: number | null;
  /** % do volume total semanal realizado (todos os músculos). */
  pctTotal: number;
  /** Curva ABC do volume realizado (null sem volume). */
  curva: CurvaABC | null;
  /** Curva ABC do volume planejado (prioridade pretendida). */
  curvaPlanejada: CurvaABC | null;
  classe: ClasseVolumeSemanal;
  frequenciaSemanal: number;
  porSemana: number[];
  progressao: StatusProgressao | null;
  /** O status Progredindo veio do volume da sessão (o 1RM estava parado). */
  progressaoPorVolume: boolean;
  variacaoPct: number | null;
  fimDoTreinoPct: number | null;
  acao: string;
  prioridade: number;
}

/** Músculo em que o plano atual (rotinas de hoje) diverge do que foi executado em média no período. */
export interface AjusteRotinaRelatorio {
  nome: string;
  executado: number;
  plano: number;
  /** plano - executado (séries ponderadas por semana). */
  diferenca: number;
  classeExecutado: ClasseVolumeSemanal;
  classePlano: ClasseVolumeSemanal;
  progressao: StatusProgressao | null;
  /** O que a diferença significa: vantagem, risco, ou se já resolve uma pendência. */
  leitura: string;
}

/** Rotina como está agora (plano atual): os músculos que ela trabalha, como no card da rotina. */
export interface RotinaRelatorio {
  nome: string;
  /** Dia da semana por extenso curto (Seg, Ter...) ou null se a rotina não tem dia fixo. */
  dia: string | null;
  totalSeries: number;
  numExercicios: number;
  /** Músculos que a rotina trabalha, do maior pro menor volume ponderado: séries totais (1 por músculo
   * tocado), ponderadas e acumuladas (null com a fadiga desligada, quando seria igual à ponderada). */
  musculos: { nome: string; total: number; pond: number; acum: number | null }[];
  /** Exercícios do dia, na ordem do treino, com o número de séries de cada um. */
  exercicios: { nome: string; series: number }[];
}

export interface ConsistenciaRotinaRelatorio {
  nome: string;
  dia: string | null;
  feitas: number;
  esperadas: number | null;
}

export interface LinhaGradeRelatorio {
  nome: string;
  grupo: string | null;
  porDia: number[];
  /** Séries PONDERADAS por dia (a leitura principal do volume por sessão; porDia são as totais). */
  pondDia: number[];
  /** Aviso por dia (mesma ordem de porDia): "max" = acima de 10 séries (fracionar), "atencao" = de 8 a 10 ou
   * abaixo do mínimo do músculo, null = ok. */
  avisosDia: ("max" | "atencao" | null)[];
  /** Sugestões por dia, já em texto (vazio = nenhuma). */
  observacao: string;
  total: number;
  classe: ClasseVolumeSemanal;
}

export interface LinhaExercicioRelatorio {
  nome: string;
  musculo: string;
  sessoes: number;
  /** Sessões que contam na leitura (depois de reinícios/pausas). */
  sessoesValidas: number;
  rmInicio: number | null;
  rmFim: number | null;
  variacaoPct: number | null;
  status: TendenciaStatus | null;
  /** O status Progredindo veio do volume da sessão (o 1RM estava parado). */
  statusPorVolume: boolean;
  /** Volume da sessão (repetições x carga) na configuração atual de séries. */
  volume: LeituraVolume | null;
  ultima: string | null;
}

export interface ModeloRelatorio {
  inicio: string;
  fim: string;
  geradoEm: string;
  /** Colunas de semana. `dias` = quantos dias da semana (terça a segunda) caem dentro do período; menos de 7 = semana parcial. */
  semanas: { chave: string; rotulo: string; dias: number }[];
  semanasComTreino: number;
  sessoes: { realizadas: number; planejadas: number };
  calorias: EntradaRelatorio["calorias"];
  peso: {
    inicio: number | null;
    fim: number | null;
    variacaoKg: number | null;
    kgPorSemana: number | null;
    metaFim: number | null;
    pontos: { data: string; peso: number }[];
    mediaMovel: { data: string; peso: number }[];
    meta: { data: string; valor: number }[];
  };
  musculos: LinhaMusculoRelatorio[];
  /** Distribuição Semanal (grade da aba Planejado): séries ponderadas planejadas por dia e músculo. */
  grade: { dias: { rotulo: string; rotina: string | null }[]; linhas: LinhaGradeRelatorio[] };
  /** Rotinas atuais (plano de hoje). */
  rotinas: RotinaRelatorio[];
  consistencia: ConsistenciaRotinaRelatorio[];
  /** Diferenças entre o plano atual e o executado, por músculo (só as que divergem). */
  ajustesPlano: AjusteRotinaRelatorio[];
  decisoes: string[];
  exercicios: LinhaExercicioRelatorio[];
  alertas: string[];
  grupos: { nome: string; mediaSemanal: number; pctTotal: number; planejado: number }[];
  marcadores: { data: string; exercicio: string; tipo: string; observacao: string }[];
}

export const NOME_CLASSE: Record<ClasseVolumeSemanal, string> = {
  insuficiente: "Abaixo",
  manutencao: "Manutenção",
  moderado: "Moderado",
  prioridade: "Prioridade",
  foco: "Foco",
};

export const NOME_PROGRESSAO: Record<StatusProgressao, string> = {
  subindo: "Progredindo",
  estavel: "Estagnado",
  caindo: "Regredindo",
  analise: "Em análise",
};

/** Cruza volume x tendência (mesma lógica dos avisos da tela de distribuição) numa ação e numa
 * prioridade (maior = olhar primeiro). */
export function acaoSugerida(classe: ClasseVolumeSemanal, status: StatusProgressao | null): { texto: string; prioridade: number } {
  if (status == null || status === "analise") return { texto: "Dados insuficientes: manter e reavaliar", prioridade: 1 };
  if (classe === "insuficiente") {
    return status === "subindo"
      ? { texto: "Abaixo da janela, mas respondendo: subir um pouco as séries", prioridade: 3 }
      : { texto: "Aumentar séries (abaixo da janela)", prioridade: 5 };
  }
  if (classe === "manutencao" || classe === "moderado" || classe === "prioridade") {
    if (status === "subindo") return { texto: "Manter", prioridade: 0 };
    if (status === "estavel") return { texto: "Testar mais séries", prioridade: 4 };
    return { texto: "Regredindo dentro da janela: revisar exercícios e recuperação", prioridade: 4 };
  }
  // acima da janela
  if (status === "subindo") return { texto: "Manter, mas monitorar (acima da janela)", prioridade: 1 };
  if (status === "estavel") return { texto: "Sem resposta acima da janela: variar exercício/ordem ou reduzir", prioridade: 4 };
  return { texto: "Acima da janela e regredindo: considerar reduzir séries e checar recuperação", prioridade: 5 };
}

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}

function rotuloSemana(chave: string): string {
  const d = parseISODate(chave);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function montarRelatorio(e: EntradaRelatorio): ModeloRelatorio {
  // ---- semanas do período (início = terça, mesma convenção do app) ----
  const semanasChaves: string[] = [];
  /** Dias de cada semana (terça a segunda) que ficam DENTRO do período: as pontas costumam ser parciais. */
  const diasNaSemana = new Map<string, number>();
  for (let d = e.inicio; d <= e.fim; d = somarDias(d, 1)) {
    const k = chaveSemana(parseISODate(d));
    if (!semanasChaves.includes(k)) semanasChaves.push(k);
    diasNaSemana.set(k, (diasNaSemana.get(k) ?? 0) + 1);
  }

  const volumePorMusculoSemana = new Map<string, Map<string, number>>();
  const diasPorMusculoSemana = new Map<string, Map<string, Set<string>>>();
  const semanasComVolume = new Set<string>();
  for (const l of e.volume) {
    if (l.data < e.inicio || l.data > e.fim) continue;
    const sem = chaveSemana(parseISODate(l.data));
    semanasComVolume.add(sem);
    const m = volumePorMusculoSemana.get(l.musculoId) ?? new Map<string, number>();
    m.set(sem, (m.get(sem) ?? 0) + Number(l.series));
    volumePorMusculoSemana.set(l.musculoId, m);
    // Frequência conta o dia em que o músculo foi tocado por alguma série (séries totais, sem ponderar):
    // 3 de supino num dia e 3 de tríceps em outro = 2 dias pro tríceps.
    if (Number(l.series) > 0) {
      const dm = diasPorMusculoSemana.get(l.musculoId) ?? new Map<string, Set<string>>();
      const ds = dm.get(sem) ?? new Set<string>();
      ds.add(l.data);
      dm.set(sem, ds);
      diasPorMusculoSemana.set(l.musculoId, dm);
    }
  }
  const semanasComTreino = semanasComVolume.size;
  // Colunas: do primeiro ao último ffim de semana com treino (semanas parciais vazias nas pontas do
  // período não viram uma coluna "zerada" enganosa; semanas puladas no meio continuam aparecendo).
  const comVolume = semanasChaves.map((k) => semanasComVolume.has(k));
  const primeira = comVolume.indexOf(true);
  const ultima = comVolume.lastIndexOf(true);
  const chavesColunas = primeira >= 0 ? semanasChaves.slice(primeira, ultima + 1) : semanasChaves;
  const semanas = chavesColunas.map((chave) => {
    const dias = diasNaSemana.get(chave) ?? 7;
    return { chave, rotulo: dias < 7 ? `${rotuloSemana(chave)} (${dias}d)` : rotuloSemana(chave), dias };
  });
  // Semanas equivalentes: só as semanas COM treino entram (semana parada fica de fora), e cada uma pesa pelos
  // dias que tem dentro do período (uma semana com 1 dia no período vale 1/7). Assim uma ponta parcial não
  // infla o divisor: 38 séries ponderadas em 4 semanas equivalentes = 9,5 por semana.
  const divisor = Math.max(
    Array.from(semanasComVolume).reduce((acc, k) => acc + (diasNaSemana.get(k) ?? 7) / 7, 0),
    1 / 7,
  );

  const nomeMusculo = new Map(e.musculos.map((m) => [m.id, m.nome]));

  // ---- por exercício: pontos do período, já com marcadores/pausa (sem a janela de hoje) ----
  const pontosDoPeriodo = <T extends { data: string }>(pts: T[]) => pts.filter((p) => p.data >= e.inicio && p.data <= e.fim);
  const validosPorExercicio = new Map(
    e.exercicios.map((x) => [x.id, pontosParaTendencia(pontosDoPeriodo(x.pontos), x.marcadores, { semJanela: true })]),
  );

  // Volume da sessão (repetições x carga) por exercício, só entre sessões com o mesmo número de séries.
  const volumePorExercicio = new Map(e.exercicios.map((x) => [x.id, leituraVolumeSessao(validosPorExercicio.get(x.id) ?? [])]));
  /** Status do exercício: o do 1RM, mas "Progredindo (volume)" quando o 1RM está parado/sem leitura e o volume da
   * sessão (mesmo número de séries) subiu. Nunca sobrepõe um Regredindo. */
  const statusDoExercicio = (id: string, validos: { data: string; melhor1rm: number }[]): { status: TendenciaStatus | null; porVolume: boolean } => {
    const base = classificarTendencia(validos);
    if (volumePorExercicio.get(id)?.status === "ganho" && (base === "estavel" || base === "analise" || base === null)) return { status: "subindo", porVolume: true };
    return { status: base, porVolume: false };
  };

  const planPorMusculo = new Map(e.planejadoSemanal.map((l) => [l.id, l]));

  // ---- por músculo ----
  const linhas: LinhaMusculoRelatorio[] = [];
  for (const m of e.musculos) {
    const porSem = volumePorMusculoSemana.get(m.id);
    const total = porSem ? Array.from(porSem.values()).reduce((a, v) => a + v, 0) : 0;
    const planejado = e.metaSemanal.get(m.id) ?? 0;
    const plan = planPorMusculo.get(m.id);
    if (total <= 0 && planejado <= 0) continue;
    const media = total / divisor;
    const mediaArred = Math.round(media * 2) / 2;
    const classe = e.classificar(m.id, mediaArred);

    const dm = diasPorMusculoSemana.get(m.id);
    const freq = dm ? Array.from(dm.values()).reduce((a, s) => a + s.size, 0) / divisor : 0;

    const itens = e.exercicios
      .map((x) => ({ x, c: x.contribuicoes.find((c) => c.musculoId === m.id) }))
      .filter((p) => p.c)
      .map(({ x, c }) => ({ nome: x.nome, peso: x.series * (c?.peso ?? 0), pontos: validosPorExercicio.get(x.id) ?? [] }));
    const prog = itens.length ? calcularProgressaoMusculo(itens) : null;
    let status = prog?.status ?? null;
    let variacaoMusculo = prog?.variacao != null ? Math.round(prog.variacao * 1000) / 10 : null;
    let porVolume = false;
    // Volume da sessão do músculo: média das variações dos exercícios dele (que têm leitura), pesada por
    // séries x contribuição. Só melhora um 1RM parado ou sem leitura; nunca sobrepõe Regredindo.
    let somaPeso = 0;
    let somaVar = 0;
    for (const x of e.exercicios) {
      const cn = x.contribuicoes.find((q) => q.musculoId === m.id);
      const vv = volumePorExercicio.get(x.id)?.variacao;
      if (!cn || vv == null) continue;
      const w = x.series * cn.peso;
      somaPeso += w;
      somaVar += w * vv;
    }
    if (somaPeso > 0 && somaVar / somaPeso > 0.02 && (status === "estavel" || status === "analise" || status === null)) {
      status = "subindo";
      porVolume = true;
      variacaoMusculo = Math.round((somaVar / somaPeso) * 1000) / 10;
    }
    const { texto, prioridade } = acaoSugerida(classe, status);

    linhas.push({
      id: m.id,
      nome: m.nome,
      grupo: m.grupo,
      mediaSemanal: r1(media),
      planejado: r1(planejado),
      planTotal: r1(plan?.total ?? 0),
      planPond: r1(plan?.ponderado ?? 0),
      planAcum: r1(plan?.acumulado ?? 0),
      deltaPct: (plan?.ponderado ?? 0) > 0 ? Math.round(((media - (plan?.ponderado ?? 0)) / (plan?.ponderado ?? 1)) * 100) : null,
      pctTotal: 0,
      curva: null,
      curvaPlanejada: null,
      classe,
      frequenciaSemanal: r1(freq),
      porSemana: chavesColunas.map((k) => r1(porSem?.get(k) ?? 0)),
      progressao: status,
      progressaoPorVolume: porVolume,
      variacaoPct: variacaoMusculo,
      fimDoTreinoPct: e.fimDoTreino?.get(m.id) != null ? Math.round((e.fimDoTreino.get(m.id) ?? 0) * 100) : null,
      acao: texto,
      prioridade,
    });
  }
  linhas.sort((a, b) => b.mediaSemanal - a.mediaSemanal);

  // ---- curva ABC relativa à média (volume realizado) e a mesma conta sobre o planejado ----
  const musculosComVolume = linhas.filter((l) => l.mediaSemanal > 0);
  const totalReal = musculosComVolume.reduce((a, l) => a + l.mediaSemanal, 0);
  const mediaReal = musculosComVolume.length ? totalReal / musculosComVolume.length : 0;
  for (const l of musculosComVolume) {
    l.curva = curvaPorRazaoDaMedia(l.mediaSemanal / mediaReal);
    l.pctTotal = Math.round((l.mediaSemanal / totalReal) * 100);
  }
  const comPlano = linhas.filter((l) => l.planejado > 0);
  const mediaPlano = comPlano.length ? comPlano.reduce((a, l) => a + l.planejado, 0) / comPlano.length : 0;
  for (const l of comPlano) l.curvaPlanejada = curvaPorRazaoDaMedia(l.planejado / mediaPlano);

  // ---- grade da distribuição semanal (planejado, por dia) ----
  const grupoPorMusculo = new Map(e.musculos.map((m) => [m.id, m.grupo]));
  const linhasGrade: LinhaGradeRelatorio[] = [];
  for (const [id, porDia] of e.gradeSemanal.porMusculo) {
    // Dias: séries TOTAIS (1 por músculo tocado) e PONDERADAS (x peso de contribuição); o total da semana é o ponderado.
    const total = planPorMusculo.get(id)?.ponderado ?? 0;
    if (total <= 0) continue;
    const pondDia = e.gradeSemanal.porMusculoPond?.get(id) ?? porDia;
    const janelaMusculo = e.janela(id);
    // Lente principal = ponderadas por sessão (ideal 4 a 8). Lente de apoio = totais (5 a 10): pesa quando as
    // ponderadas ficam abaixo do ideal. Dia fraco (abaixo do mínimo) só vira aviso se OUTRO dia passa do ideal.
    const minimoDia = Math.min(MINIMO_DIA, Math.floor(janelaMusculo.max / 2));
    const passaDoIdeal = (i: number) => pondDia[i] > LIMITE_DIA_ATENCAO || porDia[i] > LIMITE_DIA_MAXIMO;
    const avisosDia = porDia.map((t, i): "max" | "atencao" | null => {
      const p = pondDia[i];
      if (t > LIMITE_DIA_MAXIMO || p > LIMITE_DIA_MAXIMO) return "max";
      if (p > LIMITE_DIA_ATENCAO) return "atencao";
      if (t > 0 && p < IDEAL_POND_MIN && t < minimoDia && pondDia.some((_, j) => j !== i && passaDoIdeal(j))) return "atencao";
      return null;
    });
    const observacoes: string[] = [];
    porDia.forEach((t, i) => {
      const p = String(r1(pondDia[i])).replace(".", ",");
      const dia = e.gradeSemanal.dias[i]?.rotulo ?? "";
      if (avisosDia[i] === "max") observacoes.push(`${dia}: ${t} séries (${p} pond.), fracionar em 2 dias (ex.: ${Math.ceil(t / 2)} + ${Math.floor(t / 2)})`);
      else if (pondDia[i] > LIMITE_DIA_ATENCAO) observacoes.push(`${dia}: ${p} ponderadas (${t} totais), acima do ideal de ${IDEAL_POND_MIN} a ${LIMITE_DIA_ATENCAO}`);
      else if (avisosDia[i] === "atencao") observacoes.push(`${dia}: ${t} série${t === 1 ? "" : "s"} (${p} pond.), dia fraco; outro dia passa do ideal, dá pra redistribuir`);
    });
    linhasGrade.push({
      nome: nomeMusculo.get(id) ?? "",
      grupo: grupoPorMusculo.get(id) ?? null,
      avisosDia,
      observacao: observacoes.join("; "),
      porDia: porDia.map(r1),
      pondDia: pondDia.map(r1),
      total: r1(total),
      classe: e.classificar(id, Math.round(total * 2) / 2),
    });
  }
  linhasGrade.sort((a, b) => b.total - a.total);

  // ---- exercícios ----
  const exercicios: LinhaExercicioRelatorio[] = e.exercicios
    .map((x) => {
      const doPeriodo = pontosDoPeriodo(x.pontos);
      const validos = validosPorExercicio.get(x.id) ?? [];
      const v = variacaoExercicio(validos);
      return {
        nome: x.nome,
        musculo: x.musculoPrincipalId ? (nomeMusculo.get(x.musculoPrincipalId) ?? "") : "",
        sessoes: doPeriodo.length,
        sessoesValidas: validos.length,
        // Início/fim das sessões VÁLIDAS (depois do último reinício marcado ou pausa; "desconsiderar" fora): é a
        // mesma base do Var. % e do status, então os números batem com a tendência.
        rmInicio: validos.length ? r1(validos[0].melhor1rm) : null,
        rmFim: validos.length ? r1(validos[validos.length - 1].melhor1rm) : null,
        variacaoPct: v != null ? Math.round(v * 1000) / 10 : null,
        status: statusDoExercicio(x.id, validos).status,
        statusPorVolume: statusDoExercicio(x.id, validos).porVolume,
        volume: volumePorExercicio.get(x.id) ?? null,
        ultima: doPeriodo.length ? doPeriodo[doPeriodo.length - 1].data : null,
      };
    })
    .sort((a, b) => a.musculo.localeCompare(b.musculo) || a.nome.localeCompare(b.nome));

  // ---- decisões: dependem do foco (músculos com mais estímulo vêm primeiro) ----
  const MIN_SESSOES_TROCA = 4;

  const leituraExercicio = e.exercicios.map((x) => {
    const validos = validosPorExercicio.get(x.id) ?? [];
    return {
      nome: x.nome,
      contribuicoes: x.contribuicoes,
      status: statusDoExercicio(x.id, validos).status,
      sessoesValidas: validos.length,
      variacao: variacaoExercicio(validos),
    };
  });
  const fmt1 = (v: number) => String(r1(v)).replace(".", ",");

  interface ItemDecisao {
    curto: string;
    p: number;
  }
  const decisoesPorMusculo = new Map<string, ItemDecisao[]>();
  for (const l of linhas) {
    const itens: ItemDecisao[] = [];
    const foco = l.curva === "A";
    const bump = foco ? 1 : 0;
    const dias = (e.gradeSemanal.porMusculoPond?.get(l.id) ?? e.gradeSemanal.porMusculo.get(l.id) ?? []).filter((v) => v > 0);
    const maxDia = dias.length ? Math.max(...dias) : 0;
    const doMusculo = leituraExercicio.filter((x) => x.contribuicoes.some((cn) => cn.musculoId === l.id && cn.peso > 0));
    const estagnados = doMusculo.filter((x) => x.status === "estavel" && x.sessoesValidas >= MIN_SESSOES_TROCA).sort((a, b) => b.sessoesValidas - a.sessoesValidas);
    const emQueda = doMusculo.filter((x) => x.status === "caindo" && x.variacao != null).sort((a, b) => (a.variacao ?? 0) - (b.variacao ?? 0));
    const st = l.progressao;
    const janela = e.janela(l.id);
    const faixaTxt = `${fmt1(janela.min)} a ${fmt1(janela.max)}`;

    // (os avisos por dia — séries num dia só — ficam na tabela de Distribuição semanal)

    // volume da semana x janela do próprio músculo
    if (l.classe === "insuficiente") {
      if (foco && st === "subindo") {
        itens.push({ p: 2, curto: `abaixo da janela (${fmt1(l.mediaSemanal)} contra ${faixaTxt}), mas progredindo: manter e acompanhar. Subir séries só se estagnar.` });
      } else if (foco) {
        itens.push({ p: 5, curto: `abaixo da janela (${fmt1(l.mediaSemanal)} contra ${faixaTxt}) num músculo de foco: aumentar séries até a janela, em 2 dias.` });
      } else if (st && st !== "subindo" && st !== "analise") {
        itens.push({ p: 3, curto: `abaixo da janela (${fmt1(l.mediaSemanal)} contra ${faixaTxt}) e ${st === "estavel" ? "estagnado" : "regredindo"}: aumentar séries até a janela.` });
      } else if (l.mediaSemanal > 0) {
        itens.push({ p: 2, curto: `baixo estímulo (${fmt1(l.mediaSemanal)} contra a janela de ${faixaTxt}): se não é prioridade, pode manter; pra crescer, +2 séries por semana até a janela e reavaliar em 3 a 4 semanas.` });
      }
    } else if (st && st !== "analise") {
      if (l.classe === "manutencao" || l.classe === "moderado" || l.classe === "prioridade") {
        if (st === "estavel") {
          if (estagnados.length) {
            itens.push({ p: 4 + bump, curto: `estagnado: trocar ou variar o ${estagnados[0].nome} (${estagnados[0].sessoesValidas} sessões sem evoluir), mudando ângulo/pegada e mantendo a base.` });
          } else if (l.mediaSemanal + 2 > janela.max) {
            // sem espaço na janela pra subir séries: o caminho é mexer no estímulo
            itens.push({ p: 2 + bump, curto: `estagnado perto do topo da janela (${fmt1(l.mediaSemanal)} de ${faixaTxt}): em vez de subir séries, variar exercício ou intensidade.` });
          } else if (maxDia > LIMITE_DIA_ATENCAO) {
            // há espaço na janela, mas um dia já está cheio: as séries novas vão pra outro dia
            itens.push({ p: 3 + bump, curto: `estagnado dentro da janela (${faixaTxt}): antes de subir séries, checar intensidade (perto da falha), execução e recuperação. Se estiver tudo certo, há espaço pra +2 séries por semana, mas um dia já tem ${fmt1(maxDia)} ponderadas: colocar as novas em outro dia e reavaliar em 3 a 4 semanas.` });
          } else {
            itens.push({ p: 3 + bump, curto: `estagnado dentro da janela (${faixaTxt}): antes de subir séries, checar intensidade (perto da falha), execução e recuperação. Se estiver tudo certo, testar +2 séries por semana (fracionadas) e reavaliar em 3 a 4 semanas.` });
          }
        } else if (st === "caindo") {
          itens.push({ p: 4 + bump, curto: `regredindo dentro da janela: checar recuperação (sono, calorias, descanso entre séries); reduzir 2 séries antes de trocar exercício${emQueda.length ? `. O que mais caiu: ${emQueda[0].nome}` : ""}.` });
        }
      } else if (l.classe === "foco" && st !== "subindo") {
        itens.push({ p: 5, curto: `acima da janela (${fmt1(l.mediaSemanal)} contra o máximo de ${fmt1(janela.max)}) sem resposta: reduzir 2 a 4 séries${maxDia > LIMITE_DIA_ATENCAO ? " e fracionar em mais dias" : ""}.` });
      }
    }
    itens.sort((a, b) => b.p - a.p);
    decisoesPorMusculo.set(l.id, itens);
    const topo = itens[0];
    if (topo) {
      l.acao = topo.curto.charAt(0).toUpperCase() + topo.curto.slice(1);
      l.prioridade = topo.p;
    } else if (!st || st === "analise") {
      l.acao = "Dados insuficientes: manter e reavaliar";
      l.prioridade = 1;
    } else {
      l.acao = "Manter";
      l.prioridade = 0;
    }
  }
  const decisoes = linhas
    .flatMap((l) => (decisoesPorMusculo.get(l.id) ?? []).slice(0, 2).map((it) => ({ l, it })))
    .filter(({ it }) => it.p >= 2)
    .sort((a, b) => b.it.p - a.it.p || Number(b.l.curva === "A") - Number(a.l.curva === "A") || b.l.mediaSemanal - a.l.mediaSemanal)
    .slice(0, 6)
    .map(({ l, it }) => `${l.nome}: ${it.curto}`);

  // ---- plano atual x executado: onde as rotinas de hoje divergem da média do período ----
  /** Diferença mínima (séries ponderadas por semana) pra contar como divergência. */
  const DIVERGENCIA_MINIMA = 1;
  const ajustesPlano: AjusteRotinaRelatorio[] = [];
  for (const l of linhas) {
    const executado = l.mediaSemanal;
    const plano = l.planPond;
    const diferenca = r1(plano - executado);
    if (Math.abs(diferenca) < DIVERGENCIA_MINIMA) continue;
    const classePlano = e.classificar(l.id, Math.round(plano * 2) / 2);
    const janela = e.janela(l.id);
    const st = l.progressao;
    const faixaTxt = `${fmt1(janela.min)} a ${fmt1(janela.max)}`;
    const subiu = diferenca > 0;
    // O que o músculo estava pedindo (a pendência que as decisões apontariam)
    const pedeAumentar = l.classe === "insuficiente" || (st === "estavel" && l.classe !== "foco");
    const pedeReduzir = (l.classe === "foco" && st !== "subindo") || st === "caindo";
    let leitura: string;
    if (plano <= 0) {
      leitura = `Nenhuma rotina atual trabalha o músculo (executado ${fmt1(executado)}/sem.): se tirou de propósito, tudo certo; senão o volume cai a zero.`;
    } else if (executado <= 0) {
      leitura = `O plano tem ${fmt1(plano)} séries/sem., mas nada foi executado no período: confira se a rotina está sendo feita.`;
    } else if (subiu) {
      if (pedeAumentar) {
        leitura =
          classePlano === "insuficiente"
            ? `Plano sobe, mas continua abaixo da janela (${faixaTxt}): ainda falta aumentar.`
            : `Resolve a pendência de aumentar séries: executando o plano o músculo sai de ${NOME_CLASSE[l.classe]} para ${NOME_CLASSE[classePlano]}. Basta cumprir e reavaliar em 3 a 4 semanas.`;
      } else if (pedeReduzir) {
        leitura = `Atenção: o plano aumenta o volume num músculo que ${st === "caindo" ? "está regredindo" : "está acima da janela sem resposta"}. Mais séries tendem a piorar a recuperação.`;
      } else if (classePlano === "foco") {
        leitura = `Progredindo, mas o plano passa do máximo da janela (${fmt1(janela.max)}): mais estímulo, com risco de a recuperação não acompanhar. Monitorar em 3 a 4 semanas.`;
      } else {
        leitura = `Progredindo e o plano aumenta: mais estímulo pode acelerar o ganho. Se começar a estagnar ou regredir, voltar ao volume anterior.`;
      }
    } else if (pedeReduzir) {
      leitura =
        classePlano === "foco"
          ? `Plano reduz, mas continua acima da janela (máximo ${fmt1(janela.max)}).`
          : classePlano === "insuficiente"
            ? `O plano reduz demais: fica abaixo da janela (${faixaTxt}). Uma redução menor (2 a 4 séries) resolve sem perder estímulo.`
            : `Resolve a pendência de reduzir séries: o plano traz o músculo de ${NOME_CLASSE[l.classe]} para ${NOME_CLASSE[classePlano]}.`;
    } else if (pedeAumentar) {
      leitura = `Atenção: o plano reduz o volume num músculo que pede mais (${l.classe === "insuficiente" ? "já está abaixo da janela" : "está estagnado"}). Afasta da correção: considerar manter ou subir.`;
    } else if (classePlano === "insuficiente") {
      leitura = `O plano fica abaixo da janela (${faixaTxt}): o músculo está progredindo, mas pode perder o estímulo.`;
    } else {
      leitura = `Progredindo e o plano reduz: mais recuperação, com risco de frear o ganho. Só vale se for intencional (por exemplo, foco em outro músculo).`;
    }
    ajustesPlano.push({
      nome: l.nome,
      executado,
      plano,
      diferenca,
      classeExecutado: l.classe,
      classePlano,
      progressao: st,
      leitura,
    });
  }
  ajustesPlano.sort((a, b) => Math.abs(b.diferenca) - Math.abs(a.diferenca));

  // ---- alertas ----
  const alertas: string[] = [];
  for (const l of linhas) {
    if (l.progressao === "caindo") alertas.push(`${l.nome} está regredindo (${l.variacaoPct != null ? String(l.variacaoPct).replace(".", ",") + "%" : "tendência negativa"}).`);
  }
  for (const l of linhas) {
    if (l.planejado > 0 && l.mediaSemanal < l.planejado * 0.75) {
      alertas.push(`${l.nome}: realizado ${l.mediaSemanal} séries/semana contra ${l.planejado} planejadas.`);
    }
  }
  for (const x of exercicios) {
    if (x.sessoes === 0) alertas.push(`${x.nome}: sem registro no período.`);
    else if (x.status === "estavel" && x.sessoesValidas >= 6) alertas.push(`${x.nome}: estagnado em ${x.sessoesValidas} sessões (candidato a ajuste ou troca).`);
    else if (x.status === "caindo") alertas.push(`${x.nome}: 1RM em queda no período (${String(x.variacaoPct).replace(".", ",")}%).`);
  }
  const emAnalise = exercicios.filter((x) => x.status === "analise" || (x.sessoes > 0 && x.sessoes < 4)).length;
  if (emAnalise) alertas.push(`${emAnalise} exercício(s) com poucas sessões no período: a leitura de progresso ainda é preliminar.`);

  // ---- grupos ----
  const porGrupo = new Map<string, { media: number; plan: number }>();
  for (const l of linhas) {
    const g = l.grupo ?? "Sem grupo";
    const atual = porGrupo.get(g) ?? { media: 0, plan: 0 };
    atual.media += l.mediaSemanal;
    atual.plan += l.planejado;
    porGrupo.set(g, atual);
  }
  const totalMedia = Array.from(porGrupo.values()).reduce((a, g) => a + g.media, 0) || 1;
  const grupos = Array.from(porGrupo.entries())
    .map(([nome, g]) => ({ nome, mediaSemanal: r1(g.media), pctTotal: Math.round((g.media / totalMedia) * 100), planejado: r1(g.plan) }))
    .sort((a, b) => b.mediaSemanal - a.mediaSemanal);

  // ---- marcadores do período ----
  const marcadores = e.exercicios
    .flatMap((x) =>
      x.marcadores
        .filter((m) => m.data >= e.inicio && m.data <= e.fim)
        .map((m) => ({ data: m.data, exercicio: x.nome, tipo: m.tipo, observacao: m.observacao })),
    )
    .sort((a, b) => a.data.localeCompare(b.data));

  // ---- peso ----
  const pesos = e.peso.pontos.filter((p) => p.data >= e.inicio && p.data <= e.fim).sort((a, b) => a.data.localeCompare(b.data));
  const mm = e.peso.mediaMovel.filter((p) => p.data >= e.inicio && p.data <= e.fim).sort((a, b) => a.data.localeCompare(b.data));
  const metaPts = Array.from(e.peso.meta.entries())
    .filter(([d, v]) => v != null && d >= e.inicio && d <= e.fim)
    .map(([data, valor]) => ({ data, valor: valor as number }))
    .sort((a, b) => a.data.localeCompare(b.data));
  const pInicio = mm.length ? mm[0].peso : null;
  const pFim = mm.length ? mm[mm.length - 1].peso : null;
  let kgPorSemana: number | null = null;
  if (mm.length >= 2) {
    const dias = (parseISODate(mm[mm.length - 1].data).getTime() - parseISODate(mm[0].data).getTime()) / 86_400_000;
    if (dias >= 7) kgPorSemana = ((mm[mm.length - 1].peso - mm[0].peso) / dias) * 7;
  }

  return {
    inicio: e.inicio,
    fim: e.fim,
    geradoEm: e.geradoEm,
    semanas,
    semanasComTreino,
    sessoes: { realizadas: e.sessoes.realizadas, planejadas: Math.round(e.sessoes.planejadasPorSemana * (semanas.reduce((a, x) => a + x.dias, 0) / 7)) },
    calorias: e.calorias,
    peso: {
      inicio: pInicio != null ? r1(pInicio) : null,
      fim: pFim != null ? r1(pFim) : null,
      variacaoKg: pInicio != null && pFim != null ? Math.round((pFim - pInicio) * 100) / 100 : null,
      kgPorSemana: kgPorSemana != null ? Math.round(kgPorSemana * 100) / 100 : null,
      metaFim: metaPts.length ? r1(metaPts[metaPts.length - 1].valor) : null,
      pontos: pesos,
      mediaMovel: mm,
      meta: metaPts,
    },
    musculos: linhas,
    grade: { dias: e.gradeSemanal.dias, linhas: linhasGrade },
    rotinas: e.rotinas,
    consistencia: e.consistencia,
    ajustesPlano,
    decisoes,
    exercicios,
    alertas,
    grupos,
    marcadores,
  };
}
