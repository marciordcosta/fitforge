<script lang="ts">
  import { navigate } from "../../lib/router.svelte";
  import {
    metronomo,
    BPM_MIN,
    BPM_MAX,
    NUMERADOR_MIN,
    NUMERADOR_MAX,
    DENOMINADORES,
    SONS,
    alternarMetronomo,
    ajustarBpm,
    definirBpm,
    definirNumerador,
    definirDenominador,
    definirSom,
    definirVolume,
    tocarAndamento,
  } from "../../lib/musica/metronomo.svelte";

  function aoDigitarBpm(e: Event) {
    const campo = e.currentTarget as HTMLInputElement;
    definirBpm(Number(campo.value));
    campo.value = String(metronomo.bpm);
  }
</script>

<div class="container has-bottom-nav">
  <div class="header">
    <button class="voltar" onclick={() => navigate("/musica")} aria-label="Voltar">‹</button>
    <h1>Metrônomo</h1>
  </div>

  <div class="bpm-bloco">
    <input
      class="bpm-valor"
      type="number"
      inputmode="numeric"
      min={BPM_MIN}
      max={BPM_MAX}
      value={metronomo.bpm}
      onchange={aoDigitarBpm}
      aria-label="BPM"
    />
    <span class="bpm-rotulo">BPM</span>
  </div>

  <input
    class="deslizante"
    type="range"
    min={BPM_MIN}
    max={BPM_MAX}
    step="1"
    value={metronomo.bpm}
    oninput={(e) => definirBpm(Number(e.currentTarget.value))}
    aria-label="BPM"
  />

  <div class="ajustes-bpm">
    <button onclick={() => ajustarBpm(-5)}>−5</button>
    <button onclick={() => ajustarBpm(-1)}>−1</button>
    <button onclick={() => ajustarBpm(1)}>+1</button>
    <button onclick={() => ajustarBpm(5)}>+5</button>
  </div>

  <div class="acoes">
    <button class="tocar" class:ativo={metronomo.tocando} onclick={alternarMetronomo}>
      {metronomo.tocando ? "Parar" : "Iniciar"}
    </button>
    <button class="andamento" onclick={tocarAndamento}>Tap tempo</button>
  </div>

  <div class="secao">
    <p class="secao-titulo">Compasso</p>
    <div class="compasso">
      <div class="stepper">
        <button onclick={() => definirNumerador(metronomo.numerador - 1)} disabled={metronomo.numerador <= NUMERADOR_MIN} aria-label="Menos tempos">−</button>
        <span class="stepper-valor">{metronomo.numerador}</span>
        <button onclick={() => definirNumerador(metronomo.numerador + 1)} disabled={metronomo.numerador >= NUMERADOR_MAX} aria-label="Mais tempos">+</button>
      </div>
      <span class="barra">/</span>
      <div class="chips">
        {#each DENOMINADORES as d (d)}
          <button class="chip" class:ativo={metronomo.denominador === d} onclick={() => definirDenominador(d)}>{d}</button>
        {/each}
      </div>
      <!-- Batidas do compasso, ocupando o resto da linha: a atual acende (a primeira, em destaque). Se não couber ao lado, desce pra linha de baixo. -->
      <div class="batidas" aria-hidden="true">
        {#each Array(metronomo.numerador) as _, i (i)}
          <span class="batida" class:primeira={i === 0} class:acesa={metronomo.batidaAtual === i}></span>
        {/each}
      </div>
    </div>
  </div>

  <div class="secao">
    <p class="secao-titulo">Som</p>
    <div class="chips">
      {#each SONS as s (s.valor)}
        <button class="chip largo" class:ativo={metronomo.som === s.valor} onclick={() => definirSom(s.valor)}>{s.rotulo}</button>
      {/each}
    </div>
  </div>

  <div class="secao">
    <p class="secao-titulo">Volume</p>
    <input
      class="deslizante"
      type="range"
      min="0"
      max="1"
      step="0.05"
      value={metronomo.volume}
      oninput={(e) => definirVolume(Number(e.currentTarget.value))}
      aria-label="Volume"
    />
  </div>
</div>

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    /* O rodapé precisa vencer o padding-bottom de .has-bottom-nav (este seletor tem mais peso). */
    padding: var(--space-4) var(--space-4) calc(var(--bottom-nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-5));
  }
  .header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 36px;
    margin-bottom: var(--space-4);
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
  .batidas {
    flex: 1 1 120px;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-1);
    height: 40px;
    min-width: 0;
  }
  .batida {
    flex: 1 1 0;
    min-width: 0;
    max-width: 24px;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--surface-border);
    transition: background 60ms linear, transform 60ms linear;
  }
  .batida.primeira {
    box-shadow: 0 0 0 2px var(--color-accent);
  }
  .batida.acesa {
    background: var(--color-primary);
    transform: scale(1.2);
  }
  .batida.primeira.acesa {
    background: var(--color-accent);
  }
  .bpm-bloco {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 112px;
  }
  .bpm-valor {
    width: 100%;
    border: none;
    background: none;
    color: var(--surface-fg);
    font-family: inherit;
    font-size: 72px;
    font-weight: 800;
    line-height: 1.1;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .bpm-valor::-webkit-outer-spin-button,
  .bpm-valor::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  .bpm-valor:focus {
    outline: none;
  }
  .bpm-rotulo {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
    letter-spacing: 0.12em;
  }
  .deslizante {
    width: 100%;
    margin: 0 0 var(--space-3);
    accent-color: var(--color-primary);
    touch-action: pan-y;
  }
  .ajustes-bpm {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .ajustes-bpm button,
  .andamento {
    height: 44px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    cursor: pointer;
  }
  /* Iniciar/Parar e Tap tempo lado a lado. */
  .acoes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }
  .tocar {
    height: 56px;
    border: none;
    border-radius: var(--radius-lg);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-size: var(--font-size-md);
    font-weight: 800;
    cursor: pointer;
  }
  .tocar.ativo {
    background: var(--color-negative-bg);
    color: var(--color-danger);
  }
  .andamento {
    height: 56px;
    border-radius: var(--radius-lg);
    font-size: var(--font-size-md);
    color: var(--surface-muted);
    transition: background 80ms linear, color 80ms linear, transform 80ms linear;
  }
  /* Feedback visual a cada toque, junto com o clique. */
  .andamento:active {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: var(--color-primary-fg);
    transform: scale(0.98);
  }
  .secao {
    margin-bottom: var(--space-4);
  }
  .secao-titulo {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .compasso {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .barra {
    font-size: var(--font-size-lg);
    color: var(--surface-muted);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .stepper button {
    width: 40px;
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: 50%;
    background: var(--surface-card);
    color: var(--surface-fg);
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }
  .stepper button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .stepper-valor {
    min-width: 28px;
    text-align: center;
    font-size: var(--font-size-lg);
    font-weight: 700;
  }
  .chips {
    display: flex;
    gap: var(--space-2);
  }
  .chip {
    min-width: 44px;
    height: 40px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-muted);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    cursor: pointer;
  }
  .chip.largo {
    flex: 1;
  }
  .chip.ativo {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
</style>
