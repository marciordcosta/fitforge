<script lang="ts">
  import { onDestroy } from "svelte";
  import { voltar } from "../../lib/router.svelte";
  import { metronomo, pararMetronomo } from "../../lib/musica/metronomo.svelte";
  import { improviso, pararImproviso } from "../../lib/musica/improviso.svelte";
  import {
    afinador,
    CORDAS,
    iniciarAfinador,
    pararAfinador,
    definirModoAfinador,
    definirReferenciaAfinador,
    nomeNota,
    oitavaNota,
  } from "../../lib/musica/afinador.svelte";

  const AFINADO = 3; // dentro de ±3 centésimos de semitom conta como afinado

  // O microfone ouviria a própria base ou o clique: para o que estiver tocando antes de ouvir.
  async function alternar() {
    if (afinador.ouvindo) {
      pararAfinador();
      return;
    }
    if (improviso.tocando) pararImproviso();
    if (metronomo.tocando) pararMetronomo();
    await iniciarAfinador();
  }
  onDestroy(pararAfinador);

  const leitura = $derived(afinador.leitura);
  const cents = $derived(leitura?.cents ?? 0);
  const estado = $derived(!leitura ? "" : Math.abs(cents) <= AFINADO ? "ok" : Math.abs(cents) <= 15 ? "perto" : "longe");
  const posicao = $derived(50 + Math.max(-50, Math.min(50, cents)));
  const corda = $derived(leitura && afinador.modo === "violao" ? CORDAS.find((c) => c.midi === leitura.alvo) : undefined);
  const dica = $derived(!afinador.ouvindo ? "" : !leitura ? "Toque uma corda" : estado === "ok" ? "Afinado" : cents < 0 ? "Aperte (nota grave demais)" : "Afrouxe (nota aguda demais)");
  const num = (v: number, casas: number) => v.toFixed(casas).replace(".", ",");
</script>

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={() => voltar("/musica")} aria-label="Voltar">‹</button>
      <h1>Afinador</h1>
    </div>
  </div>

  <div class="painel">
    <div class="chips">
      <button class="chip" class:ativo={afinador.modo === "violao"} onclick={() => definirModoAfinador("violao")}>Violão / Guitarra</button>
      <button class="chip" class:ativo={afinador.modo === "cromatico"} onclick={() => definirModoAfinador("cromatico")}>Cromático</button>
    </div>
    <div class="referencia">
      <span class="rotulo">Lá central</span>
      <div class="ajuste">
        <button class="passo" onclick={() => definirReferenciaAfinador(afinador.referencia - 1)} aria-label="Diminuir a referência">−</button>
        <span class="valor-ref">{afinador.referencia} Hz</span>
        <button class="passo" onclick={() => definirReferenciaAfinador(afinador.referencia + 1)} aria-label="Aumentar a referência">+</button>
      </div>
    </div>
  </div>

  <div class="visor" class:ok={estado === "ok"} class:perto={estado === "perto"} class:longe={estado === "longe"}>
    <div class="nota">
      {#if leitura}
        {nomeNota(leitura.alvo)}<span class="oitava">{oitavaNota(leitura.alvo)}</span>
      {:else}
        <span class="vazio">—</span>
      {/if}
    </div>
    <div class="subnota">
      {#if corda}Corda {corda.num}{:else}&nbsp;{/if}
    </div>
    <div class="escala" aria-hidden="true">
      <div class="trilho"></div>
      <div class="marca-centro"></div>
      {#if leitura}<div class="ponteiro" style={`left:${posicao}%`}></div>{/if}
    </div>
    <div class="numeros">
      <span>{leitura ? (cents > 0 ? "+" : "") + num(cents, 1) + " cents" : "\u00a0"}</span>
      <span class="hz">{leitura ? num(leitura.hz, 2) + " Hz" : "\u00a0"}</span>
    </div>
    <div class="dica">{dica || "\u00a0"}</div>
  </div>

  {#if afinador.modo === "violao"}
    <div class="cordas">
      {#each CORDAS as c (c.num)}
        <div class="corda" class:alvo={corda?.num === c.num} class:ok={corda?.num === c.num && estado === "ok"}>
          <b>{nomeNota(c.midi)}</b>
          <small>{c.num}ª</small>
        </div>
      {/each}
    </div>
  {/if}

  {#if afinador.erro}<p class="erro">{afinador.erro}</p>{/if}

  <button class="ouvir" class:ligado={afinador.ouvindo} onclick={alternar}>{afinador.ouvindo ? "Parar" : "Ouvir"}</button>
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
  .painel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
    margin-bottom: var(--space-4);
  }
  .chips {
    display: flex;
    gap: var(--space-2);
  }
  .chip {
    flex: 1;
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .chip.ativo {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .referencia {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .rotulo {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .ajuste {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .valor-ref {
    min-width: 64px;
    text-align: center;
    font-weight: 700;
  }
  .passo {
    width: 40px;
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: 20px;
    cursor: pointer;
  }
  .visor {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-5) var(--space-4);
    border: 2px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
    margin-bottom: var(--space-4);
  }
  .visor.ok {
    border-color: var(--color-success);
  }
  .nota {
    font-size: 88px;
    font-weight: 800;
    line-height: 1;
    height: 88px;
  }
  .oitava {
    font-size: 28px;
    font-weight: 700;
    color: var(--surface-muted);
    margin-left: 2px;
  }
  .vazio {
    color: var(--surface-muted);
  }
  .subnota {
    height: 20px;
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
    font-weight: 700;
  }
  .escala {
    position: relative;
    width: 100%;
    height: 34px;
    margin: var(--space-3) 0 var(--space-2);
  }
  .trilho {
    position: absolute;
    left: 0;
    right: 0;
    top: 15px;
    height: 4px;
    border-radius: 2px;
    background: var(--surface-border);
  }
  .marca-centro {
    position: absolute;
    left: 50%;
    top: 4px;
    width: 2px;
    height: 26px;
    margin-left: -1px;
    background: var(--surface-muted);
  }
  .ponteiro {
    position: absolute;
    top: 0;
    width: 6px;
    height: 34px;
    margin-left: -3px;
    border-radius: 3px;
    background: var(--surface-fg);
  }
  .visor.ok .ponteiro {
    background: var(--color-success);
  }
  .visor.perto .ponteiro {
    background: #f5a524;
  }
  .visor.longe .ponteiro {
    background: var(--color-danger);
  }
  .numeros {
    display: flex;
    justify-content: space-between;
    width: 100%;
    font-size: var(--font-size-md);
    font-weight: 700;
  }
  .hz {
    color: var(--surface-muted);
  }
  .dica {
    height: 22px;
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .visor.ok .dica {
    color: var(--color-success);
    font-weight: 800;
  }
  .cordas {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .corda {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--space-2) 0;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-muted);
  }
  .corda b {
    font-size: var(--font-size-md);
  }
  .corda small {
    font-size: 11px;
  }
  .corda.alvo {
    border-color: var(--color-primary);
    color: var(--surface-fg);
  }
  .corda.ok {
    border-color: var(--color-success);
    background: color-mix(in srgb, var(--color-success) 22%, transparent);
  }
  .erro {
    color: var(--color-danger);
    font-size: var(--font-size-sm);
    margin: 0 0 var(--space-3);
  }
  .ouvir {
    width: 100%;
    height: 52px;
    border: none;
    border-radius: var(--radius-lg);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-size: var(--font-size-md);
    font-weight: 800;
    cursor: pointer;
  }
  .ouvir.ligado {
    background: var(--surface-card);
    color: var(--surface-fg);
    border: 1px solid var(--surface-border);
  }
</style>
