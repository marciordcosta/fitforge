<script lang="ts">
  import { urlImagemExercicio } from "../lib/treinoApi";

  /** Foto da máquina em tamanho grande, por cima da tela. Toque em qualquer lugar (ou no X) para fechar. */
  let { nome, imagemPath, onFechar }: { nome: string; imagemPath: string; onFechar: () => void } = $props();

  const url = $derived(urlImagemExercicio(imagemPath));
</script>

<div
  class="fundo"
  role="dialog"
  aria-label={`Foto de ${nome}`}
  tabindex="-1"
  onclick={onFechar}
  onkeydown={(e) => e.key === "Escape" && onFechar()}
>
  <button type="button" class="fechar" onclick={onFechar} aria-label="Fechar">✕</button>
  {#if url}
    <img src={url} alt={nome} />
  {/if}
  <p class="nome">{nome}</p>
</div>

<style>
  .fundo {
    position: fixed;
    inset: 0;
    z-index: 600;
    background: rgba(0, 0, 0, 0.85);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    padding: var(--space-4);
    cursor: zoom-out;
  }
  img {
    width: min(86vw, 420px);
    height: min(86vw, 420px);
    object-fit: cover;
    border-radius: var(--radius-lg);
  }
  .nome {
    margin: 0;
    color: #fff;
    font-size: var(--font-size-base);
    text-align: center;
  }
  .fechar {
    position: absolute;
    top: max(var(--space-4), env(safe-area-inset-top, 0px));
    right: var(--space-4);
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.15);
    color: #fff;
    cursor: pointer;
  }
</style>
