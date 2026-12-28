<script lang="ts">
  /** Figura da nota que vale 1 tempo no compasso: mínima (vazada), semínima (cheia), colcheia (1 colchete), semicolcheia (2). */
  let { denominador, tamanho = 22 }: { denominador: number; tamanho?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={tamanho} height={tamanho} aria-hidden="true" style="display:block">
  <ellipse
    cx="9"
    cy="19"
    rx="4.4"
    ry="3.2"
    transform="rotate(-20 9 19)"
    fill={denominador === 2 ? "none" : "currentColor"}
    stroke="currentColor"
    stroke-width="2"
  />
  <line x1="13" y1="18" x2="13" y2="3" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  {#if denominador >= 8}
    <path d="M13 3c.5 4 5.5 5 5 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  {/if}
  {#if denominador >= 16}
    <path d="M13 8c.5 4 5.5 5 5 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  {/if}
</svg>
