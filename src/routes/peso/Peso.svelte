<script lang="ts">
  import { aguardarCarga } from "../../lib/prontidao.svelte";
  import { Chart } from "../../lib/chartLinha";
  import { fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { navigate, router, voltar } from "../../lib/router.svelte";
  import { toISODate, parseISODate, hojeISO } from "../../lib/dates";
  import {
    getPesosDoPeriodo,
    getMeta,
    listMetaHistorico,
    getUltimoPeso,
    getPesoMedioAtual,
    calcularMediaMovelSerie,
    calcularLinhaMetaPorDia,
    suavizarDegraus,
    calcularMetaFimSemanaPorDia,
    getObservacaoMeta,
    getDiasComFoto,
    type PesoRegistro,
    type PesoMeta,
    type PesoMetaHistorico,
  } from "../../lib/pesoApi";
  import { getDiasComTreino, listTreinos, DIAS_SEMANA_ABREV } from "../../lib/treinoApi";
  import { cacheInvalidacao } from "../../lib/offline/cache.svelte";
  import {
    lerMostrarPesoVariacao,
    lerInformarTreino,
    lerDestacarRegistro,
    lerFiltrosAplicados,
    type FiltroPeriodo,
  } from "../../lib/pesoGraficoPrefs";
  import PesoDiaSheet from "./PesoDiaSheet.svelte";
  import PesoMetaFormSheet from "./PesoMetaFormSheet.svelte";
  import PesoGraficoTelaCheia from "./PesoGraficoTelaCheia.svelte";
  import { calcularBlocosVariacaoSemanal, desenharVariacaoSemanal } from "../../lib/pesoVariacaoSemanal";
  import WheelPicker from "../../components/WheelPicker.svelte";
  import AlertDialog from "../../components/AlertDialog.svelte";

  const COR_PESO = "#5eead4";
  const COR_TREINO = "#f87171";
  const COR_META = "rgba(248, 113, 113, 0.5)";

  interface Periodo {
    valor: string;
    label: string;
    dias: number | null;
  }

  const PERIODOS: Periodo[] = [
    { valor: "7d", label: "1 semana", dias: 7 },
    { valor: "1m", label: "1 mês", dias: 30 },
    { valor: "3m", label: "3 meses", dias: 90 },
    { valor: "6m", label: "6 meses", dias: 182 },
    { valor: "1a", label: "1 ano", dias: 365 },
    { valor: "tudo", label: "Tudo", dias: null },
  ];

  const MESES = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];
  const DIAS_ABREV = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  let mesBase = $state(new Date());
  let pesos = $state<PesoRegistro[]>([]);
  /** Data -> nome da rotina executada nesse dia (treino_registros), pro nome pequeno no calendário. */
  let diasComTreino = $state<Map<string, string>>(new Map());
  /** Dias do mês visível com pelo menos uma foto de acompanhamento — só marca o indicador na
   * grade, as imagens em si só carregam ao abrir o dia. */
  let diasComFoto = $state<Set<string>>(new Set());
  /** Dia da semana -> nome da rotina agendada (independente de ter sido feita) — só usado pra
   * destacar dias FUTUROS com rotina prevista; dias passados/hoje sem registro real não usam isso,
   * o destaque de treino "some" se o dia passar sem ninguém ter registrado o treino. */
  let treinoPorDiaSemana = $state<Map<number, string>>(new Map());
  let loading = $state(true);

  async function carregarRotinaSemana() {
    try {
      const treinos = await listTreinos();
      treinoPorDiaSemana = new Map(
        treinos.filter((t) => t.dia_semana != null).map((t) => [t.dia_semana as number, t.nome_treino]),
      );
    } catch {
      // informativo — sem isso só deixa de destacar dias futuros, calendário continua funcionando
    }
  }

  aguardarCarga(carregarRotinaSemana());

  /** Deriva do path (não de estado local) pra que o botão "voltar" do navegador feche o modal, ou reabra ao voltar de uma tela navegada a partir dele (ex: link "Dia de X"). */
  const diaSelecionado = $derived.by(() => {
    const m = router.path.match(/^\/peso\/dia\/(\d{4}-\d{2}-\d{2})$/);
    return m ? m[1] : null;
  });

  let periodo = $state<Periodo>(PERIODOS[0]);
  /** Inclui 6 dias de "aquecimento" antes do período pedido, só pra a média móvel do primeiro dia visível já ter janela cheia. */
  let pesosGraficoBruto = $state<PesoRegistro[]>([]);
  let dataInicioGrafico = $state("");
  let diasComTreinoGrafico = $state<Set<string>>(new Set());
  /** Data -> nome da rotina, pro tooltip do gráfico (mesma info de diasComTreino, mas escopada ao período do gráfico). */
  let diasComTreinoNomeGrafico = $state<Map<string, string>>(new Map());
  let loadingGrafico = $state(true);
  let mostrarFiltro = $state(false);
  let mostrarGraficoCheio = $state(false);

  /** "diário" = peso bruto de cada dia; "média" = média móvel dos últimos 7 dias em cada dia (padrão de mercado — MacroFactor, Trendweight etc.). Qual dos dois abre por padrão é configurável
   * em "Meta" > "Visualização padrão do gráfico" (PesoMetaFormSheet.svelte), guardado direto no
   * dispositivo (mesma chave lida ali). */
  const CHAVE_MODO_GRAFICO_PADRAO = "fitforge_peso_modo_grafico_padrao";
  let modoGrafico = $state<"diario" | "media">(
    typeof localStorage !== "undefined" && localStorage.getItem(CHAVE_MODO_GRAFICO_PADRAO) === "media" ? "media" : "diario",
  );

  function selecionarModoGrafico(m: "diario" | "media") {
    modoGrafico = m;
  }

  /** 3 itens de exibição do gráfico + filtros em que valem (Meta > Parametrização do gráfico, ver
   * pesoGraficoPrefs.ts). Diferente de CHAVE_MODO_GRAFICO_PADRAO (que só semeia o estado inicial,
   * de propósito): essas regras valem pra CADA cálculo enquanto a tela de Peso estiver aberta,
   * então precisam ser $state e relidas quando o modal de Meta fecha — senão mudar a config não
   * refletia até recarregar a página inteira. */
  let mostrarPesoVariacaoPref = $state(lerMostrarPesoVariacao());
  let informarTreinoPref = $state(lerInformarTreino());
  let destacarRegistroPref = $state(lerDestacarRegistro());
  let filtrosAplicadosPref = $state<Set<FiltroPeriodo>>(lerFiltrosAplicados());

  /** "Acumulada" (padrão) ou "Média" pro card "Variação" — ver Meta > Parametrização do gráfico.
   * Mesmo motivo das prefs de exibição acima: $state, relida ao fechar o modal de Meta. */
  const CHAVE_TIPO_VARIACAO = "fitforge_peso_tipo_variacao";
  function lerTipoVariacaoPref(): "acumulada" | "media" {
    return typeof localStorage !== "undefined" && localStorage.getItem(CHAVE_TIPO_VARIACAO) === "media" ? "media" : "acumulada";
  }
  let tipoVariacaoPref = $state<"acumulada" | "media">(lerTipoVariacaoPref());

  let meta = $state<PesoMeta | null>(null);
  let metaHistorico = $state<PesoMetaHistorico[]>([]);
  let mostrarFormMeta = $state(false);

  const CHAVE_META_VISIVEL = "fitforge_peso_meta_visivel";
  let metaVisivel = $state(typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE_META_VISIVEL) === "1" : false);

  /** Toque no card "Variação": liga/desliga as linhas verticais com a variação de cada semana (7 em 7 dias) no gráfico. */
  const CHAVE_VARIACAO_SEMANAL = "fitforge_peso_variacao_semanal_visivel";
  let mostrarVariacaoSemanal = $state(typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE_VARIACAO_SEMANAL) === "1" : false);

  function alternarVariacaoSemanal() {
    mostrarVariacaoSemanal = !mostrarVariacaoSemanal;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CHAVE_VARIACAO_SEMANAL, mostrarVariacaoSemanal ? "1" : "0");
    }
  }

  function alternarMetaVisivel() {
    metaVisivel = !metaVisivel;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CHAVE_META_VISIVEL, metaVisivel ? "1" : "0");
    }
  }

  /** Igual à Home: sempre o histórico completo, independente do período/filtro escolhido no
   * gráfico — sem isso, um intervalo sem se pesar maior que o filtro selecionado (ex: 20 dias sem
   * registro com o filtro "1 semana" ativo) deixava esses 3 cards em branco mesmo com histórico
   * disponível, divergindo da Home com os mesmos dados. */
  let ultimoPeso = $state<number | null>(null);
  let pesoMedioAtual = $state<number | null>(null);

  /** Histórico COMPLETO de peso (independente do período/filtro escolhido no gráfico) — usado só
   * pra trilhar a âncora da linha de meta (metaAlvoPorPonto). Sem isso, a âncora só enxergava o
   * que estava visível no filtro (ex: "1 semana"), então reancorava sempre bem no início da janela
   * visível — e como o primeiro marco semanal cai perto do fim de uma janela de 7 dias, a linha
   * "saltava" pro peso atual quase toda vez que a tela abria. */
  let pesosCompletos = $state<PesoRegistro[]>([]);

  /** Observação de "ajustar rota" (ver getObservacaoMeta em pesoApi.ts) — quando a média real
   * desvia além do ritmo máximo tolerado, pra qualquer lado. */
  let mostrarObservacaoMeta = $state(false);
  let observacaoMeta = $state<{ desvioPct: number; direcao: "acima" | "abaixo"; mediaKg: number; metaKg: number; limitePct: number } | null>(null);

  /** Mensagem do aviso de desvio da meta semanal (média de hoje vs meta de hoje) — mostrada no modal. */
  const textoObservacaoMeta = $derived(
    observacaoMeta
      ? `Sua média (${formatPeso(observacaoMeta.mediaKg)} kg) está ${formatPeso(Math.abs(observacaoMeta.mediaKg - observacaoMeta.metaKg))} kg (${Math.abs(observacaoMeta.desvioPct).toFixed(1).replace(".", ",")}%) ${observacaoMeta.direcao === "acima" ? "acima" : "abaixo"} da meta semanal de hoje (${formatPeso(observacaoMeta.metaKg)} kg) — hora de ajustar a rota (dieta, treino, cardio).`
      : null,
  );

  /** Falso só até a PRIMEIRA carga de meta/último peso/média terminar — os 4 cards de resumo
   * mostram um quadrado de carregamento (do tamanho exato do valor) enquanto isso, em vez de "—"
   * e depois o número, e recargas seguintes (peso novo salvo etc.) nunca voltam a esse estado. */
  let metaCarregada = $state(false);

  async function buscarMeta() {
    const [metaCarregadaRes, historico, ultimo, media, pesosTudo, observacao] = await Promise.all([
      getMeta(),
      listMetaHistorico(),
      getUltimoPeso(),
      getPesoMedioAtual(),
      getPesosDoPeriodo("1900-01-01", hojeISO()),
      getObservacaoMeta(),
    ]);
    return { metaCarregadaRes, historico, ultimo, media, pesosTudo, observacao };
  }

  function aplicarMeta(r: Awaited<ReturnType<typeof buscarMeta>>) {
    meta = r.metaCarregadaRes;
    metaHistorico = r.historico;
    ultimoPeso = r.ultimo;
    pesoMedioAtual = r.media;
    pesosCompletos = r.pesosTudo;
    observacaoMeta = r.observacao;
    metaCarregada = true;
  }

  async function carregarMeta() {
    try {
      aplicarMeta(await buscarMeta());
    } finally {
      metaCarregada = true;
    }
  }

  aguardarCarga(carregarMeta());

  const mesLabel = $derived(`${MESES[mesBase.getMonth()]} ${mesBase.getFullYear()}`);
  const mesInicio = $derived(new Date(mesBase.getFullYear(), mesBase.getMonth(), 1));
  const mesFim = $derived(new Date(mesBase.getFullYear(), mesBase.getMonth() + 1, 0));

  /** `comSkeleton`: só na troca de mês (os dias exibidos passam a ser de OUTRO mês, então a grade
   * vira quadradinhos de carregamento até chegar). Recargas do mesmo mês (peso novo salvo etc.)
   * mantêm a grade atual na tela e só trocam os valores quando chegam — nada some nem reflui. */
  async function buscarMes() {
    const dataInicio = toISODate(mesInicio);
    const dataFim = toISODate(mesFim);
    const [listaPesos, listaTreinos, diasFoto] = await Promise.all([
      getPesosDoPeriodo(dataInicio, dataFim),
      getDiasComTreino(dataInicio, dataFim),
      getDiasComFoto(dataInicio, dataFim),
    ]);
    return { listaPesos, listaTreinos, diasFoto };
  }

  function aplicarMes(r: Awaited<ReturnType<typeof buscarMes>>) {
    pesos = r.listaPesos;
    diasComTreino = new Map(r.listaTreinos.map((t) => [t.data, t.treinoNome]));
    diasComFoto = r.diasFoto;
    loading = false;
  }

  async function carregar(comSkeleton = false) {
    if (comSkeleton) loading = true;
    aplicarMes(await buscarMes());
  }

  aguardarCarga(carregar());

  /** Nunca volta `loadingGrafico` pra true depois da primeira carga: trocar o período ou receber
   * um peso novo mantém o gráfico atual na tela (a área tem altura fixa) e só redesenha quando os
   * dados novos chegam — antes o gráfico inteiro sumia e voltava, empurrando a tela toda. */
  async function buscarGrafico() {
    const hoje = new Date();
    const dataInicio = periodo.dias == null ? "1900-01-01" : toISODate(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - periodo.dias));
    // Busca 6 dias a mais antes do início pedido, só pra a média móvel do primeiro dia visível já ter janela cheia.
    const dataInicioBusca =
      periodo.dias == null ? dataInicio : toISODate(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - periodo.dias - 6));
    const dataFim = hojeISO();
    const [listaPesos, listaTreinos] = await Promise.all([
      getPesosDoPeriodo(dataInicioBusca, dataFim),
      getDiasComTreino(dataInicio, dataFim),
    ]);
    return { listaPesos, listaTreinos, dataInicio };
  }

  function aplicarGrafico(r: Awaited<ReturnType<typeof buscarGrafico>>) {
    pesosGraficoBruto = r.listaPesos;
    dataInicioGrafico = r.dataInicio;
    diasComTreinoGrafico = new Set(r.listaTreinos.map((t) => t.data));
    diasComTreinoNomeGrafico = new Map(r.listaTreinos.map((t) => [t.data, t.treinoNome]));
    loadingGrafico = false;
  }

  async function carregarGrafico() {
    aplicarGrafico(await buscarGrafico());
  }

  /** Recarga depois de salvar/excluir um peso: busca TUDO (mês, gráfico, meta/cards) e só então
   * aplica tudo junto, de forma síncrona — uma única renderização e UM redesenho do gráfico. Antes
   * eram 3 recargas independentes terminando em momentos diferentes: o calendário atualizava, depois
   * o gráfico redesenhava, depois a linha de meta e os cards mudavam (cada uma com dados em
   * estágios diferentes), o que aparecia como a tela "tremendo". */
  async function carregarTudo() {
    const mesAntes = mesLabel;
    const periodoAntes = periodo.valor;
    try {
      const [m, g, me] = await Promise.all([buscarMes(), buscarGrafico(), buscarMeta()]);
      // Mês/período trocados no meio da espera: essa troca já disparou a própria carga.
      if (mesAntes !== mesLabel || periodoAntes !== periodo.valor) return;
      aplicarMes(m);
      aplicarGrafico(g);
      aplicarMeta(me);
    } catch {
      // mantém o que já está na tela
    }
  }

  aguardarCarga(carregarGrafico());

  /** A aba Peso fica sempre montada (ver App.svelte) -- sem isso, registrar um peso novo (ex: o
   * de hoje) não refletia aqui até recarregar a página inteira: carregar/carregarGrafico/
   * carregarMeta só rodavam uma vez, no primeiro mount, e nada aqui observava a invalidação do
   * cache disparada por salvarPeso (invalidarNamespace("peso")) -- a linha de meta, por exemplo,
   * ficava parada no último dia visto antes do registro. Mesmo padrão já usado em Rotinas.svelte. */
  let versaoPesoVista = cacheInvalidacao.versao("peso");
  $effect(() => {
    const versaoAtual = cacheInvalidacao.versao("peso");
    if (versaoAtual !== versaoPesoVista) {
      versaoPesoVista = versaoAtual;
      void carregarTudo();
    }
  });

  /** Sentido da última troca de mês (1 = avançou, -1 = voltou) — só pra animação da grade saber
   * de que lado deslizar (ver `direcaoMes` no template). */
  let direcaoMes = $state(1);

  function trocarMes(delta: number) {
    direcaoMes = delta;
    mesBase = new Date(mesBase.getFullYear(), mesBase.getMonth() + delta, 1);
    void carregar(true);
  }

  /** Arrastar a grade do calendário pros lados troca de mês — sem pointer capture, pra não
   * atrapalhar o toque numa célula (abrirDia): sem arrasto de verdade, o pointerup acontece bem
   * perto do pointerdown e nenhum trocarMes é chamado. */
  let arrasteMesInicioX = $state<number | null>(null);

  function iniciarArrasteMes(e: PointerEvent): void {
    arrasteMesInicioX = e.clientX;
  }

  function finalizarArrasteMes(e: PointerEvent): void {
    if (arrasteMesInicioX == null) return;
    const delta = e.clientX - arrasteMesInicioX;
    arrasteMesInicioX = null;
    const LIMIAR_ARRASTE = 50;
    if (delta > LIMIAR_ARRASTE) trocarMes(-1);
    else if (delta < -LIMIAR_ARRASTE) trocarMes(1);
  }

  function selecionarPeriodo(p: Periodo) {
    periodo = p;
    void carregarGrafico();
  }

  function selecionarPeriodoPorValor(valor: string) {
    const p = PERIODOS.find((item) => item.valor === valor);
    if (p) selecionarPeriodo(p);
  }

  const pesosPorData = $derived.by(() => {
    const mapa = new Map<string, number>();
    for (const p of pesos) mapa.set(p.data, p.peso);
    return mapa;
  });

  /** Grade do mês: células vazias antes do dia 1 (pra alinhar com o dia da semana), depois um item por dia do mês. */
  const celulas = $derived.by(() => {
    const totalDias = mesFim.getDate();
    const primeiroDiaSemana = (mesInicio.getDay() + 6) % 7; // 0=Seg..6=Dom
    const lista: ({ dia: number; iso: string; peso: number | null; nomeTreino: string | null; temFoto: boolean } | null)[] = [];
    for (let i = 0; i < primeiroDiaSemana; i++) lista.push(null);
    const hoje = hojeISO();
    for (let dia = 1; dia <= totalDias; dia++) {
      const data = new Date(mesBase.getFullYear(), mesBase.getMonth(), dia);
      const iso = toISODate(data);
      const nomeTreino = diasComTreino.get(iso) ?? (iso > hoje ? (treinoPorDiaSemana.get(data.getDay()) ?? null) : null);
      lista.push({ dia, iso, peso: pesosPorData.get(iso) ?? null, nomeTreino, temFoto: diasComFoto.has(iso) });
    }
    return lista;
  });

  function formatDataCurta(iso: string): string {
    const [, m, d] = iso.split("-");
    return `${d}/${m}`;
  }

  function dataExibicao(p: PesoRegistro): string {
    return p.data;
  }

  /** Um dia com peso registrado dentro do período pedido (sem o "aquecimento" usado só pra a média móvel ter janela cheia). */
  const pesosGrafico = $derived.by(() => pesosGraficoBruto.filter((p) => p.data >= dataInicioGrafico));

  /** Média móvel dos últimos 7 dias em cada dia do período, calculada com o "aquecimento" pra o primeiro ponto já ter janela cheia quando possível. */
  const mediaMovelGrafico = $derived.by(() =>
    calcularMediaMovelSerie(pesosGraficoBruto).filter((p) => p.data >= dataInicioGrafico),
  );

  /** Pontos efetivamente plotados no gráfico principal, conforme o modo escolhido — mesmas datas nos dois modos, só muda se o peso é bruto ou suavizado. */
  const pontosGrafico = $derived.by(() => (modoGrafico === "media" ? mediaMovelGrafico : pesosGrafico));

  function formatPeso(valor: number): string {
    return valor.toFixed(1).replace(".", ",");
  }

  /** Último peso bruto registrado — histórico completo (ver ultimoPeso acima), não limitado ao
   * período/filtro do gráfico. */
  const pesoAtualTexto = $derived(ultimoPeso != null ? `${formatPeso(ultimoPeso)} kg` : "—");

  /** Card "Peso média": móvel dos últimos 7 dias (histórico completo, mesmo critério de sempre). */
  const mediaAtualTexto = $derived(pesoMedioAtual != null ? `${formatPeso(pesoMedioAtual)} kg` : "—");
  const mediaAtualLabel = "Média diária";

  /** "Meta Semanal" por dia — fonte única compartilhada com o card (calcularLinhaMetaPorDia em
   * pesoApi.ts). Roda sobre TODO o histórico (`pesosCompletos`), não sobre o período visível —
   * senão a linha reiniciava sempre no primeiro dia visível do filtro escolhido. */
  const metaAlvoCompletoPorData = $derived.by(() => {
    if (!metaHistorico.length || !pesosCompletos.length) return null;
    return calcularLinhaMetaPorDia(pesosCompletos, metaHistorico);
  });

  /** Valor exibido no card "Meta semanal": o ALVO FINAL da semana vigente (pra onde a linha está
   * indo), não o ponto de hoje nela — diferente de metaAlvoCompletoPorData, que interpola o
   * caminho até lá pro gráfico. */
  const metaSemanalValor = $derived.by(() => {
    if (!metaHistorico.length || !pesosCompletos.length) return null;
    const mapa = calcularMetaFimSemanaPorDia(pesosCompletos, metaHistorico);
    if (!mapa.size) return null;
    const datas = Array.from(mapa.keys()).sort();
    const ultima = datas[datas.length - 1];
    return ultima != null ? (mapa.get(ultima) ?? null) : null;
  });

  /** Valor exibido no card "Meta semanal": ritmo da meta ATUAL em cima da média real de hoje —
   * independente do histórico usado no gráfico, sempre reflete a meta vigente agora. */
  const metaSemanalTexto = $derived.by(() => {
    if (!meta) return "Sem meta";
    if (meta.tipo === "manutencao") return meta.pesoAlvo != null ? `${formatPeso(meta.pesoAlvo)} kg` : "Sem meta";
    return metaSemanalValor != null ? `${formatPeso(metaSemanalValor)} kg` : "Sem meta";
  });

  /** "Acumulada" (padrão) = direto do primeiro pro último registro do período inteiro.
   * "Média" = a mesma variação acumulada dividida pelo número de semanas do período (dias entre
   * o primeiro e o último registro ÷ 7, fracionário) — dá o ritmo médio real por semana,
   * configurável em Meta > Parametrização do gráfico. */
  function variacaoPct(primeiro: number, ultimo: number): number | null {
    if (primeiro === 0) return null;
    return ((ultimo - primeiro) / primeiro) * 100;
  }

  function variacaoMediaSemanal(pontos: PesoRegistro[]): number | null {
    if (pontos.length < 2) return null;
    const acumulada = variacaoPct(pontos[0].peso, pontos[pontos.length - 1].peso);
    if (acumulada == null) return null;
    const dias = (parseISODate(pontos[pontos.length - 1].data).getTime() - parseISODate(pontos[0].data).getTime()) / 86_400_000;
    const semanas = dias / 7;
    if (semanas <= 0) return null;
    return acumulada / semanas;
  }

  /** Variação % de peso no período do filtro aplicado no gráfico (periodo) — sempre a partir da
   * MÉDIA MÓVEL de 7 dias (nunca do peso bruto de um dia isolado, que é ruidoso demais pra
   * comparar dois pontos: água, horário da pesagem etc.), independente do modo diário/média
   * escolhido pro DESENHO da linha. null sem pelo menos 2 pontos de média móvel no período. */
  const variacaoPeriodo = $derived.by(() => {
    if (mediaMovelGrafico.length < 2) return null;
    if (tipoVariacaoPref === "media") return variacaoMediaSemanal(mediaMovelGrafico);
    return variacaoPct(mediaMovelGrafico[0].peso, mediaMovelGrafico[mediaMovelGrafico.length - 1].peso);
  });
  const variacaoPeriodoTexto = $derived(
    variacaoPeriodo == null ? "—" : `${variacaoPeriodo > 0 ? "+" : ""}${variacaoPeriodo.toFixed(1).replace(".", ",")}%`,
  );

  /** Semanas (blocos de 7 dias a partir do último ponto) com a variação da média móvel — ver lib/pesoVariacaoSemanal. */
  const blocosVariacaoSemanal = $derived.by(() =>
    // Só até 1 ano: em "Tudo" (anos de histórico) as colunas não comportam os blocos, então não desenha.
    mostrarVariacaoSemanal && periodo.dias != null
      ? calcularBlocosVariacaoSemanal(pontosGrafico, pesosCompletos, periodo.dias <= 90 ? 7 : 28)
      : null,
  );

  /** Recorte de metaAlvoCompletoPorData pros dias efetivamente exibidos no período/filtro
   * escolhido — mesma ordem/tamanho de mediaMovelGrafico, pra alinhar com pontosGrafico. */
  const metaAlvoPorPonto = $derived.by(() => {
    const mapa = metaAlvoCompletoPorData;
    if (!mapa || !mediaMovelGrafico.length) return null;
    return mediaMovelGrafico.map((p) => mapa.get(p.data) ?? null);
  });

  /** Linha da meta no gráfico: o histórico real ponto a ponto (metaAlvoPorPonto), sem simplificar
   * pra uma reta — as quebras/curvas refletem mudanças reais de meta ao longo do tempo. */
  const metaLinha = $derived.by(() => {
    const alvos = metaVisivel ? metaAlvoPorPonto : null;
    if (!alvos || !alvos.length || pontosGrafico.length < 2 || alvos.length !== pontosGrafico.length) return null;
    return alvos;
  });

  /** Se o filtro de período atual está marcado em "Filtros que serão aplicados" (Meta >
   * Parametrização do gráfico) — fora dele, nenhum dos 3 itens de exibição aparece, não importa o
   * estado do checkbox de cada um (eles só valem DENTRO dos filtros marcados aqui). */
  const periodoNoFiltro = $derived(filtrosAplicadosPref.has(periodo.valor as FiltroPeriodo));

  /** "Adicionar peso/variação no gráfico" — valor (kg ou %) em cada ponto; fora disso, a linha
   * mantém só o valor inicial e final (mais fina), pra não virar poluição visual em filtros
   * longos com dezenas de pontos. */
  const mostrarPesoVariacao = $derived(mostrarPesoVariacaoPref && periodoNoFiltro);

  /** Eixo do gráfico mostra o dia da semana no lugar da data só no filtro de 1 semana: de 1 mês em
   * diante volta a data (um dia da semana sozinho, repetido, não situa ninguém em períodos longos). */
  const mostrarDiaSemanaGrafico = $derived(periodo.valor === PERIODOS[0].valor);

  /** "Destacar registro (ponto) no gráfico" — a bolinha em cada ponto da linha. */
  const destacarRegistro = $derived(destacarRegistroPref && periodoNoFiltro);

  /** "Informar treino no gráfico" — destaque de cor no ponto dos dias com treino, nos modos
   * Diário e Média; também respeita o filtro de período como os outros 3 itens. */
  const informarTreino = $derived(informarTreinoPref && periodoNoFiltro);

  /** Datas do eixo: no máximo 8, sempre em intervalos iguais — diferente de pontosComRotulo (que
   * rotula a cada 7 dias e cresce sem limite em períodos muito longos, tipo "Tudo" com anos de
   * dados). */
  const pontosComData = $derived.by((): boolean[] | null => {
    const total = pontosGrafico.length;
    if (!total) return null;
    if (total <= 8) return pontosGrafico.map(() => true);
    const passo = (total - 1) / 7;
    const indices = new Set(Array.from({ length: 8 }, (_, i) => Math.round(i * passo)));
    return pontosGrafico.map((_, i) => indices.has(i));
  });

  /** Diferença % de cada dia rotulado em relação ao peso esperado pela meta naquela mesma data —
   * com a linha da meta ligada, é isso que os rótulos da linha principal mostram (o valor da meta em
   * kg vai nos rótulos vermelhos, sobre a própria linha da meta). Compara o valor efetivamente
   * plotado (bruto no modo diário, média no modo média). */
  const diffMetaPorPonto = $derived.by(() => {
    const alvos = metaVisivel ? metaAlvoPorPonto : null;
    // Rótulos só onde há data no eixo (pontosComData): 1 semana = todos os dias, períodos maiores =
    // só nas datas exibidas. Valor em % quando a meta está visível, senão em kg.
    const rotulo = pontosComData;
    const pontos = pontosGrafico;
    if (!alvos || !pontos.length) return null;
    return pontos.map((p, i) => {
      const alvo = alvos[i];
      if ((rotulo && !rotulo[i]) || alvo == null) return null;
      return ((p.peso - alvo) / alvo) * 100;
    });
  });

  const pluginRotulosMeta = {
    id: "rotulosMeta",
    afterDatasetsDraw(c: Chart) {
      const alvos = metaVisivel ? metaAlvoPorPonto : null;
      const pontos = c.getDatasetMeta(0).data;
      const escalaY = c.scales.y;
      const { ctx } = c;
      if (!pontos.length) return;
      ctx.save();
      ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const rotulo = pontosComData;

      // ---- "Adicionar peso/variação no gráfico" ----
      if (!mostrarPesoVariacao) {
        // Desligado (checkbox ou fora do filtro aplicado): sem rótulo por ponto (poluía), mas
        // mantém o valor inicial e final de cada linha (peso/média em branco, meta em vermelho),
        // pra não perder a referência.
        const extremos = pontos.length > 1 ? [0, pontos.length - 1] : [0];
        let ultimoRotuloMeta: string | null = null;
        for (const i of extremos) {
          const ponto = pontos[i];
          const p = pontosGrafico[i];
          if (!ponto || !p) continue;
          const yPeso = ponto.y - 11;
          ctx.fillStyle = "#fff";
          ctx.fillText(formatPeso(p.peso), ponto.x, yPeso);
          const alvo = alvos?.[i];
          if (alvo != null && escalaY) {
            const yLinha = escalaY.getPixelForValue(alvo) - 9;
            // A meta é a mesma linha: só repete o número quando ele muda.
            if (Math.abs(yLinha - yPeso) >= 12 && alvo.toFixed(1) !== ultimoRotuloMeta) {
              ctx.fillStyle = COR_TREINO;
              ctx.fillText(alvo.toFixed(1), ponto.x, yLinha);
              ultimoRotuloMeta = alvo.toFixed(1);
            }
          }
        }
      } else {
        // Com a linha da meta ligada, a linha principal mostra a diferença % pra meta do dia (kg
        // quando não há meta pra comparar), e cada ponto rotulado ganha, em vermelho, o peso da meta
        // daquele dia sobre a própria linha da meta (do lado de fora do par ponto/meta, pra não
        // encostar no número de cima) — a referência em kg pro % exibido.
        const diffs = diffMetaPorPonto;
        // A meta é a mesma linha: o peso dela só é escrito quando muda (a linha é reta por semana).
        let ultimoRotuloMeta: string | null = null;
        pontos.forEach((ponto, i) => {
          if (rotulo && !rotulo[i]) return;
          const p = pontosGrafico[i];
          if (!p) return;
          const yPeso = ponto.y - 11;
          const diff = diffs?.[i];
          ctx.fillStyle = "#fff";
          ctx.fillText(diff != null ? `${diff > 0 ? "+" : ""}${diff.toFixed(1)}%` : formatPeso(p.peso), ponto.x, yPeso);

          const alvo = alvos?.[i];
          if (alvo == null || !escalaY) return;
          const yAlvo = escalaY.getPixelForValue(alvo);
          // Meta abaixo do ponto: rótulo logo abaixo da linha da meta; acima: logo acima dela.
          let yLinha = yAlvo >= ponto.y ? yAlvo + 10 : yAlvo - 9;
          // Meta rente ao fundo do gráfico: o rótulo embaixo cairia em cima das datas do eixo — vai pra cima da linha.
          if (yLinha > c.chartArea.bottom - 4) yLinha = yAlvo - 9;
          // Colado no número do peso (meta quase igual ao peso) — pula pra não sobrepor.
          if (Math.abs(yLinha - yPeso) < 11) return;
          if (formatPeso(alvo) === ultimoRotuloMeta) return;
          ctx.fillStyle = COR_TREINO;
          ctx.fillText(formatPeso(alvo), ponto.x, yLinha);
          ultimoRotuloMeta = formatPeso(alvo);
        });
      }

      ctx.restore();
    },
  };

  const pluginDatasEixo = {
    id: "datasEixo",
    afterDatasetsDraw(c: Chart) {
      const pontosDados = pontosGrafico;
      const rotulo = pontosComData;
      const pontos = c.getDatasetMeta(0).data;
      // Dia da semana (maior e em negrito) ganha mais respiro em relação à linha de grade de baixo.
      const y = c.chartArea.bottom + (mostrarDiaSemanaGrafico ? 17 : 11);
      const { ctx } = c;
      ctx.save();
      ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#9aa0ab";
      pontos.forEach((ponto, i) => {
        if (rotulo && !rotulo[i]) return;
        const p = pontosDados[i];
        if (!p) return;
        // Com "dia da semana" ligado, o eixo mostra o dia da semana NO LUGAR da data (fora da área
        // do gráfico, sem poluir o desenho).
        // Dia da semana no MESMO formato da data (mesma fonte/cor), no lugar dela.
        ctx.fillText(
          mostrarDiaSemanaGrafico ? DIAS_SEMANA_ABREV[parseISODate(p.data).getDay()] : formatDataCurta(dataExibicao(p)),
          ponto.x,
          y,
        );
      });
      ctx.restore();
    },
  };

  let canvas = $state<HTMLCanvasElement | undefined>();
  let chart: Chart | null = null;

  function desenharGrafico() {
    if (!canvas) return;
    chart?.destroy();
    chart = null;
    const pontos = pontosGrafico;
    if (!pontos.length) return;
    const corPonto = (data: string) => (informarTreino && diasComTreinoGrafico.has(data) ? COR_TREINO : COR_PESO);
    // Com "Destacar registro" desligado, as bolinhas somem — exceto nos dias de treino quando
    // "Informar treino" está ligado, que continuam marcados mesmo assim.
    const raioPonto = (data: string) => (destacarRegistro || (informarTreino && diasComTreinoGrafico.has(data)) ? 3 : 0);
    // Lido aqui (dentro do efeito) pra ligar/desligar redesenhar o gráfico.
    const blocosVar = blocosVariacaoSemanal;
    const pluginVariacaoSemanal = {
      id: "variacaoSemanal",
      afterDatasetsDraw(c: Chart) {
        if (blocosVar) desenharVariacaoSemanal(c, blocosVar);
      },
    };
    chart = new Chart(canvas, {
      type: "line",
      data: {
        labels: pontos.map((p) => formatDataCurta(p.data)),
        datasets: [
          {
            data: pontos.map((p) => p.peso),
            borderColor: COR_PESO,
            backgroundColor: COR_PESO,
            pointBackgroundColor: pontos.map((p) => corPonto(p.data)),
            pointBorderColor: pontos.map((p) => corPonto(p.data)),
            tension: 0.3,
            pointRadius: pontos.map((p) => raioPonto(p.data)),
            // Espessura fixa em todos os filtros — só as bolinhas (destacarRegistro) diferenciam o
            // semanal dos demais. Valor é o meio-termo entre o que era "detalhado" (3) e "liso"
            // (1.5) antes de virar fixo.
            borderWidth: 2.25,
            // Chart.js desenha ordem MAIOR primeiro (atrás) e ordem MENOR por último (na frente) --
            // a linha de peso fica sempre atrás da linha de meta, pra não cobrir a meta quando as
            // duas estiverem sincronizadas.
            order: 1,
          },
          ...(metaLinha
            ? [
                {
                  data: suavizarDegraus(metaLinha),
                  borderColor: COR_META,
                  backgroundColor: COR_META,
                  borderDash: [6, 4],
                  borderWidth: 1.5,
                  pointRadius: 0,
                  spanGaps: true,
                  // Meta semanal em degraus, com as quinas do salto arredondadas só no traçado (suavizarDegraus).
                  cubicInterpolationMode: "monotone" as const,
                  // Sempre desenhada por cima da linha de peso (ver comentário acima) — o tracejado
                  // vermelho fica visível por cima da linha sólida, mesmo nos pontos sincronizados.
                  order: 0,
                },
              ]
            : []),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        // Sem isso, toda vez que o efeito reconstrói o gráfico (destroy+new Chart, qualquer
        // dependência reativa mudando -- preferência, filtro, peso editado) a animação de entrada
        // padrão do Chart.js replay do zero, dando um efeito de "piscada" visível.
        animation: false,
        // Com a variação por semana ligada, a faixa de cima fica maior: os valores ficam acima do gráfico, sem encostar na linha.
        layout: { padding: { top: blocosVar ? 46 : 28, bottom: 28, left: 10, right: 14 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            callbacks: {
              label: (ctx) => `${formatPeso(ctx.parsed.y ?? 0)} kg`,
              afterLabel: (ctx) => {
                const ponto = pontos[ctx.dataIndex];
                const nomeTreino = ponto ? diasComTreinoNomeGrafico.get(ponto.data) : undefined;
                return nomeTreino ? `Treino: ${nomeTreino}` : undefined;
              },
            },
          },
        },
        scales: {
          x: { display: false },
          y: {
            // Sem os números do eixo Y (os pontos já trazem o valor); as linhas de grade continuam.
            ticks: { display: false },
            grid: { color: "rgba(255, 255, 255, 0.08)" },
          },
        },
      },
      plugins: [pluginRotulosMeta, pluginDatasEixo, pluginVariacaoSemanal],
    });
  }

  $effect(() => {
    if (!loadingGrafico) desenharGrafico();
  });

  function abrirDia(iso: string) {
    navigate(`/peso/dia/${iso}`);
  }

  function abrirAdicionar() {
    navigate(`/peso/dia/${hojeISO()}`);
  }

  /** Não busca nada aqui de propósito — salvarPeso/excluirPeso (pesoApi.ts) já chamam
   * invalidarNamespace("peso"), que o $effect de versaoPesoVista acima (linha ~245) já observa e
   * reage chamando carregar/carregarGrafico/carregarMeta sozinho. Chamar de novo aqui duplicava a
   * busca (duas rodadas concorrentes mexendo no mesmo loadingGrafico), fazendo o gráfico
   * destruir/recriar o canvas duas vezes seguidas a cada peso novo -- o "tremendo a tela" relatado. */
  function aoSalvar() {}

  function aoSalvarMeta() {
    void carregarMeta();
  }
</script>

{#snippet iconMeta()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path
      d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
    />
  </svg>
{/snippet}
{#snippet iconFiltro()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
{/snippet}
{#snippet iconAdicionar()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
{/snippet}
{#snippet iconFotoMini()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <rect x="7" y="7" width="13" height="13" rx="2" />
    <path d="M4 14V6a2 2 0 0 1 2-2h8" />
  </svg>
{/snippet}
{#snippet iconExpandir()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
{/snippet}

<div class="container has-bottom-nav">
  <div class="header">
    <h1>Peso <span class="modo-label">{modoGrafico === "media" ? "Média" : "Diário"}</span></h1>
    <div class="header-acoes">
      <button class="icon-btn" onclick={abrirAdicionar} aria-label="Adicionar peso">
        {@render iconAdicionar()}
      </button>
      <button class="icon-btn" onclick={() => (mostrarFiltro = true)} aria-label="Filtro de período">
        {@render iconFiltro()}
      </button>
      <button
        class="icon-btn"
        class:icone-off={loadingGrafico || !pesosGrafico.length}
        disabled={loadingGrafico || !pesosGrafico.length}
        onclick={() => (mostrarGraficoCheio = true)}
        aria-label="Ver gráfico em tela cheia"
      >
        {@render iconExpandir()}
      </button>
      <button class="icon-btn" onclick={() => (mostrarFormMeta = true)} aria-label="Configurar meta">
        {@render iconMeta()}
      </button>
    </div>
  </div>

  <!-- Área do gráfico SEMPRE reservada (220px), com o gráfico, o quadrado de carregamento ou o
       aviso de "sem registro" dentro dela — nunca some nem muda de altura. -->
  <div class="chart-wrap">
    <canvas bind:this={canvas}></canvas>
    {#if loadingGrafico}
      <div class="skeleton chart-skel" aria-label="Carregando gráfico"></div>
    {:else if !pesosGrafico.length}
      <p class="muted chart-vazio">Nenhum registro nesse período.</p>
    {/if}
  </div>

  <div class="quick-actions">
    <button
      class="quick-card quick-card-btn"
      class:quick-card-ativo={modoGrafico === "diario"}
      onclick={() => selecionarModoGrafico("diario")}
    >
      <span class="quick-card-label">Últ. registro</span>
      {#if metaCarregada}<span class="quick-card-valor">{pesoAtualTexto}</span>{:else}<span class="skeleton valor-skel"></span>{/if}
    </button>
    <button
      class="quick-card quick-card-btn"
      class:quick-card-ativo={modoGrafico === "media"}
      onclick={() => selecionarModoGrafico("media")}
    >
      <span class="quick-card-label">{mediaAtualLabel}</span>
      {#if metaCarregada}<span class="quick-card-valor">{mediaAtualTexto}</span>{:else}<span class="skeleton valor-skel"></span>{/if}
    </button>
    <button
      class="quick-card quick-card-btn"
      class:quick-card-ativo-meta={metaVisivel}
      onclick={alternarMetaVisivel}
      aria-label={metaVisivel ? "Ocultar meta no gráfico" : "Mostrar meta no gráfico"}
    >
      <span class="quick-card-label">Meta semanal</span>
      {#if metaCarregada}<span class="quick-card-valor">{metaSemanalTexto}</span>{:else}<span class="skeleton valor-skel"></span>{/if}
    </button>
    <div
      class="quick-card quick-card-btn quick-card-variacao"
      class:quick-card-ativo={mostrarVariacaoSemanal && periodo.dias != null}
      role="button"
      tabindex="0"
      aria-pressed={mostrarVariacaoSemanal}
      aria-label={mostrarVariacaoSemanal ? "Ocultar variação por semana no gráfico" : "Mostrar variação por semana no gráfico"}
      onclick={alternarVariacaoSemanal}
      onkeydown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          alternarVariacaoSemanal();
        }
      }}
    >
      <span class="quick-card-label">Variação</span>
      {#if !loadingGrafico}<span class="quick-card-valor">{variacaoPeriodoTexto}</span>{:else}<span class="skeleton valor-skel"></span>{/if}
      <!-- Aviso de desvio da meta: só um ícone no canto do card (não ocupa espaço nem empurra nada);
           o texto abre num modal central ao tocar. -->
      {#if observacaoMeta}
        <button type="button" class="alerta-variacao" onclick={(e) => { e.stopPropagation(); mostrarObservacaoMeta = true; }} aria-label="Ver aviso sobre a meta semanal">!</button>
      {/if}
    </div>
  </div>

  {#if mostrarObservacaoMeta && textoObservacaoMeta}
    <AlertDialog mensagem={textoObservacaoMeta} onFechar={() => (mostrarObservacaoMeta = false)} />
  {/if}

  <div class="mes-nav">
    <button class="mes-nav-icone" onclick={() => trocarMes(-1)} aria-label="Mês anterior">‹</button>
    <span>{mesLabel}</span>
    <button class="mes-nav-icone" onclick={() => trocarMes(1)} aria-label="Próximo mês">›</button>
  </div>

  <div
    class="mes-swipe"
    role="presentation"
    onpointerdown={iniciarArrasteMes}
    onpointerup={finalizarArrasteMes}
    onpointercancel={() => (arrasteMesInicioX = null)}
  >
    <div class="dias-semana">
      {#each DIAS_ABREV as d (d)}
        <span>{d}</span>
      {/each}
    </div>

    {#key mesLabel}
        <div
          class="grade"
          in:fly={{ x: direcaoMes * 32, duration: 220, easing: cubicOut }}
          out:fly={{ x: direcaoMes * -32, duration: 160, easing: cubicOut }}
        >
        {#each celulas as cel, i (i)}
          {#if cel === null}
            <div class="celula vazia"></div>
          {:else if loading}
            <div class="skeleton celula-skel" aria-hidden="true"></div>
          {:else}
            {@const ehHoje = cel.iso === hojeISO()}
            {@const temTreino = cel.nomeTreino != null}
            <button class="celula" class:com-peso={cel.peso != null} onclick={() => abrirDia(cel.iso)}>
              {#if cel.temFoto}
                <span class="foto-indicador" aria-hidden="true">{@render iconFotoMini()}</span>
              {/if}
              <span
                class="dia-numero"
                class:dia-numero-treino={temTreino}
                class:dia-numero-hoje={!temTreino && ehHoje}
                class:muted={!temTreino && !ehHoje && cel.peso == null}
              >{cel.dia}</span>
              {#if cel.peso != null}
                <span class="peso-valor">{cel.peso}</span>
              {/if}
            </button>
          {/if}
        {/each}
        </div>
      {/key}
  </div>
</div>

{#if diaSelecionado !== null}
  <PesoDiaSheet data={diaSelecionado} onFechar={() => voltar("/peso")} onSalvo={aoSalvar} />
{/if}

{#if mostrarFiltro}
  <WheelPicker
    titulo="Período do gráfico"
    opcoes={PERIODOS.map((p) => ({ valor: p.valor, label: p.label }))}
    valorAtual={periodo.valor}
    onSelecionar={selecionarPeriodoPorValor}
    onFechar={() => (mostrarFiltro = false)}
  />
{/if}

{#if mostrarFormMeta}
  <PesoMetaFormSheet
    onFechar={() => {
      mostrarFormMeta = false;
      mostrarPesoVariacaoPref = lerMostrarPesoVariacao();
      informarTreinoPref = lerInformarTreino();
      destacarRegistroPref = lerDestacarRegistro();
      filtrosAplicadosPref = lerFiltrosAplicados();
      tipoVariacaoPref = lerTipoVariacaoPref();
    }}
    onSalvo={aoSalvarMeta}
  />
{/if}

{#if mostrarGraficoCheio}
  <PesoGraficoTelaCheia
    {pontosGrafico}
    {diasComTreinoGrafico}
    {diasComTreinoNomeGrafico}
    modo={modoGrafico}
    {metaLinha}
    pontosComRotulo={pontosComData}
    {diffMetaPorPonto}
    metaAlvoPorPonto={metaVisivel ? metaAlvoPorPonto : null}
    {pontosComData}
    {mostrarPesoVariacao}
    {mostrarDiaSemanaGrafico}
    {informarTreino}
    {destacarRegistro}
    {blocosVariacaoSemanal}
    onFechar={() => (mostrarGraficoCheio = false)}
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
  .header-acoes {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .icon-btn {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: none;
    color: var(--surface-fg);
    cursor: pointer;
  }
  .icon-btn svg {
    width: 22px;
    height: 22px;
  }
  .chart-wrap {
    position: relative;
    display: block;
    width: 100%;
    height: 220px;
    margin-bottom: var(--space-5);
  }
  .chart-skel {
    position: absolute;
    inset: 0;
  }
  .chart-vazio {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0;
  }
  .icone-off {
    opacity: 0.4;
    cursor: default;
  }
  .valor-skel {
    display: block;
    width: 52px;
    height: 16px;
    border-radius: 6px;
  }
  .modo-label {
    font-size: 12px;
    font-weight: 400;
    color: var(--surface-muted);
  }
  .quick-actions {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-6);
  }
  .quick-card-variacao {
    position: relative;
  }
  .alerta-variacao {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 18px;
    height: 18px;
    padding: 0;
    border-radius: 50%;
    border: 1.5px solid var(--color-negative);
    background: none;
    color: var(--color-negative);
    font-family: inherit;
    font-size: 11px;
    font-weight: 800;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .quick-card {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-1);
    border-radius: var(--radius-md);
    border: 1px solid var(--surface-border);
    background: var(--surface-card);
    color: var(--surface-fg);
  }
  .quick-card-valor {
    font-size: var(--font-size-sm);
    font-weight: 700;
    white-space: nowrap;
  }
  .quick-card-label {
    font-size: 11px;
    font-weight: 400;
    color: var(--surface-muted);
    white-space: nowrap;
  }
  .quick-card-btn {
    font-family: inherit;
    cursor: pointer;
  }
  .quick-card-ativo .quick-card-valor {
    color: var(--color-primary);
  }
  .quick-card-ativo-meta .quick-card-valor {
    color: var(--color-negative);
  }
  .quick-card-btn :global(svg) {
    width: 20px;
    height: 20px;
    color: #fff;
  }
  .mes-nav {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    margin-bottom: var(--space-4);
  }
  .mes-nav span {
    font-weight: 600;
    min-width: 140px;
    text-align: center;
  }
  .mes-nav-icone {
    width: 32px;
    height: 32px;
    border: none;
    background: none;
    color: var(--surface-fg);
    font-size: var(--font-size-lg);
    cursor: pointer;
  }
  .mes-swipe {
    touch-action: pan-y;
    overflow: hidden;
  }
  .dias-semana {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    margin-bottom: var(--space-2);
  }
  .dias-semana span {
    text-align: center;
    font-size: 11px;
    color: var(--surface-muted);
    text-transform: uppercase;
  }
  .grade {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
  }
  .celula {
    position: relative;
    aspect-ratio: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border-radius: var(--radius-sm);
    background: none;
    border: none;
    font-family: inherit;
    padding: 2px;
    box-sizing: border-box;
    overflow: hidden;
    cursor: pointer;
  }
  .celula-skel {
    aspect-ratio: 1;
    border-radius: var(--radius-sm);
    opacity: 0.6;
  }
  .celula.vazia {
    visibility: hidden;
    cursor: default;
  }
  .celula.com-peso {
    background: var(--surface-card);
  }
  .dia-numero {
    font-size: var(--font-size-sm);
    color: var(--surface-fg);
    font-weight: 600;
  }
  .dia-numero.muted {
    color: var(--surface-muted);
    font-weight: 400;
  }
  .dia-numero.dia-numero-hoje {
    color: var(--color-primary);
  }
  /* Tem treino (agendado nesse dia da semana ou já registrado): número vermelho — vale mais que
     "hoje" (que só é primária quando não tem treino nenhum). O nome da rotina fica só no modal
     do dia (PesoDiaSheet), não aqui — poluía demais o card. */
  .dia-numero.dia-numero-treino {
    color: var(--color-negative);
  }
  .foto-indicador {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 10px;
    height: 10px;
    color: var(--surface-muted);
    opacity: 0.9;
  }
  .foto-indicador svg {
    width: 100%;
    height: 100%;
  }
  .peso-valor {
    font-size: 9px;
    color: var(--color-primary);
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }
  .muted {
    color: var(--surface-muted);
  }
</style>
