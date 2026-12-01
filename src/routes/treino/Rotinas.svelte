<script lang="ts">
  import { navigate } from "../../lib/router.svelte";
  import Button from "../../components/Button.svelte";
  import ActionSheet from "../../components/ActionSheet.svelte";
  import ConfirmDialog from "../../components/ConfirmDialog.svelte";
  import { toISODate, hojeISO, somarDias } from "../../lib/dates";
  import { arrastarComMouse } from "../../lib/arrastarComMouse";
  import TreinoAjusteDiaFluxo from "../../components/TreinoAjusteDiaFluxo.svelte";
  import TreinoMudarDiaSheet from "./TreinoMudarDiaSheet.svelte";
  import { treinoLogSessao } from "../../lib/treinoLogSessao.svelte";
  import {
    listTreinos,
    listMusculos,
    getRegistrosPorTreinoPeriodo,
    getVolumeRealizadoBruto,
    getParametrosDistribuicao,
    listOverrideSemana,
    segundaDaSemana,
    statusSemanalDoTreino,
    moverTreinoParaDia,
    labelDiaSemanaRelativo,
    PARAMETROS_DISTRIBUICAO_PADRAO,
    type TreinoComExercicios,
    type StatusSemanalTreino,
    type Musculo,
    type ParametrosDistribuicao,
  } from "../../lib/treinoApi";
  import { partesFadigaSemanal, partesParaSegmentos, CORES_FAIXA } from "../../lib/fadiga";
  import { cacheInvalidacao } from "../../lib/offline/cache.svelte";
  import { lerDiaInicialSemana } from "../../lib/treinoProgressaoPrefs";
  import { aguardarCarga } from "../../lib/prontidao.svelte";

  let treinos = $state<TreinoComExercicios[]>([]);
  let parametrosDistribuicao = $state<ParametrosDistribuicao>(PARAMETROS_DISTRIBUICAO_PADRAO);
  let loading = $state(true);
  /** true depois da primeira carga: as recargas (ao terminar um treino, ao editar uma rotina) mantêm o
   * conteúdo na tela em vez de apagar os cards e mostrar "Carregando…" — antes a tela encolhia e
   * crescia de novo a cada recarga. Só a primeira carga mostra os quadrados de carregamento. */
  let carregouAlgumaVez = $state(false);
  let erroCarregar = $state<string | null>(null);
  let musculos = $state<Musculo[]>([]);
  let seriesPorTreino = $state<Map<string, number>>(new Map());
  let feitoPorMusculoSalvo = $state<Map<string, number>>(new Map());
  /** exercicio_id -> músculos trabalhados com seu peso_contribuicao — pra cruzar registros salvos
   * e a sessão ao vivo com músculos, ponderando cada série pelo peso configurado no exercício
   * (mesmo critério da coluna "Pond." da Distribuição Semanal). */
  let musculosPorExercicio = $state<Map<string, { musculo_id: string; peso: number }[]>>(new Map());
  let modoRestante = $state(true);
  let mostrarMenuNovo = $state(false);
  let mostrarMudarDiaDireto = $state(false);
  /** Status de cada rotina PRA ESSA SEMANA (normal/reagendado/cancelado — ver statusSemanalDoTreino
   * em treinoApi.ts). Usado pra ordenar a lista, rotular o card com "Reagendado para X"/"Cancelado
   * essa semana" e decidir se mostra o fluxo "Não vai treinar hoje?". */
  let statusPorTreino = $state<Map<string, StatusSemanalTreino>>(new Map());
  let revertendo = $state<string | null>(null);
  /** Id da rotina escolhida como destacada nessa carga (ver escolherDestacada) — o template usa
   * isso, e não só "i === 0", pra não destacar por acidente a primeira rotina sem dia nenhum
   * quando nenhuma rotina tem slot pra hoje. */
  let destacadaId = $state<string | null>(null);
  /** Rotinas com registro salvo HOJE (a única forma de gravar treino_registros é concluindo o
   * treino em TreinoLog.svelte) — usado pra trocar "Iniciar Rotina" por "Concluído" no card
   * destacado. */
  let concluidosHoje = $state<Set<string>>(new Set());
  const hojeSemana = new Date().getDay();
  /** Ação pendente de confirmação no card destacado: reabrir uma rotina já concluída hoje, ou
   * iniciar a "próxima rotina" (que não é a de hoje) antes da hora. */
  let acaoConfirmacao = $state<{ tipo: "reiniciar" | "iniciar"; treino: TreinoComExercicios } | null>(null);

  function diaEfetivoDeStatus(treino: TreinoComExercicios, status: StatusSemanalTreino): number | null {
    if (status.tipo === "reagendado") return status.novoDia;
    if (status.tipo === "cancelado") return null;
    return treino.dia_semana;
  }

  /** Qual rotina ocupa o card grande do topo. Fica fixa o dia todo: concluir ou cancelar a rotina
   * de hoje não entrega o slot pra outra (nem no modo "Por rotina pendente") — só troca se outra
   * rotina passar a ter hoje como dia efetivo (reagendada PRA hoje). Sem nada com dia efetivo
   * hoje, prioriza a rotina cujo dia FIXO é hoje mas foi tocada essa semana (reagendada ou
   * cancelada), pra manter o status visível no topo; por último cai pra próxima rotina futura. */
  function escolherDestacada(
    lista: TreinoComExercicios[],
    diaEfetivo: Map<string, number | null>,
    status: Map<string, StatusSemanalTreino>,
  ): TreinoComExercicios | null {
    const deHoje = lista.find((t) => diaEfetivo.get(t.id) === hojeSemana);
    if (deHoje) return deHoje;
    const tocadaHoje = lista.find((t) => t.dia_semana === hojeSemana && status.get(t.id)?.tipo !== "normal");
    if (tocadaHoje) return tocadaHoje;
    const comDia = lista.filter((t) => diaEfetivo.get(t.id) != null);
    return comDia.length ? ordenarPorDia(comDia, diaEfetivo)[0] : null;
  }

  async function reverter(treino: TreinoComExercicios): Promise<void> {
    if (treino.dia_semana == null) return;
    revertendo = treino.id;
    try {
      await moverTreinoParaDia(treino.id, treino.dia_semana, hojeISO());
      await carregar();
    } catch (err) {
      alert("Erro ao reverter: " + (err as Error).message);
    } finally {
      revertendo = null;
    }
  }

  function confirmarAcao(): void {
    const acao = acaoConfirmacao;
    acaoConfirmacao = null;
    if (!acao) return;
    navigate(`/treino/log/${acao.treino.id}`);
  }

  /** Rotinas com dia efetivo essa semana sobem pro topo, ordenadas pelo dia mais próximo; sem dia
   * essa semana, mantém a ordenação manual. "Ontem" (dia que já passou, mostrado como tal só pra
   * ficar mais natural de ler — ver labelDiaSemanaRelativo) sai do cálculo cíclico comum e vai
   * SEMPRE por último, de propósito: matematicamente o delta cíclico de "ontem" (6) já é o maior
   * possível entre 0 e 6, então nunca deveria precisar desse reforço, mas na prática ficava
   * aparecendo no meio da lista — mais seguro tratar como categoria própria do que confiar só na
   * conta. */
  function ordenarPorDia(lista: TreinoComExercicios[], diaEfetivo: Map<string, number | null>): TreinoComExercicios[] {
    const hoje = new Date().getDay();
    const delta = (dia: number) => (dia - hoje + 7) % 7;
    const comDia = lista.filter((t) => diaEfetivo.get(t.id) != null && delta(diaEfetivo.get(t.id)!) !== 6);
    comDia.sort((a, b) => delta(diaEfetivo.get(a.id)!) - delta(diaEfetivo.get(b.id)!));
    const ontem = lista.filter((t) => diaEfetivo.get(t.id) != null && delta(diaEfetivo.get(t.id)!) === 6);
    const semDia = lista.filter((t) => diaEfetivo.get(t.id) == null);
    return [...comDia, ...semDia, ...ontem];
  }

  /** Parametrização "Por rotina pendente": pula rotinas já executadas essa semana (têm série
   * registrada desde o início da semana até hoje) e sobe a próxima ainda não feita, mesmo que o dia dela não
   * seja o mais próximo — só depois delas voltam as já feitas, ambas na ordem de dia mais próximo
   * entre si. Sem dia efetivo essa semana, entram por último, na ordem manual. */
  function ordenarPorPendente(
    lista: TreinoComExercicios[],
    feitas: Map<string, number>,
    diaEfetivo: Map<string, number | null>,
  ): TreinoComExercicios[] {
    const porDia = ordenarPorDia(lista.filter((t) => diaEfetivo.get(t.id) != null), diaEfetivo);
    const semDia = lista.filter((t) => diaEfetivo.get(t.id) == null);
    const pendentes = porDia.filter((t) => !feitas.has(t.id));
    const jaFeitas = porDia.filter((t) => feitas.has(t.id));
    return [...pendentes, ...jaFeitas, ...semDia];
  }

  /** Início da semana dos cards de progresso semanal de treino: o último "dia inicial da semana" (Parametrização do
   * Treino, 0 = domingo) até hoje. Exceção ao resto do app, que ancora a semana na terça (ver inicioSemana em dates.ts). */
  function inicioSemanaTreinoISO(diaInicial: number): string {
    const hoje = new Date();
    const delta = (hoje.getDay() - diaInicial + 7) % 7;
    return toISODate(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - delta));
  }

  async function carregar() {
    loading = true;
    erroCarregar = null;
    try {
      // O dia inicial da semana vem do espelho local (síncrono), então tudo busca em paralelo.
      const inicioSemanaISO = inicioSemanaTreinoISO(lerDiaInicialSemana());
      const [treinosCarregados, musculosCarregados, registros, volumeRealizado, parametros, overridesSemana] = await Promise.all([
        listTreinos(),
        listMusculos(),
        getRegistrosPorTreinoPeriodo(inicioSemanaISO, hojeISO()),
        getVolumeRealizadoBruto(inicioSemanaISO, hojeISO()),
        getParametrosDistribuicao(),
        listOverrideSemana(segundaDaSemana(hojeISO())),
      ]);
      musculos = musculosCarregados;
      statusPorTreino = new Map(treinosCarregados.map((t) => [t.id, statusSemanalDoTreino(t, overridesSemana)]));
      const diaEfetivoPorTreino = new Map(
        treinosCarregados.map((t) => [t.id, diaEfetivoDeStatus(t, statusPorTreino.get(t.id)!)]),
      );
      parametrosDistribuicao = parametros;

      const mapaMusculos = new Map<string, { musculo_id: string; peso: number }[]>();
      for (const t of treinosCarregados) {
        for (const ex of t.exercicios) {
          if (!mapaMusculos.has(ex.exercicio_id)) {
            mapaMusculos.set(
              ex.exercicio_id,
              (ex.exercicio?.musculos ?? []).map((m) => ({ musculo_id: m.musculo_id, peso: m.peso_contribuicao })),
            );
          }
        }
      }
      musculosPorExercicio = mapaMusculos;

      const mapaSeriesPorTreino = new Map<string, number>();
      const hoje = hojeISO();
      const concluidos = new Set<string>();
      for (const r of registros) {
        if (r.treino_id) {
          mapaSeriesPorTreino.set(r.treino_id, (mapaSeriesPorTreino.get(r.treino_id) ?? 0) + 1);
          if (r.data === hoje) concluidos.add(r.treino_id);
        }
      }
      seriesPorTreino = mapaSeriesPorTreino;
      concluidosHoje = concluidos;

      // Séries feitas por músculo vêm da view v_musculo_volume_realizado (mesma fonte da tela
      // Distribuição > Realizado) -- não do mapeamento exercício->músculo das rotinas salvas
      // (mapaMusculos acima). Esse mapeamento só cobre exercícios que ainda estão numa rotina
      // salva; uma série registrada num exercício removido da rotina depois, ou lançada avulsa,
      // ficava de fora da soma (mapaMusculos.get(...) ?? [] descartava silenciosamente),
      // fazendo o anel mostrar menos séries feitas do que a Distribuição realmente contabiliza.
      const mapaFeito = new Map<string, number>();
      for (const v of volumeRealizado) {
        mapaFeito.set(v.musculo_id, (mapaFeito.get(v.musculo_id) ?? 0) + Number(v.series_equivalentes));
      }
      feitoPorMusculoSalvo = mapaFeito;

      const destacadaEscolhida = escolherDestacada(treinosCarregados, diaEfetivoPorTreino, statusPorTreino);
      destacadaId = destacadaEscolhida?.id ?? null;
      const resto = treinosCarregados.filter((t) => t.id !== destacadaEscolhida?.id);
      const restoOrdenado =
        parametros.ordenacaoHome === "pendente"
          ? ordenarPorPendente(resto, mapaSeriesPorTreino, diaEfetivoPorTreino)
          : ordenarPorDia(resto, diaEfetivoPorTreino);
      treinos = destacadaEscolhida ? [destacadaEscolhida, ...restoOrdenado] : restoOrdenado;
    } catch (e) {
      erroCarregar = (e as Error).message;
    } finally {
      loading = false;
      carregouAlgumaVez = true;
    }
  }

  aguardarCarga(carregar());

  /** A aba Treino fica sempre montada (ver App.svelte) -- sem isso, o anel de fadiga/séries
   * feitas ficava com a contagem de antes de terminar uma rotina até recarregar a página: o
   * carregar() só rodava uma vez, no primeiro mount, e nada aqui observava a invalidação do
   * cache disparada por TreinoLog.svelte ao salvar. Mesmo padrão já usado no Diário. */
  let versaoTreinoVista = cacheInvalidacao.versao("treino");
  $effect(() => {
    const versaoAtual = cacheInvalidacao.versao("treino");
    if (versaoAtual !== versaoTreinoVista) {
      versaoTreinoVista = versaoAtual;
      void carregar();
    }
  });

  /** Séries concluídas na sessão ao vivo (ainda não salvas), contadas por músculo e ponderadas
   * pelo peso_contribuicao — soma em cima do que já está salvo. */
  const feitoAoVivoPorMusculo = $derived.by(() => {
    const mapa = new Map<string, number>();
    for (const exSessao of treinoLogSessao.atual?.sessao ?? []) {
      const concluidas = exSessao.sets.filter((s) => s.concluida).length;
      if (!concluidas) continue;
      for (const m of musculosPorExercicio.get(exSessao.exercicio_id) ?? []) {
        mapa.set(m.musculo_id, (mapa.get(m.musculo_id) ?? 0) + concluidas * m.peso);
      }
    }
    return mapa;
  });

  /** Total de séries concluídas na sessão ao vivo (ainda não salvas). */
  const seriesAoVivo = $derived(
    (treinoLogSessao.atual?.sessao ?? []).reduce((acc, ex) => acc + ex.sets.filter((s) => s.concluida).length, 0),
  );

  /** Feito por músculo ao vivo: o que já está salvo essa semana + o que está sendo feito agora, se houver sessão ativa. */
  const feitoPorMusculo = $derived.by(() => {
    if (!treinoLogSessao.atual) return feitoPorMusculoSalvo;
    const mapa = new Map(feitoPorMusculoSalvo);
    for (const [musculoId, valor] of feitoAoVivoPorMusculo) {
      mapa.set(musculoId, (mapa.get(musculoId) ?? 0) + valor);
    }
    return mapa;
  });

  function preview(t: TreinoComExercicios): string {
    const nomes = t.exercicios
      .slice()
      .sort((a, b) => a.ordem - b.ordem)
      .map((e) => e.exercicio?.nome)
      .filter(Boolean);
    if (!nomes.length) return "Nenhum exercício ainda";
    return nomes.join(", ");
  }

  /** Total de séries programadas em todas as rotinas — meta semanal do card (assume 1 execução de cada rotina na semana). */
  const programado = $derived(treinos.reduce((acc, t) => acc + t.exercicios.reduce((a, ex) => a + ex.series.length, 0), 0));

  /** Total de séries feitas na semana (salvas + sessão ao vivo em andamento), somando todas as rotinas. */
  const executado = $derived([...seriesPorTreino.values()].reduce((acc, v) => acc + v, 0) + seriesAoVivo);

  /** Volume planejado por músculo — séries ponderadas pelo peso_contribuicao de cada exercício
   * (mesmo critério da coluna "Pond." da Distribuição Semanal). É a "meta" de cada músculo: as
   * rotinas cadastradas na lista dada. */
  function planejadoPorMusculoDe(lista: TreinoComExercicios[]): Map<string, number> {
    const mapa = new Map<string, number>();
    for (const t of lista) {
      for (const ex of t.exercicios) {
        const numSeries = ex.series.length;
        if (!numSeries) continue;
        for (const m of ex.exercicio?.musculos ?? []) {
          mapa.set(m.musculo_id, (mapa.get(m.musculo_id) ?? 0) + numSeries * m.peso_contribuicao);
        }
      }
    }
    return mapa;
  }

  /** "todos" (padrão) soma o volume planejado de todas as rotinas da semana; "proximo"
   * (Parametrização > Modo de Distribuição) usa só a rotina que já sobe pro topo da lista
   * (ordenarPorDia — dia mais próximo, ou primeira da ordem manual sem dia definido). */
  const planejadoPorMusculo = $derived(
    parametrosDistribuicao.homeModoGrupos === "proximo"
      ? planejadoPorMusculoDe(treinos.slice(0, 1))
      : planejadoPorMusculoDe(treinos),
  );

  /** Mesma distribuição por faixa de fadiga (A/B/C, por posição da série na sessão) usada nas
   * barras de edição de Distribuição Muscular — aqui só pra recolorir o preenchimento do anel,
   * a % total preenchida continua sendo pctMeta(feito, planejado), sem mudança nenhuma nela. */
  const partesPorMusculo = $derived(
    partesFadigaSemanal(
      parametrosDistribuicao.homeModoGrupos === "proximo" ? treinos.slice(0, 1) : treinos,
      parametrosDistribuicao,
    ),
  );

  /** Músculos da próxima rotina ainda NÃO feita na semana (a primeira da lista, já na ordem do card, sem nenhuma série
   * registrada) — vão na frente dos anéis. Só lê uma rotina, custo desprezível. */
  const musculosDaProximaRotina = $derived.by(() => {
    const ids = new Set<string>();
    const proxima = treinos.find((t) => !seriesPorTreino.has(t.id) && t.exercicios.length > 0);
    if (!proxima) return ids;
    for (const ex of proxima.exercicios) for (const m of ex.exercicio?.musculos ?? []) ids.add(m.musculo_id);
    return ids;
  });

  /** Rotina a que cada músculo é associado no anel: a primeira que ainda não foi feita na semana (na ordem do card) que o
   * trabalha, senão a primeira que o trabalha — aparece discreta embaixo do anel. */
  const rotinaDoMusculo = $derived.by(() => {
    const mapa = new Map<string, string>();
    const ordem = [...treinos.filter((t) => !seriesPorTreino.has(t.id)), ...treinos.filter((t) => seriesPorTreino.has(t.id))];
    for (const t of ordem) {
      for (const ex of t.exercicios) {
        for (const m of ex.exercicio?.musculos ?? []) if (!mapa.has(m.musculo_id)) mapa.set(m.musculo_id, t.nome_treino);
      }
    }
    return mapa;
  });

  /** Todos os músculos planejados (de todas as rotinas consideradas, ou só da próxima, conforme planejadoPorMusculo):
   * primeiro os da próxima rotina não feita, depois os demais, cada grupo por maior volume planejado. */
  const aneisMusculos = $derived.by(() =>
    musculos
      .map((m) => ({
        musculo: m,
        planejado: planejadoPorMusculo.get(m.id) ?? 0,
        feito: feitoPorMusculo.get(m.id) ?? 0,
        rotina: rotinaDoMusculo.get(m.id) ?? null,
        // Músculos de outras rotinas (fora da próxima não feita) ficam apagados, em cinza.
        apagado: musculosDaProximaRotina.size > 0 && !musculosDaProximaRotina.has(m.id),
      }))
      .filter((item) => item.planejado > 0)
      .sort(
        (a, b) =>
          Number(musculosDaProximaRotina.has(b.musculo.id)) - Number(musculosDaProximaRotina.has(a.musculo.id)) ||
          b.planejado - a.planejado,
      ),
  );

  function restante(valor: number, meta: number): number {
    return Math.max(0, meta - valor);
  }

  /** Quando o feito passa do planejado, o texto vira "X acima" em vez de ficar travado em "0 restantes". */
  function passouMeta(valor: number, meta: number): boolean {
    return valor > meta;
  }

  function pctMeta(valor: number, meta: number): number {
    return meta > 0 ? (valor / meta) * 100 : 0;
  }

  function larguraBarra(pct: number): number {
    return Math.min(100, pct);
  }

  const COR_ALERTA = "#f87171";

  /** Hachura diagonal usada pra marcar "quanto passou" quando o feito estoura o planejado (mesma
   * ideia das barras/anéis de macro em DiarioAlimentar/CardCaloriasDia). */
  function hachuraEstouro(cor: string): string {
    return `repeating-linear-gradient(45deg, ${cor} 0px, ${cor} 3px, transparent 3px, transparent 6px)`;
  }

  /** Preenchimento do anel dividido pelas faixas de fadiga (A/B/C) do músculo, na mesma proporção
   * das barras de edição, dentro do planejado. Acima do planejado (mesma técnica das barras/anéis
   * de macro de Dieta): o anel passa a representar o FEITO como 100%, os segmentos de fadiga ficam
   * comprimidos até onde o planejado ficou, e o resto vira hachurado — mantido em sincronia manual
   * com CardFadigaMuscular.svelte (Home). */
  function gradienteFadiga(musculoId: string, feito: number, planejado: number, apagado = false): string {
    const pct = pctMeta(feito, planejado);
    if (apagado) {
      // Anel de músculo de outra rotina: o mesmo preenchimento, mas todo em cinza.
      const cinza = "#4b5563";
      if (pct >= 100 || planejado <= 0) return `conic-gradient(${cinza} 0% ${pct >= 100 ? 100 : 0}%, var(--surface-border) 0% 100%)`;
      const l = larguraBarra(pct);
      return `conic-gradient(${cinza} 0% ${l}%, var(--surface-border) ${l}% 100%)`;
    }
    const partes = partesPorMusculo.get(musculoId);
    const total = partes ? partes.a + partes.b + partes.c : 0;
    const segmentos = total > 0 ? partesParaSegmentos(partes!) : [{ valor: 1, cor: CORES_FAIXA.a }];

    const limite = pct <= 100 || planejado <= 0 ? larguraBarra(pct) : (planejado / feito) * 100;
    let acumulado = 0;
    const stops: string[] = [];
    for (const seg of segmentos) {
      if (seg.valor <= 0) continue;
      const inicio = acumulado;
      acumulado += (seg.valor / (total || 1)) * limite;
      stops.push(`${seg.cor} ${inicio}% ${acumulado}%`);
    }

    if (pct <= 100 || planejado <= 0) {
      stops.push(`var(--surface-border) ${limite}% 100%`);
      return `conic-gradient(${stops.join(", ")})`;
    }
    stops.push(`transparent ${limite}% 100%`);
    return `conic-gradient(${stops.join(", ")}), ${hachuraEstouro(COR_ALERTA)}`;
  }
