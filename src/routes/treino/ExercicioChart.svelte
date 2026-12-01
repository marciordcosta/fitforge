<script lang="ts">
  import { Chart } from "../../lib/chartLinha";
  import type { ChartDataset } from "chart.js";
  import { getHistoricoExercicio, calcular1RM, type HistoricoPonto, type Exercicio, type MarcadorExercicio } from "../../lib/treinoApi";
  import { treinoLogSessao } from "../../lib/treinoLogSessao.svelte";
  import { hojeISO } from "../../lib/dates";
  import { pontosParaTendencia, retaDeTendencia } from "../../lib/tendenciaExercicio";
  import ExercicioChartTelaCheia from "./ExercicioChartTelaCheia.svelte";
  import ActionSheet from "../../components/ActionSheet.svelte";

  let {
    exercicio,
    marcadores = [],
    filtroQtd = $bindable(12),
  }: { exercicio: Exercicio; marcadores?: MarcadorExercicio[]; filtroQtd?: number | null } = $props();

  let historico = $state<HistoricoPonto[]>([]);
  let loading = $state(true);
  let metrica = $state<"peso" | "1rm" | "volume" | "todos">("1rm");
  let canvas = $state<HTMLCanvasElement | undefined>(undefined);
  let chart: Chart | null = null;
  let mostrarTelaCheia = $state(false);

  // ---------------- Filtro por quantidade de registros ----------------
  // Fica sempre visível aqui (mais usado que a comparação, que só existe na tela cheia),
  // separado da área do gráfico pra não abrir a tela cheia sem querer.
  const FILTROS = [
    { valor: 6, label: "Últimos 6 registros" },
    { valor: 12, label: "Últimos 12 registros" },
    { valor: 24, label: "Últimos 24 registros" },
    { valor: null, label: "Tudo" },
  ] as const;
  let mostrarFiltro = $state(false);

  const METRICAS_TODOS = [
    { chave: "1rm" as const, label: "1RM", cor: "#5eead4" },
    { chave: "peso" as const, label: "Peso", cor: "#60a5fa" },
    { chave: "volume" as const, label: "Volume", cor: "#f472b6" },
  ];

  function valorPorChave(h: HistoricoPonto, chave: "1rm" | "peso" | "volume"): number {
    return chave === "peso" ? h.maiorPeso : chave === "1rm" ? Math.round(h.melhor1rm * 10) / 10 : h.volumeTotal;
  }

  /** Normaliza a série pro próprio intervalo (0 a 1) — no modo "Todos" as unidades de
   * 1RM/Peso/Volume nem são comparáveis, só interessa a forma da curva de cada uma. */
  function normalizar(serie: number[]): number[] {
    if (!serie.length) return serie;
    const min = Math.min(...serie);
    const max = Math.max(...serie);
    if (max === min) return serie.map(() => 0.5);
    return serie.map((v) => (v - min) / (max - min));
  }

  async function carregar() {
    loading = true;
    historico = await getHistoricoExercicio(exercicio.id);
    loading = false;
  }

  void carregar();

  /** Sessão ao vivo desse exercício, se houver um treino em andamento nele agora. */
  const sessaoAoVivo = $derived(treinoLogSessao.atual?.sessao.find((e) => e.exercicio_id === exercicio.id) ?? null);

  /** Ponto sintético de "hoje", calculado só com as séries já concluídas na sessão ao vivo —
   * mesma fórmula de getHistoricoExercicio, sem esperar o treino ser salvo pra aparecer aqui. */
  const pontoAoVivo = $derived.by((): HistoricoPonto | null => {
    if (!sessaoAoVivo) return null;
    const validos = sessaoAoVivo.sets.filter((s) => s.concluida && s.peso != null && s.repeticoes != null);
    if (!validos.length) return null;
    let maiorPeso = 0;
    let melhor1rm = 0;
    let melhorVolumeSerie = { peso: 0, reps: 0, volume: 0 };
    let volumeTotal = 0;
    for (const s of validos) {
      const peso = s.peso!;
      const reps = s.repeticoes!;
      if (peso > maiorPeso) maiorPeso = peso;
      const rm = calcular1RM(peso, reps);
      if (rm > melhor1rm) melhor1rm = rm;
      const vol = peso * reps;
      if (vol > melhorVolumeSerie.volume) melhorVolumeSerie = { peso, reps, volume: vol };
      volumeTotal += vol;
    }
    return { data: hojeISO(), maiorPeso, melhor1rm, melhorVolumeSerie, volumeTotal, numSeries: validos.length };
  });

  /** Substitui/injeta o ponto de hoje — mesmo espírito do treinosEfetivos de
   * DistribuicaoMusculos.svelte, só que pra um único ponto extra no fim da série. */
  const historicoComAoVivo = $derived.by(() => {
    if (!pontoAoVivo) return historico;
    return [...historico.filter((h) => h.data !== pontoAoVivo.data), pontoAoVivo];
  });

  const historicoFiltrado = $derived(filtroQtd == null ? historicoComAoVivo : historicoComAoVivo.slice(-filtroQtd));

  function formatData(iso: string): string {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y.slice(2)}`;
  }

  function formatNumero(v: number): string {
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  /** No modo "Todos" os pontos são normalizados (0 a 1, só a forma da curva) — sem isso o
   * tooltip mostraria "0.42" em vez do 1RM/peso/volume real. */
  function tooltipValorReal(ctx: { dataset: { rawData?: (number | null)[]; label?: string }; dataIndex: number; parsed: { y: number | null } }): string {
    const bruto = ctx.dataset.rawData?.[ctx.dataIndex];
    const valor = bruto ?? ctx.parsed.y;
    return `${ctx.dataset.label ?? ""}${ctx.dataset.label ? ": " : ""}${valor == null ? "-" : formatNumero(valor)}`;
  }

  /** Linha extra do tooltip, embaixo do valor — quantas séries entraram nesse ponto. */
  function tooltipSeries(ctx: { dataset: { label?: string; seriesData?: (number | null)[] }; dataIndex: number }): string {
    const n = ctx.dataset.seriesData?.[ctx.dataIndex];
    if (n == null) return "";
    return `${n} ${n === 1 ? "série" : "séries"}`;
  }

  /** Rodapé do tooltip com a observação da marcação (ex: troca de equipamento) só quando o ponto
   * tocado/clicado é um dia marcado — em vez do balão fixo de antes (que ficava sempre visível
   * acima do gráfico e lotava a tela com várias marcações ao longo das semanas), a marcação
   * agora só aparece nesse tooltip, sob demanda. O ponto em si continua destacado em dourado
   * (ver pointBackgroundColor abaixo) pra sinalizar que há uma marcação ali. */
  function tooltipMarcador(items: { dataIndex: number }[]): string[] {
    const data = historicoFiltrado[items[0]?.dataIndex]?.data;
    const m = data ? marcadores.find((mk) => mk.data === data) : undefined;
    return m ? [`🚩 ${m.observacao}`] : [];
  }

  /** Posição em pixel do ponto ao vivo (último ponto, quando é "hoje" ao vivo) — atualizada a
   * cada desenho do gráfico (resize, dados novos) via plugin, pra sobrepor a bolinha pulsando
   * exatamente em cima do ponto real do Chart.js. */
  let pontoAoVivoPos = $state<{ x: number; y: number } | null>(null);

  function pluginPontoAoVivo(temPontoAoVivo: boolean) {
    return {
      id: "pontoAoVivo",
      afterDraw(c: Chart) {
        if (!temPontoAoVivo) {
          pontoAoVivoPos = null;
          return;
        }
        const pt = c.getDatasetMeta(0).data[historicoFiltrado.length - 1];
        pontoAoVivoPos = pt ? { x: pt.x, y: pt.y } : null;
      },
    };
  }

  function desenharGrafico() {
    if (!canvas || !historicoFiltrado.length) return;
    chart?.destroy();

    const modoTodos = metrica === "todos";
    const metricaAtual = metrica;
    const valores = metricaAtual === "todos" ? [] : historicoFiltrado.map((h) => valorPorChave(h, metricaAtual));
    const temPontoAoVivo = pontoAoVivo != null && !modoTodos;
    // Sessões que contam na leitura de progresso (marcadores, pausa e janela): as de fora ficam apagadas.
    const validas = new Set(pontosParaTendencia(historicoComAoVivo, marcadores).map((h) => h.data));
    const corPonto = (h: HistoricoPonto, cheia: string) => (validas.has(h.data) ? cheia : "rgba(94, 234, 212, 0.3)");

    const datasets: (ChartDataset<"line", (number | null)[]> & { rawData?: (number | null)[]; seriesData?: (number | null)[] })[] = modoTodos
      ? METRICAS_TODOS.map((m) => {
          const bruto = historicoFiltrado.map((h) => valorPorChave(h, m.chave));
          return {
            label: m.label,
            data: normalizar(bruto),
            rawData: bruto,
            seriesData: historicoFiltrado.map((h) => h.numSeries),
            borderColor: m.cor,
            backgroundColor: m.cor,
            cubicInterpolationMode: "monotone",
            pointRadius: 2,
            // Peso não é relevante nessa comparação de forma de curva — some por padrão, mas continua clicável na legenda.
            hidden: m.chave === "peso",
          };
        })
      : [
          {
            data: valores,
            seriesData: historicoFiltrado.map((h) => h.numSeries),
            borderColor: "#5eead4",
            backgroundColor: "#5eead4",
            cubicInterpolationMode: "monotone",
            pointRadius: historicoFiltrado.map((h) => (marcadores.some((m) => m.data === h.data) ? 6 : 3)),
            pointBackgroundColor: historicoFiltrado.map((h) => (marcadores.some((m) => m.data === h.data) ? "#fbbf24" : corPonto(h, "#5eead4"))),
            pointBorderColor: historicoFiltrado.map((h) => (marcadores.some((m) => m.data === h.data) ? "#d97706" : corPonto(h, "#5eead4"))),
          },
          // Reta de tendência (a leitura de progresso do app): só nas sessões que contam (marcadores,
          // pausa e janela da progressão aplicados), do primeiro ao último ponto válido.
          {
            label: "Tendência",
            data: retaDeTendencia(
              historicoComAoVivo.map((h) => ({ data: h.data, valor: valorPorChave(h, metricaAtual as "peso" | "1rm" | "volume") })),
              validas,
              historicoFiltrado.map((h) => h.data),
            ),
            borderColor: "#ffffff",
            backgroundColor: "#ffffff",
            borderWidth: 1.5,
            borderDash: [6, 4],
            pointRadius: 0,
            spanGaps: true,
          },
        ];

    chart = new Chart(canvas, {
      type: "line",
      plugins: [pluginPontoAoVivo(temPontoAoVivo)],
      data: {
        labels: historicoFiltrado.map((h) => formatData(h.data)),
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: modoTodos
            ? { display: true, position: "bottom", labels: { color: "#9aa0ab", boxWidth: 10, font: { size: 9 } } }
            : { display: false },
          tooltip: {
            callbacks: modoTodos
              ? { label: tooltipValorReal, afterLabel: tooltipSeries, footer: tooltipMarcador }
              : { afterLabel: tooltipSeries, footer: tooltipMarcador },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: "#9aa0ab", maxTicksLimit: 5, autoSkip: true, font: { size: 10 } },
          },
          y: modoTodos
            ? {
                min: 0,
                max: 1,
                ticks: { display: false },
                grid: { color: "rgba(255, 255, 255, 0.08)" },
                border: { display: false },
              }
            : { ticks: { color: "#9aa0ab" }, grid: { color: "rgba(255, 255, 255, 0.08)" } },
        },
      },
    });
  }

  $effect(() => {
    if (!loading) desenharGrafico();
    return () => chart?.destroy();
  });
</script>

{#snippet iconFiltro()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polygon points="4 4 20 4 14 12 14 19 10 21 10 12 4 4" />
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

{#if loading}
  <!-- Espaço do bloco inteiro reservado (botões do topo + gráfico + seletor de métrica): a tela de
       histórico não pula quando o gráfico aparece. -->
  <div class="skeleton bloco-reservado" role="status" aria-label="Carregando histórico"></div>
{:else if !historicoComAoVivo.length}
  <div class="bloco-reservado bloco-vazio">
    <p class="muted">Nenhum registro ainda. O gráfico aparece depois do primeiro treino logado.</p>
  </div>
{:else}
  <div class="chart-toolbar">
    <span class="total-registros">{historico.length} {historico.length === 1 ? "registro" : "registros"}</span>
    <button class="icone-topo" class:ativo={filtroQtd !== 12} onclick={() => (mostrarFiltro = true)} aria-label="Filtrar registros">
      {@render iconFiltro()}
    </button>
    <button class="icone-topo" onclick={() => (mostrarTelaCheia = true)} aria-label="Ver gráfico em tela cheia">
      {@render iconExpandir()}
    </button>
  </div>
  <div class="chart-wrap">
    <canvas bind:this={canvas}></canvas>
    {#if pontoAoVivoPos}
      <div class="ponto-ao-vivo" style={`left:${pontoAoVivoPos.x}px; top:${pontoAoVivoPos.y}px;`} title="Em execução agora"></div>
    {/if}
  </div>
  <div class="toggle">
    <button class:active={metrica === "1rm"} onclick={() => (metrica = "1rm")}>Máximo 1RM</button>
    <button class:active={metrica === "peso"} onclick={() => (metrica = "peso")}>Maior Peso</button>
    <button class:active={metrica === "volume"} onclick={() => (metrica = "volume")}>Maior Volume</button>
    <button class:active={metrica === "todos"} onclick={() => (metrica = "todos")}>Todos</button>
  </div>
{/if}

{#if mostrarFiltro}
  <ActionSheet
    titulo="Quantidade de registros"
    onFechar={() => (mostrarFiltro = false)}
    opcoes={FILTROS.map((f) => ({
      label: f.label,
      valor: filtroQtd === f.valor ? "✓" : undefined,
      onSelect: () => (filtroQtd = f.valor),
    }))}
  />
{/if}

{#if mostrarTelaCheia}
  <ExercicioChartTelaCheia {exercicio} {marcadores} metricaInicial={metrica} bind:filtroQtd onFechar={() => (mostrarTelaCheia = false)} />
{/if}

<style>
  /* Altura = .chart-toolbar (30 + 8) + .chart-wrap (220 + 12) + .toggle (~31): o mesmo que o bloco
     do gráfico ocupa quando carregado. */
  .bloco-reservado {
    height: 301px;
    margin-bottom: var(--space-5);
    border-radius: var(--radius-lg);
  }
  .bloco-vazio {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 0 var(--space-4);
    box-sizing: border-box;
  }
  .chart-toolbar {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }
  .total-registros {
    margin-right: auto;
    align-self: center;
    font-size: var(--font-size-sm, 13px);
    font-weight: 400;
    color: var(--surface-muted);
  }
  .icone-topo {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: none;
    background: var(--surface-card);
    color: var(--surface-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .icone-topo svg {
    width: 15px;
    height: 15px;
  }
  .icone-topo.ativo {
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .chart-wrap {
    position: relative;
    width: 100%;
    height: 220px;
    margin-bottom: var(--space-3);
  }
  .ponto-ao-vivo {
    position: absolute;
    width: 10px;
    height: 10px;
    margin-left: -5px;
    margin-top: -5px;
    border-radius: 50%;
    background: #34d399;
    pointer-events: none;
    animation: pulso-ao-vivo 1.5s ease-out infinite;
  }
  @keyframes pulso-ao-vivo {
    0% {
      box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.6);
    }
    70% {
      box-shadow: 0 0 0 12px rgba(52, 211, 153, 0);
    }
    100% {
      box-shadow: 0 0 0 0 rgba(52, 211, 153, 0);
    }
  }
  .toggle {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-5);
  }
  .toggle button {
    flex: 1;
    min-width: 0;
    padding: var(--space-2) var(--space-1);
    border-radius: var(--radius-md);
    border: 1px solid var(--surface-border);
    background: var(--surface-card);
    color: var(--surface-muted);
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .toggle button.active {
    background: var(--color-primary);
    color: var(--color-primary-fg);
    border-color: var(--color-primary);
    font-weight: 800;
  }
  .muted {
    color: var(--surface-muted);
  }
</style>
