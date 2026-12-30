<script lang="ts">
  import { router, navigate } from "../../lib/router.svelte";
  import { metronomo } from "../../lib/musica/metronomo.svelte";
  import { improviso } from "../../lib/musica/improviso.svelte";

  // Fora de /musica (a aba fica montada escondida) não há sub-rota: evita ler segmentos de outras abas.
  const segmentos = $derived(
    router.path.startsWith("/musica") ? router.path.replace(/^\/musica\/?/, "").split("/").filter(Boolean) : [],
  );

  const CARDS = [
    { chave: "metronomo", titulo: "Metrônomo", texto: "Treino livre: BPM, compasso e clique", pronto: true },
    { chave: "rotinas", titulo: "Rotinas", texto: "Exercícios em sequência, com BPM e duração", pronto: true },
    { chave: "ouvido", titulo: "Ouvido", texto: "Ache o tom de uma música sorteada", pronto: true },
    { chave: "improviso", titulo: "Improviso", texto: "Base por acordes em graus, com estilo e tom", pronto: true },
    { chave: "afinador", titulo: "Afinador", texto: "Violão, guitarra e cromático, pelo microfone", pronto: true },
  ];
</script>

{#snippet carregando()}
  <p class="tab-carregando">Carregando…</p>
{/snippet}

{#if segmentos[0] === "metronomo"}
  {#await import("./Metronomo.svelte")}
    {@render carregando()}
  {:then { default: Metronomo }}
    <Metronomo />
  {/await}
{:else if segmentos[0] === "ouvido"}
  {#await import("./Ouvido.svelte")}
    {@render carregando()}
  {:then { default: Ouvido }}
    <Ouvido />
  {/await}
{:else if segmentos[0] === "afinador"}
  {#await import("./Afinador.svelte")}
    {@render carregando()}
  {:then { default: Afinador }}
    <Afinador />
  {/await}
{:else if segmentos[0] === "improviso"}
  {#await import("./Improviso.svelte")}
    {@render carregando()}
  {:then { default: Improviso }}
    <Improviso />
  {/await}
{:else if segmentos[0] === "rotinas"}
  {#await import("./MusicaRotinas.svelte")}
    {@render carregando()}
  {:then { default: MusicaRotinas }}
    <MusicaRotinas />
  {/await}
{:else if segmentos[0] === "rotina" && segmentos[1] === "nova"}
  {#await import("./MusicaRotinaEditor.svelte")}
    {@render carregando()}
  {:then { default: MusicaRotinaEditor }}
    <MusicaRotinaEditor rotinaId={null} />
  {/await}
{:else if segmentos[0] === "rotina" && segmentos[1] && segmentos[2] === "ao-vivo"}
  {#await import("./MusicaAoVivo.svelte")}
    {@render carregando()}
  {:then { default: MusicaAoVivo }}
    {#key segmentos[1]}
      <MusicaAoVivo rotinaId={segmentos[1]} />
    {/key}
  {/await}
{:else if segmentos[0] === "rotina" && segmentos[1]}
  {#await import("./MusicaRotinaEditor.svelte")}
    {@render carregando()}
  {:then { default: MusicaRotinaEditor }}
    {#key segmentos[1]}
      <MusicaRotinaEditor rotinaId={segmentos[1]} />
    {/key}
  {/await}
{:else}
  <div class="container has-bottom-nav">
    <div class="header"><h1>Música</h1></div>
    <div class="cards">
      {#each CARDS as c (c.chave)}
        <button
          type="button"
          class="card-modo"
          class:desativado={!c.pronto}
          disabled={!c.pronto}
          onclick={() => navigate(`/musica/${c.chave}`)}
        >
          <span class="titulo">
            {c.titulo}
            {#if (c.chave === "metronomo" && metronomo.tocando) || (c.chave === "improviso" && improviso.tocando)}<span class="ao-vivo" title="Tocando agora"></span>{/if}
          </span>
          <span class="texto">{c.texto}</span>
          {#if !c.pronto}<span class="breve">Em breve</span>{/if}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    /* O rodapé precisa vencer o padding-bottom de .has-bottom-nav (este seletor tem mais peso). */
    padding: calc(var(--space-6) + env(safe-area-inset-top, 0px)) var(--space-4) calc(var(--bottom-nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-5));
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    margin-bottom: var(--space-4);
  }
  h1 {
    font-size: var(--font-size-lg);
    margin: 0;
  }
  .cards {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .card-modo {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-start;
    gap: var(--space-2);
    height: 132px;
    padding: var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .card-modo.desativado {
    cursor: default;
    opacity: 0.55;
  }
  .titulo {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-md);
    font-weight: 700;
  }
  .texto {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .breve {
    position: absolute;
    left: var(--space-4);
    bottom: var(--space-3);
    font-size: 11px;
    color: var(--surface-muted);
  }
  .ao-vivo {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-success);
  }
  .tab-carregando {
    text-align: center;
    color: var(--surface-muted);
    padding-top: var(--space-6);
  }
</style>