</script>

{#snippet iconToggle()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17 3l4 4-4 4" />
    <path d="M21 7H7a4 4 0 0 0-4 4v1" />
    <path d="M7 21l-4-4 4-4" />
    <path d="M3 17h14a4 4 0 0 0 4-4v-1" />
  </svg>
{/snippet}
{#snippet iconExercicios()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M14.4 14.4 9.6 9.6" />
    <path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z" />
    <path d="m21.5 21.5-1.4-1.4" />
    <path d="M3.9 3.9 2.5 2.5" />
    <path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z" />
  </svg>
{/snippet}
{#snippet iconDistribuicao()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
    <path d="M22 12A10 10 0 0 0 12 2v10z" />
  </svg>
{/snippet}
{#snippet iconHistorico()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
{/snippet}
{#snippet iconNovaRotina()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3" />
    <rect x="9" y="2" width="6" height="4" rx="1" />
    <line x1="12" y1="11" x2="12" y2="17" />
    <line x1="9" y1="14" x2="15" y2="14" />
  </svg>
{/snippet}
{#snippet iconTreinoAvulso()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polygon points="13 2 3 14 11 14 11 22 21 10 13 10 13 2" />
  </svg>
{/snippet}
{#snippet iconEngrenagem()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
{/snippet}

<div class="container has-bottom-nav">
  <div class="header">
    <h1>Treino</h1>
    <button class="icon-btn" onclick={() => (mostrarMenuNovo = true)} aria-label="Novo">+</button>
  </div>

  {#if !carregouAlgumaVez}
    <!-- Espaço reservado dos cards de Séries e Grupos Musculares (tamanho aproximado). -->
    <div class="skeleton" style="height:112px; margin-bottom:var(--space-4); border-radius:var(--radius-lg)"></div>
    <div class="skeleton" style="height:140px; margin-bottom:var(--space-4); border-radius:var(--radius-lg)"></div>
  {:else}
    <div class="card-series">
      <p class="card-titulo">Séries</p>
      <div class="series-linha">
        {#if modoRestante}
          <span class="series-valor"><strong>{pctMeta(executado, programado).toFixed(0)}%</strong></span>
          <span class="series-restantes">
            {#if passouMeta(executado, programado)}
              <strong>{executado - programado}</strong> acima
            {:else}
              <strong>{restante(executado, programado)}</strong> restantes
            {/if}
          </span>
        {:else}
          <span class="series-valor"><strong>{executado}</strong> <span class="series-meta">/ {programado}</span></span>
          <span class="series-restantes">
            {#if passouMeta(executado, programado)}
              <strong>{executado - programado}</strong> acima
            {:else}
              <strong>{restante(executado, programado)}</strong> restantes
            {/if}
          </span>
        {/if}
      </div>
      <div class="barra-wrap-grande">
        <div class="barra-grande" style={`width:${larguraBarra(pctMeta(executado, programado))}%; background:#fff;`}></div>
      </div>
    </div>

    <div class="card-musculos">
      <button type="button" class="toggle-btn" onclick={() => (modoRestante = !modoRestante)} aria-label="Alternar exibição">
        {@render iconToggle()}
      </button>
      {#if !aneisMusculos.length}
        <p class="card-titulo">Grupos Musculares</p>
        <p class="muted">Nenhum músculo planejado ainda — adicione exercícios às rotinas.</p>
      {:else}
        <div class="musculos-grid" use:arrastarComMouse>
          {#each aneisMusculos as item (item.musculo.id)}
            <div class="musculo-col" class:apagado={item.apagado}>
              <p class="musculo-nome">{item.musculo.nome}</p>
              <div
                class="musculo-anel"
                style={`background: ${gradienteFadiga(item.musculo.id, item.feito, item.planejado, item.apagado)};`}
              >
                <div class="musculo-anel-centro">
                  {#if modoRestante && passouMeta(item.feito, item.planejado)}
                    <strong>{pctMeta(item.feito, item.planejado).toFixed(0)}%</strong>
                    <span class="musculo-meta">{(item.feito - item.planejado).toFixed(0)} acima</span>
                  {:else if modoRestante}
                    <strong>{pctMeta(item.feito, item.planejado).toFixed(0)}%</strong>
                    <span class="musculo-meta">{restante(item.feito, item.planejado).toFixed(0)} rest.</span>
                  {:else}
                    <strong>{item.feito.toFixed(0)}</strong>
                    <span class="musculo-meta">/{item.planejado.toFixed(0)}</span>
                  {/if}
                </div>
              </div>
              <p class="musculo-rotina">{item.rotina ?? ""}</p>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  <div class="quick-actions">
    <button class="quick-btn" onclick={() => navigate("/treino/distribuicao")}>
      <span class="quick-btn-label">Distribuição</span>
      {@render iconDistribuicao()}
    </button>
    <button class="quick-btn" onclick={() => navigate("/treino/exercicios")}>
      <span class="quick-btn-label">Exercícios</span>
      {@render iconExercicios()}
    </button>
    <button class="quick-btn" onclick={() => navigate("/treino/historico")}>
      <span class="quick-btn-label">Histórico</span>
      {@render iconHistorico()}
    </button>
    <button class="quick-btn" onclick={() => navigate("/treino/parametrizacao")}>
      <span class="quick-btn-label">Parâmetros</span>
      {@render iconEngrenagem()}
    </button>
  </div>

  <p class="rotinas-titulo">Rotinas</p>

  {#if !carregouAlgumaVez}
    {#each [0, 1, 2] as i (i)}
      <div class="skeleton" style="height:164px; margin-bottom:var(--space-4); border-radius:var(--radius-lg)"></div>
    {/each}
  {:else if erroCarregar}
    <p class="erro">Erro ao carregar: {erroCarregar}</p>
  {:else if !treinos.length}
    <p class="muted">Nenhuma rotina ainda. Crie a primeira.</p>
  {:else}
    {#each treinos as treino, i (treino.id)}
      {@const status = statusPorTreino.get(treino.id) ?? { tipo: "normal" }}
      {@const diaEfetivo = diaEfetivoDeStatus(treino, status)}
      {@const destacada = i === 0 && treino.id === destacadaId}
      {@const ehHoje = diaEfetivo === hojeSemana}
      {@const concluidaHoje = concluidosHoje.has(treino.id)}
      <div
        class="rotina-item"
        role="button"
        tabindex="0"
        onclick={() => navigate(`/treino/rotina/${treino.id}/ver`)}
        onkeydown={(e) => e.key === "Enter" && navigate(`/treino/rotina/${treino.id}/ver`)}
      >
        {#if destacada && status.tipo === "normal" && !(ehHoje && concluidaHoje)}
          {@const dataCard = somarDias(hojeISO(), (diaEfetivo! - hojeSemana + 7) % 7)}
          <div class="canto-superior" role="presentation" onclick={(e) => e.stopPropagation()}>
            <TreinoAjusteDiaFluxo data={dataCard} onMudou={carregar} />
          </div>
        {/if}
        <div class="card-header">
          <h2 class:nome-neutro={!destacada}>
            {treino.nome_treino}
            {#if treino.dia_semana != null}
              <span class="dia-tag">{labelDiaSemanaRelativo(treino.dia_semana)}</span>
            {/if}
          </h2>
        </div>
        {#if status.tipo !== "normal"}
          <div class="status-semana" role="presentation" onclick={(e) => e.stopPropagation()}>
            <span class="status-semana-texto">
              {status.tipo === "reagendado" ? `Reagendado para ${labelDiaSemanaRelativo(status.novoDia)}` : "Cancelado essa semana"}
            </span>
            <button type="button" class="status-semana-link" disabled={revertendo === treino.id} onclick={() => reverter(treino)}>
              Reverter
            </button>
            <button type="button" class="status-semana-link" onclick={() => (mostrarMudarDiaDireto = true)}> Mudar </button>
          </div>
        {/if}
        <p class="preview">{preview(treino)}</p>
        {#if destacada}
          {#if status.tipo !== "normal"}
            <Button onclick={(e) => { e.stopPropagation(); navigate(`/treino/log/${treino.id}`); }}>Iniciar Rotina</Button>
          {:else if ehHoje && concluidaHoje}
            <Button variant="secondary" onclick={(e) => { e.stopPropagation(); acaoConfirmacao = { tipo: "reiniciar", treino }; }}>Concluído</Button>
          {:else if ehHoje}
            <Button onclick={(e) => { e.stopPropagation(); navigate(`/treino/log/${treino.id}`); }}>Iniciar Rotina</Button>
          {:else}
            <Button onclick={(e) => { e.stopPropagation(); acaoConfirmacao = { tipo: "iniciar", treino }; }}>Próxima rotina</Button>
          {/if}
        {:else}
          <button type="button" class="iniciar-secundario" onclick={(e) => { e.stopPropagation(); navigate(`/treino/log/${treino.id}`); }}>Iniciar Rotina</button>
        {/if}
      </div>
    {/each}
  {/if}
</div>

{#if mostrarMudarDiaDireto}
  <TreinoMudarDiaSheet
    data={hojeISO()}
    onFechar={() => (mostrarMudarDiaDireto = false)}
    onSalvo={() => {
      mostrarMudarDiaDireto = false;
      void carregar();
    }}
  />
{/if}

{#if mostrarMenuNovo}
  <ActionSheet
    onFechar={() => (mostrarMenuNovo = false)}
    opcoes={[
      { label: "Nova Rotina", subtitulo: "Cadastro completo, com dias e metas", icon: iconNovaRotina, onSelect: () => navigate("/treino/rotina/nova") },
      { label: "Treino Avulso", subtitulo: "Sessão livre de hoje, sem rotina fixa", icon: iconTreinoAvulso, onSelect: () => navigate("/treino/avulso") },
    ]}
  />
{/if}

{#if acaoConfirmacao}
  <ConfirmDialog
    titulo={acaoConfirmacao.tipo === "reiniciar" ? "Deseja reiniciar a rotina?" : "Deseja iniciar a rotina?"}
    textoConfirmar={acaoConfirmacao.tipo === "reiniciar" ? "Reiniciar" : "Iniciar"}
    destrutivo={false}
    onConfirmar={confirmarAcao}
    onCancelar={() => (acaoConfirmacao = null)}
  />
{/if}

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    padding-top: max(var(--space-4), env(safe-area-inset-top, 0px));
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-4);
  }
  .header h1 {
    font-size: var(--font-size-lg);
    margin: 0;
  }
  .icon-btn {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: none;
    color: var(--color-primary);
    font-size: 28px;
    line-height: 1;
    cursor: pointer;
  }
  .card-series,
  .card-musculos {
    position: relative;
    background: var(--surface-card);
    border-radius: var(--radius-lg);
    padding: var(--space-4);
    box-shadow: var(--shadow-card);
    margin-bottom: var(--space-4);
  }
  .card-titulo {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-base);
    color: var(--surface-muted);
  }
  .series-linha {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: var(--space-3);
  }
  .series-valor {
    font-size: var(--font-size-lg);
  }
  .series-valor strong {
    font-size: 22px;
  }
  .series-meta {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .series-restantes {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .barra-wrap-grande {
    height: 10px;
    background: var(--surface-border);
    border-radius: 6px;
    overflow: hidden;
  }
  .barra-grande {
    height: 100%;
    border-radius: 6px;
  }
  .toggle-btn {
    position: absolute;
    top: var(--space-4);
    right: var(--space-4);
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: none;
    background: var(--surface-bg);
    color: var(--surface-fg);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .toggle-btn svg {
    width: 16px;
    height: 16px;
  }
  .musculos-grid {
    display: flex;
    gap: var(--space-3);
    width: calc(100% - 40px);
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    user-select: none;
  }
  .musculos-grid::-webkit-scrollbar {
    display: none;
  }
  .musculo-col {
    flex: 0 0 calc((100% - 2 * var(--space-3)) / 3);
    min-width: 0;
    scroll-snap-align: start;
  }
  .musculo-nome {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--surface-fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: center;
  }
  .musculo-meta {
    color: var(--surface-muted);
  }
  /* Músculo de outra rotina (não a próxima): tudo mais apagado. */
  .musculo-col.apagado .musculo-nome,
  .musculo-col.apagado .musculo-anel {
    opacity: 0.55;
  }
  /* Nome da rotina embaixo do anel: pequeno e discreto; a linha sempre ocupa espaço (altura igual com ou sem nome). */
  .musculo-rotina {
    margin: var(--space-1) 0 0;
    min-height: 12px;
    font-size: 9px;
    line-height: 12px;
    color: var(--surface-muted);
    opacity: 0.75;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .musculo-anel {
    position: relative;
    width: 76px;
    height: 76px;
    margin: 0 auto;
    border-radius: 50%;
  }
  .musculo-anel-centro {
    position: absolute;
    inset: 8px;
    border-radius: 50%;
    background: var(--surface-card);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1.2;
  }
  .musculo-anel-centro strong {
    font-size: 14px;
    color: var(--surface-fg);
  }
  .musculo-anel-centro .musculo-meta {
    font-size: 10px;
  }
  .quick-actions {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-5);
  }
  .quick-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-1);
    border-radius: var(--radius-md);
    border: 1px solid var(--surface-border);
    background: var(--surface-card);
    color: var(--surface-fg);
    cursor: pointer;
  }
  .quick-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .quick-btn-label {
    max-width: 100%;
    font-size: 12px;
    font-weight: 400;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .quick-btn svg {
    width: 20px;
    height: 20px;
  }
  .rotinas-titulo {
    font-weight: 600;
    margin: 0 0 var(--space-3);
  }
  .rotina-item {
    position: relative;
    cursor: pointer;
    background: var(--surface-card);
    padding: var(--space-4);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
    margin-bottom: var(--space-4);
  }
  .canto-superior {
    position: absolute;
    top: var(--space-3);
    right: var(--space-3);
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .status-semana {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin: 0 0 var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--color-secondary) 12%, var(--surface-bg));
  }
  .status-semana-texto {
    flex: 1;
    min-width: 0;
    font-size: var(--font-size-sm);
    color: var(--color-secondary);
  }
  .status-semana-link {
    flex-shrink: 0;
    border: none;
    background: none;
    color: var(--color-secondary);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
    padding: 0;
  }
  .status-semana-link:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .iniciar-secundario {
    width: 100%;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    border: 1px dashed var(--surface-border);
    background: none;
    color: var(--color-primary);
    font-weight: 600;
    font-size: var(--font-size-base);
    font-family: inherit;
    cursor: pointer;
  }
  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-2);
  }
  .card-header h2 {
    font-size: var(--font-size-lg);
    margin: 0;
  }
  .nome-neutro {
    color: var(--surface-muted);
  }
  .dia-tag {
    font-size: var(--font-size-sm);
    font-weight: 400;
    color: var(--surface-muted);
    margin-left: var(--space-1);
  }
  .preview {
    color: var(--surface-muted);
    font-size: var(--font-size-base);
    margin: 0 0 var(--space-3);
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .muted {
    color: var(--surface-muted);
  }
  .erro {
    color: var(--color-danger);
  }
</style>
