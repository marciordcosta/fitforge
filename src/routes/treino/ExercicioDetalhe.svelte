<script lang="ts">
  import { navigate, voltar } from "../../lib/router.svelte";
  import { mostrarToast } from "../../lib/toast.svelte";
  import { parseISODate } from "../../lib/dates";
  import {
    getExercicio,
    updateExercicio,
    deleteExercicio,
    excluirHistoricoExercicio,
    excluirRegistroExercicioDia,
    construirMusculosInput,
    getHistoricoDetalhadoExercicio,
    getHistoricoExercicio,
    distribuicaoMusculosExercicio,
    listMarcadoresExercicio,
    salvarMarcadorExercicio,
    salvarImagemExercicio,
    removerImagemExercicio,
    removerMarcadorExercicio,
    listObservacoesExercicio,
    observacaoNaData,
    type Exercicio,
    type SessaoHistorico,
    type LinhaMusculoInput,
    type MarcadorExercicio,
    type TipoMarcadorExercicio,
    type ObservacaoExercicio,
  } from "../../lib/treinoApi";
  import ExercicioChart from "./ExercicioChart.svelte";
  import ExercicioCampos from "./ExercicioCampos.svelte";
  import ConfirmDialog from "../../components/ConfirmDialog.svelte";
  import Sheet from "../../components/Sheet.svelte";
  import Button from "../../components/Button.svelte";
  import { PALETA } from "../../components/PieChart.svelte";

  /** `onFechar` (opcional): quando informado, o "voltar" fecha esse componente no lugar (ele foi
   * aberto embutido, ex: dentro do picker de exercícios de uma rotina) em vez de navegar de rota —
   * mantém "rotina > lista > detalhes" como uma sequência de telas só com estado local, sem depender
   * do histórico do navegador pra voltar um passo de cada vez. */
  let { exercicioId, onFechar }: { exercicioId: string; onFechar?: () => void } = $props();

  type Aba = "historico" | "edicao";
  let aba = $state<Aba>("historico");

  let exercicio = $state<Exercicio | null>(null);
  let historico = $state<SessaoHistorico[]>([]);
  let marcadores = $state<MarcadorExercicio[]>([]);
  let observacoes = $state<ObservacaoExercicio[]>([]);
  let loading = $state(true);
  let carregouAlgumaVez = $state(false);

  const marcadoresPorData = $derived(new Map(marcadores.map((m) => [m.data, m])));

  /** Observação vigente NA DATA de cada sessão do histórico — só vale a partir da sessão em que foi
   * escrita (sessões anteriores ficam sem nota), e sessões posteriores mostram a versão mais recente. */
  function observacaoDaSessao(data: string): string | null {
    return observacaoNaData(observacoes, data);
  }

  /** Compartilhado com o gráfico (ExercicioChart) — o mesmo filtro por quantidade de
   * registros usado no gráfico também restringe a lista de sessões abaixo dele.
   * `historico` já vem ordenado do mais recente pro mais antigo. */
  let filtroQtd = $state<number | null>(12);
  const historicoFiltrado = $derived(filtroQtd == null ? historico : historico.slice(0, filtroQtd));

  let nome = $state("");
  let padraoId = $state("");
  let linhasMusculos = $state<LinhaMusculoInput[]>([]);
  let novaImagem = $state<File | null>(null);
  let removerImagem = $state(false);
  let salvando = $state(false);
  let mostrarConfirmExcluir = $state(false);
  let mostrarConfirmExcluirHistoricoDepois = $state(false);
  let sessaoParaExcluir = $state<SessaoHistorico | null>(null);

  /** Marcar/editar/remover observação pontual (ex: troca de equipamento) direto no histórico do
   * exercício — mesmo fluxo de HistoricoDia.svelte, só que aqui cobre qualquer data do histórico
   * (lá só o dia aberto). */
  let sessaoParaMarcar = $state<SessaoHistorico | null>(null);
  let observacaoMarcador = $state("");
  let tipoMarcador = $state<TipoMarcadorExercicio>("apenas_marcar");
  let salvandoMarcador = $state(false);

  function abrirMarcarSessao(sessao: SessaoHistorico): void {
    sessaoParaMarcar = sessao;
    const existente = marcadoresPorData.get(sessao.data);
    observacaoMarcador = existente?.observacao ?? "";
    tipoMarcador = existente?.tipo ?? "apenas_marcar";
  }

  async function confirmarMarcarSessao(): Promise<void> {
    if (!sessaoParaMarcar || !observacaoMarcador.trim()) return;
    const data = sessaoParaMarcar.data;
    salvandoMarcador = true;
    try {
      await salvarMarcadorExercicio(exercicioId, data, observacaoMarcador.trim(), tipoMarcador);
      marcadores = [...marcadores.filter((m) => m.data !== data), { data, observacao: observacaoMarcador.trim(), tipo: tipoMarcador }];
      sessaoParaMarcar = null;
      observacaoMarcador = "";
    } catch (e) {
      alert("Erro ao marcar exercício: " + (e as Error).message);
    } finally {
      salvandoMarcador = false;
    }
  }

  async function removerMarcacaoSessaoAtual(): Promise<void> {
    if (!sessaoParaMarcar) return;
    const data = sessaoParaMarcar.data;
    salvandoMarcador = true;
    try {
      await removerMarcadorExercicio(exercicioId, data);
      marcadores = marcadores.filter((m) => m.data !== data);
      sessaoParaMarcar = null;
      observacaoMarcador = "";
    } catch (e) {
      alert("Erro ao remover marcação: " + (e as Error).message);
    } finally {
      salvandoMarcador = false;
    }
  }

  async function carregar() {
    loading = true;
    const [ex, hist, marc, obs] = await Promise.all([
      getExercicio(exercicioId),
      getHistoricoDetalhadoExercicio(exercicioId),
      listMarcadoresExercicio(exercicioId),
      listObservacoesExercicio(exercicioId),
      // Já aquece o histórico que o gráfico vai pedir ao montar: ele abre sem uma segunda espera.
      getHistoricoExercicio(exercicioId).catch(() => []),
    ]);
    exercicio = ex;
    historico = hist;
    marcadores = marc;
    observacoes = obs;
    if (exercicio) {
      nome = exercicio.nome;
      padraoId = exercicio.padrao_id ?? "";
      linhasMusculos = exercicio.musculos.map((m) => ({ nome: m.musculo?.nome ?? "", peso: m.peso_contribuicao }));
    }
    loading = false;
    carregouAlgumaVez = true;
  }

  void carregar();

  /** Data real do treino (coluna `data`), não a data em que o registro foi salvo/importado no banco. */
  function formatData(data: string): string {
    return parseISODate(data).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
  }

  const musculosDistribuicao = $derived.by(() => {
    if (!exercicio) return [];
    return distribuicaoMusculosExercicio(exercicio).map((m, i) => ({ ...m, cor: PALETA[i % PALETA.length] }));
  });

  async function salvar() {
    if (!nome.trim()) {
      alert("Informe o nome do exercício.");
      return;
    }
    const musculosInput = await construirMusculosInput(linhasMusculos);
    if (!musculosInput.length) {
      alert("Informe ao menos um músculo envolvido.");
      return;
    }
    salvando = true;
    try {
      await updateExercicio(exercicioId, {
        nome: nome.trim(),
        padrao_id: padraoId || null,
        musculos: musculosInput,
      });
      // Foto: troca ou remoção escolhida na edição só vai pro banco aqui, junto com o resto.
      if (novaImagem) await salvarImagemExercicio(exercicioId, novaImagem, exercicio?.imagem_path ?? null);
      else if (removerImagem) await removerImagemExercicio(exercicioId, exercicio?.imagem_path ?? null);
      novaImagem = null;
      removerImagem = false;
      await carregar();
      aba = "historico";
      mostrarToast("Salvo");
    } catch (e) {
      alert("Erro ao salvar: " + (e as Error).message);
    } finally {
      salvando = false;
    }
  }

  async function tentarExcluir() {
    try {
      await deleteExercicio(exercicioId);
      if (onFechar) onFechar();
      else voltar("/treino/exercicios");
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code === "23503" && err.message?.includes("treino_registros")) {
        mostrarConfirmExcluirHistoricoDepois = true;
      } else if (err.code === "23503") {
        alert("Não é possível excluir: esse exercício está em uma ou mais rotinas. Remova-o das rotinas antes de excluir.");
      } else {
        alert("Erro ao excluir: " + (err.message ?? String(e)));
      }
    }
  }

  function excluir() {
    mostrarConfirmExcluir = false;
    void tentarExcluir();
  }

  async function excluirHistoricoEExcluir() {
    mostrarConfirmExcluirHistoricoDepois = false;
    try {
      await excluirHistoricoExercicio(exercicioId);
      historico = [];
    } catch (e) {
      alert("Erro ao excluir histórico: " + (e as Error).message);
      return;
    }
    await tentarExcluir();
  }

  async function confirmarExcluirSessao() {
    if (!sessaoParaExcluir) return;
    const sessao = sessaoParaExcluir;
    sessaoParaExcluir = null;
    try {
      await excluirRegistroExercicioDia(exercicioId, sessao.treinoId, sessao.data);
      historico = historico.filter((s) => s !== sessao);
    } catch (e) {
      alert("Erro ao excluir registro: " + (e as Error).message);
    }
  }
