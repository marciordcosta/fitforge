<script lang="ts">
  import { navigate, voltar } from "../../lib/router.svelte";
  import { cacheInvalidacao } from "../../lib/offline/cache.svelte";
  import { listMusicaRotinas, type MusicaRotina } from "../../lib/musica/musicaApi";
  import { musicaSessao } from "../../lib/musica/musicaSessao.svelte";
  import { formatarDuracao } from "../../lib/musica/formatar";

  let rotinas = $state<MusicaRotina[]>([]);
  let carregou = $state(false);
  let erro = $state<string | null>(null);

  async function carregar() {
    try {
      rotinas = await listMusicaRotinas();
      erro = null;
    } catch (e) {
      erro = (e as Error).message;
    }
    carregou = true;
  }

  // Recarrega quando a cópia guardada muda (salvou/excluiu uma rotina).
  $effect(() => {
    cacheInvalidacao.versao("musica");
    void carregar();
  });

  function resumo(r: MusicaRotina): string {
    const series = r.exercicios.reduce((n, e) => n + e.series.length, 0);
    const seg = r.exercicios.reduce((n, e) => n + e.series.reduce((t, s) => t + s.duracao_seg, 0), 0);
    const ex = `${r.exercicios.length} ${r.exercicios.length === 1 ? "exercício" : "exercícios"}`;
    return seg > 0 ? `${ex} · ${series} ${series === 1 ? "série" : "séries"} · ${formatarDuracao(seg)}` : ex;
  }
</script>

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={() => voltar("/musica")} aria-label="Voltar">‹</button>
      <h1>Rotinas</h1>
    </div>
    <button class="icon-btn" onclick={() => navigate("/musica/rotina/nova")} aria-label="Nova rotina">+</button>
  </div>

  {#if musicaSessao.atual}
    <button class="em-andamento" onclick={() => navigate(`/musica/rotina/${musicaSessao.atual?.rotinaId}/ao-vivo`)}>
      <span class="ponto"></span>
      Sessão em andamento: {musicaSessao.atual.nome}
    </button>
  {/if}

  {#if !carregou}
    <div class="skeleton" style="height:84px; margin-bottom:var(--space-3); border-radius:var(--radius-lg)"></div>
    <div class="skeleton" style="height:84px; margin-bottom:var(--space-3); border-radius:var(--radius-lg)"></div>
  {:else if erro}
    <p class="muted">Não deu para carregar: {erro}</p>
  {:else if rotinas.length === 0}
    <p class="muted vazio">Nenhuma rotina ainda. Toque em + para criar a primeira.</p>
  {:else}
    {#each rotinas as r (r.id)}
      <div class="card-rotina">
        <button class="corpo" onclick={() => navigate(`/musica/rotina/${r.id}`)}>
          <span class="nome">{r.nome}</span>
          <span class="resumo">{resumo(r)}</span>
        </button>
        <button class="iniciar" disabled={r.exercicios.length === 0} onclick={() => navigate(`/musica/rotina/${r.id}/ao-vivo`)}>
          {musicaSessao.atual?.rotinaId === r.id ? "Continuar" : "Iniciar"}
        </button>
      </div>
    {/each}
  {/if}
</div>

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    padding: calc(var(--space-6) + env(safe-area-inset-top, 0px)) var(--space-4) calc(var(--bottom-nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-5));
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    margin-bottom: var(--space-4);
  }
  .titulo-linha {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  h1 {
    font-size: var(--font-size-lg);
    margin: 0;
  }
  .voltar {
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 50%;
    background: var(--surface-card);
    color: var(--surface-fg);
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }
  .icon-btn {
    width: 32px;
    height: 32px;
    border: none;
    background: none;
    color: var(--color-primary);
    font-size: 28px;
    line-height: 1;
    cursor: pointer;
  }
  .em-andamento {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    height: 44px;
    margin-bottom: var(--space-3);
    padding: 0 var(--space-3);
    border: 1px solid var(--color-success);
    border-radius: var(--radius-md);
    background: var(--color-success-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    text-align: left;
    cursor: pointer;
  }
  .ponto {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-success);
  }
  .card-rotina {
    display: flex;
    align-items: stretch;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .corpo {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 4px;
    border: none;
    background: none;
    color: var(--surface-fg);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    padding: 0;
  }
  .nome {
    font-size: var(--font-size-md);
    font-weight: 700;
  }
  .resumo {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .iniciar {
    flex-shrink: 0;
    min-width: 88px;
    border: none;
    border-radius: var(--radius-md);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .iniciar:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .muted {
    color: var(--surface-muted);
  }
  .vazio {
    text-align: center;
    padding-top: var(--space-5);
  }
</style>
