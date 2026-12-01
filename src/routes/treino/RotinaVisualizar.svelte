<script lang="ts">
  import CarregandoBloco from "../../components/CarregandoBloco.svelte";
  import ExercicioAvatar from "../../components/ExercicioAvatar.svelte";
  import { navigate, voltar } from "../../lib/router.svelte";
  import { formatMinSeg } from "../../lib/tempo";
  import ConfirmDialog from "../../components/ConfirmDialog.svelte";
  import ActionSheet from "../../components/ActionSheet.svelte";
  import {
    getTreino,
    duplicateTreino,
    deleteTreino,
    getObservacoesAtuais,
    getUltimoRegistro,
    labelDiaSemanaRelativo,
    type TreinoComExercicios,
  } from "../../lib/treinoApi";

  let { treinoId }: { treinoId: string } = $props();

  let treino = $state<TreinoComExercicios | null>(null);
  let observacoesPorExercicio = $state<Map<string, string>>(new Map());
  /** Peso da última vez que cada série foi registrada (independente de rotina) — usado como
   * fallback quando a rotina não tem peso_alvo definido pra série, em vez de mostrar "—". Chave
   * "exercicio_id:serie". */
  let ultimoPesoPorSerie = $state<Map<string, number>>(new Map());
  let loading = $state(true);
  let erroCarregar = $state<string | null>(null);
  let processando = $state(false);
  let confirmandoExclusao = $state(false);
  let menuAberto = $state(false);

  function pesoExibido(exercicioId: string, s: { serie: number; peso_alvo: number | null }): number | null {
    return s.peso_alvo ?? ultimoPesoPorSerie.get(`${exercicioId}:${s.serie}`) ?? null;
  }

  async function carregar() {
    loading = true;
    erroCarregar = null;
    try {
      treino = await getTreino(treinoId);
      const exercicioIds = treino?.exercicios.map((e) => e.exercicio_id) ?? [];
      const [obs, ultimos] = await Promise.all([
        getObservacoesAtuais(exercicioIds),
        Promise.all([...new Set(exercicioIds)].map(async (id) => [id, await getUltimoRegistro(id)] as const)),
      ]);
      observacoesPorExercicio = obs;
      const mapa = new Map<string, number>();
      for (const [exercicioId, registros] of ultimos) {
        for (const r of registros) {
          if (r.peso != null) mapa.set(`${exercicioId}:${r.serie}`, r.peso);
        }
      }
      ultimoPesoPorSerie = mapa;
    } catch (e) {
      erroCarregar = (e as Error).message;
    } finally {
      loading = false;
    }
  }

  void carregar();

  async function duplicar() {
    if (!treino) return;
    processando = true;
    try {
      const novoId = await duplicateTreino(treino.id);
      navigate(`/treino/rotina/${novoId}/ver`);
    } catch (err) {
      alert("Erro ao duplicar rotina: " + (err as Error).message);
      processando = false;
    }
  }

  async function excluir() {
    if (!treino) return;
    processando = true;
    try {
      await deleteTreino(treino.id);
      voltar("/treino");
    } catch (err) {
      alert("Erro ao excluir rotina: " + (err as Error).message);
      processando = false;
    }
  }
</script>