</script>

{#snippet iconVoltar()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="15 6 9 12 15 18" />
  </svg>
{/snippet}
{#snippet iconCheck()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter">
    <polyline points="4 12 10 18 20 6" />
  </svg>
{/snippet}
{#snippet iconLixeira()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 6h18" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
{/snippet}

<div class="container has-bottom-nav">
  <div class="header">
    <button class="back" onclick={() => (onFechar ? onFechar() : voltar("/treino/exercicios"))} aria-label="Voltar">{@render iconVoltar()}</button>
    <h1>{exercicio?.nome ?? ""}</h1>
    {#if aba === "edicao"}
      <button class="atualizar" disabled={salvando} onclick={salvar} aria-label="Atualizar">{@render iconCheck()}</button>
    {:else}
      <span class="header-spacer"></span>
    {/if}
  </div>

  <div class="tabs">
    <button class:active={aba === "historico"} onclick={() => (aba = "historico")}>Histórico</button>
    <button class:active={aba === "edicao"} onclick={() => (aba = "edicao")}>Edição</button>
  </div>

  {#if loading && !carregouAlgumaVez}
    <!-- Espaço reservado: músculos envolvidos, gráfico e as primeiras sessões. -->
    <div class="skeleton" style="height:120px; margin-bottom:var(--space-4); border-radius:var(--radius-lg)"></div>
    <div class="skeleton" style="height:301px; margin-bottom:var(--space-5); border-radius:var(--radius-lg)"></div>
    <div class="skeleton" style="height:160px; margin-bottom:var(--space-3); border-radius:var(--radius-lg)"></div>
    <div class="skeleton" style="height:160px; border-radius:var(--radius-lg)"></div>
  {:else}
    <div class="conteudo" class:carregando={loading}>
    {#if !exercicio}
    <p class="muted">Exercício não encontrado.</p>
  {:else if aba === "historico"}
    {#if musculosDistribuicao.length}
      <div class="musculos-dist">
        <p class="musculos-dist-titulo">Músculos Envolvidos</p>
        {#each musculosDistribuicao as m (m.nome)}
          <div class="musculo-dist-item">
            <span class="musculo-dist-nome">{m.nome}</span>
            <div class="musculo-dist-barra-wrap">
              <div class="musculo-dist-barra" style={`width: ${m.pct}%; background: ${m.cor};`}></div>
            </div>
            <span class="musculo-dist-pct">{m.pct.toFixed(0)}%</span>
          </div>
        {/each}
      </div>
    {/if}
    <ExercicioChart {exercicio} {marcadores} bind:filtroQtd />
    {#if !historico.length}
      <p class="muted">Nenhum registro ainda.</p>
    {:else}
      {#each historicoFiltrado as sessao (sessao.treinoNome + sessao.data)}
        <div class="sessao-card">
          <div class="sessao-header">
            <button
              class="sessao-treino-nome"
              onclick={() =>
                navigate(`/treino/historico/${sessao.treinoId ?? "avulso"}/${sessao.data}/${exercicioId}`)}
            >
              {sessao.treinoNome || "Treino avulso"}
            </button>
            <span class="sessao-data">{formatData(sessao.data)}</span>
            <button
              class="sessao-excluir"
              onclick={() => (sessaoParaExcluir = sessao)}
              aria-label="Excluir esse registro"
            >
              {@render iconLixeira()}
            </button>
          </div>
          {#if marcadoresPorData.has(sessao.data)}
            <button class="sessao-marcador sessao-marcador-btn" onclick={() => abrirMarcarSessao(sessao)}
            >🚩 {marcadoresPorData.get(sessao.data)?.observacao}</button>
          {:else}
            <button class="sessao-marcador-add" onclick={() => abrirMarcarSessao(sessao)}>🚩 Marcar exercício</button>
          {/if}
          {#if observacaoDaSessao(sessao.data)}
            <p class="sessao-observacao">📝 {observacaoDaSessao(sessao.data)}</p>
          {/if}
          <div class="sessao-tabela">
            <div class="sessao-linha sessao-cabecalho">
              <span>Série</span>
              <span>Peso &amp; Repetições</span>
            </div>
            {#each sessao.sets as s (s.serie)}
              <div class="sessao-linha">
                <span class="sessao-serie">{s.serie}</span>
                <span>
                  {s.peso != null && s.repeticoes != null ? `${s.peso} kg x ${s.repeticoes}` : "—"}
                  {#if s.recorde1rm}<span class="sessao-recorde" title="Recorde de 1RM">🏆</span>{/if}
                  {#if s.recordeVolume}<span class="sessao-recorde" title="Recorde de volume">🔥</span>{/if}
                </span>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    {/if}
  {:else if aba === "edicao"}
    <ExercicioCampos bind:nome bind:padraoId bind:linhasMusculos imagemPath={exercicio?.imagem_path ?? null} bind:novaImagem bind:removerImagem />
    <button class="excluir-btn" onclick={() => (mostrarConfirmExcluir = true)}>Excluir Exercício</button>
    {/if}
    </div>
  {/if}
</div>

{#if mostrarConfirmExcluir}
  <ConfirmDialog
    titulo="Tem certeza de que quer excluir este exercício?"
    textoConfirmar="Excluir Exercício"
    onConfirmar={excluir}
    onCancelar={() => (mostrarConfirmExcluir = false)}
  />
{/if}

{#if mostrarConfirmExcluirHistoricoDepois}
  <ConfirmDialog
    titulo="Esse exercício tem histórico de séries registradas. Deseja excluir todo o histórico do exercício?"
    textoConfirmar="Excluir Histórico"
    onConfirmar={excluirHistoricoEExcluir}
    onCancelar={() => (mostrarConfirmExcluirHistoricoDepois = false)}
  />
{/if}

{#if sessaoParaExcluir}
  <ConfirmDialog
    titulo={`Excluir o registro de ${formatData(sessaoParaExcluir.data)}? Só apaga esse dia, não afeta os outros.`}
    textoConfirmar="Excluir Registro"
    onConfirmar={confirmarExcluirSessao}
    onCancelar={() => (sessaoParaExcluir = null)}
  />
{/if}

{#if sessaoParaMarcar}
  <Sheet titulo="Marcar Exercício" onFechar={() => (sessaoParaMarcar = null)}>
    <div class="tipo-marcador-opcoes">
      <button type="button" class:ativo={tipoMarcador === "apenas_marcar"} onclick={() => (tipoMarcador = "apenas_marcar")}
      >Apenas marcar</button>
      <button type="button" class:ativo={tipoMarcador === "desconsiderar"} onclick={() => (tipoMarcador = "desconsiderar")}
      >Desconsiderar</button>
      <button type="button" class:ativo={tipoMarcador === "reiniciar"} onclick={() => (tipoMarcador = "reiniciar")}
      >Reiniciar histórico</button>
    </div>
    <p class="marcador-tipo-dica">
      {#if tipoMarcador === "desconsiderar"}
        Fica no histórico e no gráfico normalmente, mas esse dia não entra na conta de progressão.
      {:else if tipoMarcador === "reiniciar"}
        A conta de progressão passa a considerar só sessões a partir dessa data em diante (ex: troca de equipamento/técnica).
      {:else}
        Só aparece a bandeirinha no histórico e no gráfico — sem efeito na conta de progressão.
      {/if}
    </p>
    <textarea
      class="marcador-input"
      placeholder="Ex: Troquei pra máquina nova, peso não é comparável"
      bind:value={observacaoMarcador}
      rows="3"
    ></textarea>
    <Button onclick={confirmarMarcarSessao} disabled={salvandoMarcador || !observacaoMarcador.trim()}>
      {salvandoMarcador ? "Salvando…" : "Salvar"}
    </Button>
    {#if marcadoresPorData.has(sessaoParaMarcar.data)}
      <Button variant="danger" onclick={removerMarcacaoSessaoAtual} disabled={salvandoMarcador}>Remover marcação</Button>
    {/if}
  </Sheet>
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
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .header h1 {
    flex: 1;
    min-width: 0;
    font-size: var(--font-size-lg);
    margin: 0;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .header-spacer {
    width: 36px;
    flex-shrink: 0;
  }
  .back {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--surface-card);
    border: none;
    color: var(--surface-fg);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
  }
  .back svg {
    width: 18px;
    height: 18px;
  }
  .atualizar {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--surface-card);
    border: none;
    color: var(--surface-fg);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
  }
  .atualizar svg {
    width: 18px;
    height: 18px;
  }
  .atualizar:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .tabs {
    display: flex;
    border-bottom: 1px solid var(--surface-border);
    margin-bottom: var(--space-4);
  }
  .tabs button {
    flex: 1;
    padding: var(--space-3);
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .tabs button.active {
    color: var(--color-primary);
    border-bottom-color: var(--color-primary);
  }
  .musculos-dist {
    margin: 0 0 var(--space-4);
  }
  .musculos-dist-titulo {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--surface-fg);
  }
  .musculo-dist-item {
    display: grid;
    grid-template-columns: 100px 1fr 40px;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-1) 0;
  }
  .musculo-dist-nome {
    font-size: var(--font-size-sm);
    color: var(--surface-fg);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .musculo-dist-barra-wrap {
    height: 10px;
    background: var(--surface-border);
    border-radius: 6px;
    overflow: hidden;
  }
  .musculo-dist-barra {
    height: 100%;
    border-radius: 6px;
  }
  .musculo-dist-pct {
    text-align: right;
    font-weight: 600;
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .sessao-card {
    padding: var(--space-3) 0;
    margin-bottom: var(--space-4);
  }
  .sessao-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-3);
    gap: var(--space-2);
  }
  .sessao-data {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
    flex-shrink: 0;
  }
  .sessao-marcador {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--color-warning, #fbbf24);
  }
  .sessao-marcador-btn {
    display: block;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
    cursor: pointer;
  }
  .sessao-marcador-add {
    display: block;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    padding: 0;
    margin: 0 0 var(--space-2);
    font-family: inherit;
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
    cursor: pointer;
  }
  .tipo-marcador-opcoes {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }
  .tipo-marcador-opcoes button {
    flex: 1;
    padding: var(--space-2) var(--space-1);
    border-radius: var(--radius-md);
    border: 1px solid var(--surface-border);
    background: var(--surface-bg);
    color: var(--surface-muted);
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .tipo-marcador-opcoes button.ativo {
    background: var(--color-secondary);
    color: var(--surface-bg);
    border-color: var(--color-secondary);
  }
  .marcador-tipo-dica {
    margin: 0 0 var(--space-3);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .marcador-input {
    display: block;
    width: 100%;
    box-sizing: border-box;
    background: var(--surface-card);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    padding: var(--space-3);
    margin-bottom: var(--space-3);
    color: var(--surface-fg);
    font-size: var(--font-size-base);
    font-family: inherit;
    resize: none;
  }
  .sessao-observacao {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .sessao-recorde {
    margin-left: var(--space-1);
    font-size: 12px;
  }
  .sessao-excluir {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: none;
    border: none;
    color: var(--color-danger);
    cursor: pointer;
    padding: 0;
  }
  .sessao-excluir svg {
    width: 16px;
    height: 16px;
  }
  .sessao-treino-nome {
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
    font-size: inherit;
    font-weight: 700;
    color: var(--surface-fg);
    cursor: pointer;
    text-align: left;
  }
  .sessao-tabela {
    display: flex;
    flex-direction: column;
  }
  .sessao-linha {
    display: grid;
    grid-template-columns: 40px 1fr;
    gap: var(--space-2);
    padding: var(--space-1) 0;
  }
  .sessao-cabecalho {
    font-size: 11px;
    color: var(--surface-muted);
    text-transform: uppercase;
  }
  .sessao-serie {
    font-weight: 600;
  }
  .excluir-btn {
    width: 100%;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    border: 1px solid var(--color-danger);
    background: none;
    color: var(--color-danger);
    font-size: var(--font-size-base);
    font-weight: 600;
    cursor: pointer;
    margin-top: var(--space-2);
  }
  .muted {
    color: var(--surface-muted);
  }
  .conteudo {
    transition: opacity 0.15s;
  }
  .conteudo.carregando {
    opacity: 0.5;
  }
</style>
