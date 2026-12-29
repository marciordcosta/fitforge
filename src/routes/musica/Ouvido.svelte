<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { voltar } from "../../lib/router.svelte";
  import ConfirmDialog from "../../components/ConfirmDialog.svelte";
  import {
    ouvido,
    carregarAudiosOuvido,
    definirAutomatico,
    TRECHO_MAX_S,
    removerAudioOuvido,
    sortearOuvido,
    alternarOuvido,
    pararOuvido,
  } from "../../lib/musica/ouvido.svelte";
  import type { AudioOuvido } from "../../lib/musica/ouvidoArmazem";
  import OuvidoRecorte from "./OuvidoRecorte.svelte";

  let revelado = $state(false);
  let excluir = $state<AudioOuvido | null>(null);
  let entrada: HTMLInputElement;
  // Arquivos escolhidos aguardando o recorte, um de cada vez.
  let fila = $state<File[]>([]);

  onMount(() => {
    void carregarAudiosOuvido();
  });
  // O áudio só toca com a tela aberta.
  onDestroy(pararOuvido);

  // Cada sorteio novo volta a esconder a resposta.
  $effect(() => {
    void ouvido.sorteio;
    revelado = false;
  });

  async function aoEscolher(e: Event) {
    const alvo = e.currentTarget as HTMLInputElement;
    if (alvo.files?.length) fila = [...fila, ...Array.from(alvo.files)];
    alvo.value = "";
  }

  function textoDeslocamento(n: number): string {
    if (n === 0) return "Tom original";
    return `${n > 0 ? "+" : "−"}${Math.abs(n)} ${Math.abs(n) === 1 ? "semitom" : "semitons"}`;
  }

  function tamanho(bytes: number): string {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
</script>

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={() => voltar("/musica")} aria-label="Voltar">‹</button>
      <h1>Ouvido</h1>
    </div>
    <button class="icon-btn" onclick={() => entrada.click()} aria-label="Importar áudio">+</button>
  </div>
  <input bind:this={entrada} type="file" accept="audio/*" multiple hidden onchange={aoEscolher} />

  {#if fila.length > 0}
    {#key fila[0]}
      <OuvidoRecorte arquivo={fila[0]} restantes={fila.length - 1} onConcluir={() => (fila = fila.slice(1))} />
    {/key}
  {:else}
  <div class="painel">
    {#if !ouvido.carregou}
      <p class="muted">Carregando…</p>
    {:else if ouvido.audios.length === 0}
      <p class="muted">Importe músicas ou gravações (de preferência só a voz) com o botão +. Você escolhe um trecho de até {TRECHO_MAX_S} segundos de cada uma.</p>
    {:else if !ouvido.sorteio}
      <p class="dica">Ache o tom no violão. O app sorteia um áudio e muda o tom em até 4 semitons para cima ou para baixo.</p>
      <button class="principal" onclick={sortearOuvido}>Sortear</button>
    {:else}
      <div class="resposta">
        {#if ouvido.preparando}
          <span class="muted">Preparando…</span>
        {:else if revelado}
          <span class="nome-audio">{ouvido.sorteio.nome}</span>
          <span class="desloc">{textoDeslocamento(ouvido.sorteio.semitons)}</span>
        {:else}
          <span class="oculto">? ? ?</span>
        {/if}
        <button
          class="olho"
          aria-label={revelado ? "Esconder" : "Revelar"}
          disabled={ouvido.preparando}
          onclick={() => (revelado = !revelado)}
        >
          {#if revelado}
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M1 1l22 22"/></svg>
          {:else}
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          {/if}
        </button>
      </div>
      <div class="botoes">
        <button class="principal" disabled={ouvido.preparando} onclick={alternarOuvido}>
          {ouvido.tocando ? "Pausar" : "Tocar"}
        </button>
        <button class="secundario" disabled={ouvido.preparando} onclick={sortearOuvido}>Redefinir</button>
      </div>
    {/if}
    {#if ouvido.erro}<p class="erro">{ouvido.erro}</p>{/if}
  </div>

  <button
    class="auto"
    class:ligado={ouvido.automatico}
    role="switch"
    aria-checked={ouvido.automatico}
    onclick={() => definirAutomatico(!ouvido.automatico)}
  >
    <span class="auto-texto">
      <b>Modo automático</b>
      <span>{ouvido.automatico ? "Passa para o próximo ao fim do trecho" : "Repete o mesmo trecho até você redefinir"}</span>
    </span>
    <span class="chave"><span class="bolinha"></span></span>
  </button>

  {#if ouvido.audios.length > 0}
    <h2>Áudios importados ({ouvido.audios.length})</h2>
    {#each ouvido.audios as a (a.id)}
      <div class="item">
        <div class="info">
          <span class="nome">{a.nome}</span>
          <span class="resumo">{tamanho(a.tamanho)}</span>
        </div>
        <button class="remover" aria-label="Excluir {a.nome}" onclick={() => (excluir = a)}>✕</button>
      </div>
    {/each}
  {/if}
  {/if}
</div>

{#if excluir}
  {@const alvo = excluir}
  <ConfirmDialog
    titulo={`Excluir "${alvo.nome}" deste aparelho?`}
    textoConfirmar="Excluir"
    onConfirmar={async () => {
      excluir = null;
      await removerAudioOuvido(alvo.id);
    }}
    onCancelar={() => (excluir = null)}
  />
{/if}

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
  h2 {
    font-size: var(--font-size-base);
    margin: var(--space-5) 0 var(--space-3);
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
  .painel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
    min-height: 168px;
    justify-content: center;
  }
  .dica,
  .muted {
    margin: 0;
    text-align: center;
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .resposta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 56px;
  }
  .resposta > span:first-child,
  .resposta > .nome-audio {
    flex: 1;
    min-width: 0;
  }
  .oculto {
    font-size: 28px;
    font-weight: 800;
    letter-spacing: 6px;
    color: var(--surface-muted);
  }
  .nome-audio {
    display: block;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .desloc {
    font-size: var(--font-size-md);
    font-weight: 800;
    color: var(--color-primary);
    white-space: nowrap;
  }
  .olho {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 50%;
    background: var(--surface-bg);
    color: var(--surface-fg);
    cursor: pointer;
  }
  .olho:disabled {
    opacity: 0.4;
  }
  .botoes {
    display: flex;
    gap: var(--space-3);
  }
  .principal,
  .secundario {
    flex: 1;
    height: 56px;
    border-radius: var(--radius-md);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .principal {
    border: none;
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .secundario {
    border: 1px solid var(--surface-border);
    background: var(--surface-bg);
    color: var(--surface-fg);
  }
  /* Sozinho na coluna do painel, não pode esticar: mantém os 56px do metrônomo. */
  .painel > .principal {
    flex: none;
  }
  .principal:disabled,
  .secundario:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .auto {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    margin-top: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .auto.ligado {
    border-color: var(--color-primary);
  }
  .auto-texto {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .auto-texto span {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .chave {
    flex-shrink: 0;
    width: 44px;
    height: 26px;
    padding: 3px;
    border-radius: 13px;
    background: var(--surface-border);
    transition: background 0.15s;
  }
  .ligado .chave {
    background: var(--color-primary);
  }
  .bolinha {
    display: block;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.15s;
  }
  .ligado .bolinha {
    transform: translateX(18px);
  }
  .erro {
    margin: 0;
    text-align: center;
    color: var(--color-danger, #e5484d);
    font-size: var(--font-size-sm);
  }
  .item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .nome {
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .resumo {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .remover {
    width: 32px;
    height: 32px;
    border: none;
    background: none;
    color: var(--surface-muted);
    font-size: 16px;
    cursor: pointer;
  }
</style>
