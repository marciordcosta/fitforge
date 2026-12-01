<script lang="ts">
  import { urlImagemExercicio } from "../lib/treinoApi";
  import { imagemDoExercicio } from "../lib/imagensExercicio.svelte";

  /** Círculo do exercício: a foto da máquina (recortada em círculo) ou, sem foto, as iniciais do nome. */
  let {
    nome,
    imagemPath = undefined,
    exercicioId = undefined,
    tamanho = 40,
    previa = null,
  }: {
    nome: string;
    /** Caminho da foto já salva. Se não vier (undefined), usa `exercicioId` pra achar a foto do catálogo. */
    imagemPath?: string | null;
    exercicioId?: string;
    /** Diâmetro em px. */
    tamanho?: number;
    /** Link local (foto ainda não salva): tem prioridade sobre a salva. */
    previa?: string | null;
  } = $props();

  const caminho = $derived(imagemPath !== undefined ? imagemPath : exercicioId ? imagemDoExercicio(exercicioId) : null);
  const url = $derived(previa ?? urlImagemExercicio(caminho));

  function iniciais(texto: string): string {
    const partes = texto.trim().split(/\s+/);
    return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase();
  }
</script>

<span
  class="avatar"
  style={`width:${tamanho}px;height:${tamanho}px;font-size:${Math.max(10, Math.round(tamanho * 0.32))}px;`}
  aria-hidden="true"
>
  {#if url}
    <img src={url} alt="" loading="lazy" decoding="async" draggable="false" />
  {:else}
    {iniciais(nome)}
  {/if}
</span>

<style>
  .avatar {
    flex-shrink: 0;
    border-radius: 50%;
    overflow: hidden;
    background: var(--surface-border);
    color: var(--surface-fg);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    user-select: none;
  }
  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
</style>