{#snippet iconVoltar()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="15 6 9 12 15 18" />
  </svg>
{/snippet}

{#snippet iconEditar()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
{/snippet}
{#snippet iconDuplicar()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
{/snippet}
{#snippet iconExcluir()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
{/snippet}
{#snippet iconDistribuicao()}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
    <path d="M22 12A10 10 0 0 0 12 2v10z" />
  </svg>
{/snippet}
{#snippet iconMenu()}
  <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
    <circle cx="12" cy="5" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="12" cy="19" r="1.8" />
  </svg>
{/snippet}

<div class="header-fixo">
  <div class="header-fixo-inner">
    <button class="back" onclick={() => voltar("/treino")} aria-label="Voltar">{@render iconVoltar()}</button>
    <h1>
      {treino?.nome_treino ?? ""}
      {#if treino?.dia_semana != null}
        <span class="dia-inline">{labelDiaSemanaRelativo(treino.dia_semana)}</span>
      {/if}
    </h1>
    {#if treino}
      <button class="menu-btn" onclick={() => (menuAberto = true)} disabled={processando} aria-label="Mais opções">
        {@render iconMenu()}
      </button>
    {:else}
      <span class="header-spacer"></span>
    {/if}
  </div>
</div>

<div class="container has-bottom-nav">
  {#if loading}
    <CarregandoBloco linhas={4} altura={110} />
  {:else if erroCarregar}
    <p class="erro">Erro ao carregar: {erroCarregar}</p>
  {:else if !treino}
    <p class="muted">Rotina não encontrada.</p>
  {:else}
    {#if !treino.exercicios.length}
      <p class="muted">Nenhum exercício adicionado ainda.</p>
    {:else}
      {#each treino.exercicios.slice().sort((a, b) => a.ordem - b.ordem) as te (te.id)}
        <div class="exercicio-card">
          <div class="exercicio-titulo">
            <ExercicioAvatar nome={te.exercicio?.nome ?? ""} imagemPath={te.exercicio?.imagem_path ?? null} tamanho={32} />
            <h2>{te.exercicio?.nome ?? ""}</h2>
          </div>
          {#if observacoesPorExercicio.get(te.exercicio_id)}
            <p class="observacao">{observacoesPorExercicio.get(te.exercicio_id)}</p>
          {/if}
          {#if te.descanso_seg != null}
            <p class="descanso">⏱ Descanso: {formatMinSeg(te.descanso_seg)}</p>
          {/if}
          {#if te.series.length}
            <div class="series-lista">
              <div class="series-cabecalho">
                <span>Série</span>
                <span>Kg</span>
                <span>Intervalo de repetição</span>
              </div>
              {#each te.series.slice().sort((a, b) => a.serie - b.serie) as s (s.serie)}
                {@const peso = pesoExibido(te.exercicio_id, s)}
                <div class="series-linha">
                  <span class="serie-num">{s.serie}</span>
                  <span>{peso != null ? `${peso}kg` : "—"}</span>
                  <span>
                    {s.rep_min != null && s.rep_max != null
                      ? `${s.rep_min} a ${s.rep_max}`
                      : (s.rep_min ?? s.rep_max ?? "—")}
                  </span>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/each}
      <button
        class="iniciar-rotina-btn"
        onclick={() =>
          navigate(`/treino/log/${treino!.id}?origem=${encodeURIComponent(`/treino/rotina/${treino!.id}/ver`)}`)}
      >
        Iniciar Rotina
      </button>
    {/if}
  {/if}
</div>

{#if menuAberto && treino}
  <ActionSheet
    onFechar={() => (menuAberto = false)}
    opcoes={[
      { label: "Editar", icon: iconEditar, onSelect: () => navigate(`/treino/rotina/${treino!.id}`) },
      {
        label: "Distribuição",
        icon: iconDistribuicao,
        onSelect: () => navigate(`/treino/distribuicao/rotina/${treino!.id}/editor`),
      },
      { label: "Duplicar", icon: iconDuplicar, onSelect: duplicar },
      { label: "Remover", icon: iconExcluir, destructive: true, onSelect: () => (confirmandoExclusao = true) },
    ]}
  />
{/if}

{#if confirmandoExclusao}
  <ConfirmDialog
    titulo="Tem certeza de que quer excluir esta rotina?"
    textoConfirmar="Excluir Rotina"
    onConfirmar={excluir}
    onCancelar={() => (confirmandoExclusao = false)}
  />
{/if}

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    padding-top: var(--space-4);
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
  .header-fixo {
    position: sticky;
    top: 0;
    z-index: 20;
    background: var(--surface-card);
    border-bottom: 1px solid var(--surface-border);
  }
  .header-fixo-inner {
    max-width: 480px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-4);
    padding-top: max(var(--space-4), env(safe-area-inset-top, 0px));
  }
  .header-fixo-inner h1 {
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
  .menu-btn {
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
  .menu-btn svg {
    width: 18px;
    height: 18px;
  }
  .menu-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .dia-inline {
    display: block;
    font-size: var(--font-size-sm);
    font-weight: 400;
    color: var(--surface-muted);
  }
  .exercicio-card {
    padding: var(--space-3) 0;
    margin-bottom: var(--space-4);
  }
  .exercicio-titulo {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-1);
  }
  .exercicio-card h2 {
    font-size: var(--font-size-md);
    color: var(--color-primary);
    margin: 0;
    min-width: 0;
  }
  .observacao {
    font-size: var(--font-size-base);
    color: var(--surface-muted);
    margin: 0 0 var(--space-1);
  }
  .descanso {
    font-size: var(--font-size-base);
    color: var(--surface-muted);
    margin: 0 0 var(--space-3);
  }
  .series-lista {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .series-cabecalho {
    display: grid;
    grid-template-columns: 32px 1fr 1fr;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
    text-transform: uppercase;
    padding-bottom: var(--space-1);
  }
  .series-linha {
    display: grid;
    grid-template-columns: 32px 1fr 1fr;
    gap: var(--space-2);
    align-items: center;
    font-size: var(--font-size-base);
    color: var(--surface-fg);
  }
  .serie-num {
    width: 32px;
    height: 32px;
    border-radius: 6px;
    background: var(--surface-card);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
    font-size: var(--font-size-base);
  }
  .muted {
    color: var(--surface-muted);
  }
  .iniciar-rotina-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    width: 100%;
    margin-top: var(--space-2);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    border: none;
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-size: var(--font-size-base);
    font-weight: 700;
    font-family: inherit;
    cursor: pointer;
  }
</style>
