<script lang="ts">
  import { voltar } from "../../lib/router.svelte";
  import {
    improviso,
    BPM_MIN_IMPROVISO,
    BPM_MAX_IMPROVISO,
    alternarImproviso,
    ajustarTomImproviso,
    definirTomImproviso,
    definirBpmImproviso,
    definirMetricaImproviso,
    definirEstiloImproviso,
    adicionarCompassoImproviso,
    removerCompassoImproviso,
    duplicarCompassoImproviso,
    adicionarAcordeImproviso,
    removerAcordeImproviso,
  } from "../../lib/musica/improviso.svelte";
  import { GRAUS, NOMES_TOM, QUALIDADES, cifra, grauRomano, nomeTom, type Qualidade } from "../../lib/musica/harmonia";
  import { ESTILOS, METRICAS } from "../../lib/musica/estilos";

  let sel = $state(0);
  let grau = $state(0);
  let qual = $state<Qualidade>("maj");
  let cheio = $state(false);

  const maxAcordes = $derived(METRICAS.find((m) => m.id === improviso.metrica)!.maxAcordes);
  const selecionado = $derived(improviso.compassos[Math.min(sel, improviso.compassos.length - 1)]);
  const indiceSel = $derived(Math.min(sel, improviso.compassos.length - 1));

  function adicionar() {
    cheio = !adicionarAcordeImproviso(indiceSel, { g: grau, q: qual });
  }
  function novoCompasso() {
    adicionarCompassoImproviso();
    sel = improviso.compassos.length - 1;
    cheio = false;
  }
  function remover() {
    removerCompassoImproviso(indiceSel);
    sel = Math.max(0, indiceSel - 1);
  }
  function duplicar() {
    duplicarCompassoImproviso(indiceSel);
    sel = indiceSel + 1;
  }
  function aoDigitarBpm(e: Event) {
    const alvo = e.currentTarget as HTMLInputElement;
    definirBpmImproviso(Number(alvo.value) || improviso.bpm);
    alvo.value = String(improviso.bpm);
  }
</script>

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={() => voltar("/musica")} aria-label="Voltar">‹</button>
      <h1>Improviso</h1>
    </div>
  </div>

  <div class="painel">
    <div class="tom-linha">
      <button class="passo" onclick={() => ajustarTomImproviso(-1)} aria-label="Descer um semitom">−</button>
      <div class="tom-valor">
        <span class="rotulo">Tom</span>
        <span class="tom">{nomeTom(improviso.tom)}</span>
      </div>
      <button class="passo" onclick={() => ajustarTomImproviso(1)} aria-label="Subir um semitom">+</button>
    </div>
    <div class="grade-tons">
      {#each NOMES_TOM as _, t (t)}
        <button class="chip" class:ativo={improviso.tom === t} onclick={() => definirTomImproviso(t)}>{nomeTom(t)}</button>
      {/each}
    </div>
  </div>

  <button class="tocar" class:tocando={improviso.tocando} disabled={improviso.carregando} onclick={alternarImproviso}>
    {improviso.carregando ? "Carregando instrumentos…" : improviso.tocando ? "Parar" : "Tocar base"}
  </button>
  {#if improviso.erro}<p class="erro">{improviso.erro}</p>{/if}

  <div class="painel">
    <div class="bloco">
      <span class="rotulo">Estilo</span>
      <div class="chips">
        {#each ESTILOS as e (e.id)}
          <button class="chip" class:ativo={improviso.estilo === e.id} onclick={() => definirEstiloImproviso(e.id)}>{e.nome}</button>
        {/each}
      </div>
    </div>
    <div class="bloco">
      <span class="rotulo">Compasso</span>
      <div class="chips">
        {#each METRICAS as m (m.id)}
          <button class="chip" class:ativo={improviso.metrica === m.id} onclick={() => definirMetricaImproviso(m.id)}>{m.id}</button>
        {/each}
      </div>
    </div>
    <div class="bloco">
      <span class="rotulo">Andamento</span>
      <div class="bpm-linha">
        <button class="chip" onclick={() => definirBpmImproviso(improviso.bpm - 5)}>−5</button>
        <button class="chip" onclick={() => definirBpmImproviso(improviso.bpm - 1)}>−1</button>
        <input
          class="bpm"
          type="number"
          inputmode="numeric"
          min={BPM_MIN_IMPROVISO}
          max={BPM_MAX_IMPROVISO}
          value={improviso.bpm}
          onchange={aoDigitarBpm}
          aria-label="BPM"
        />
        <button class="chip" onclick={() => definirBpmImproviso(improviso.bpm + 1)}>+1</button>
        <button class="chip" onclick={() => definirBpmImproviso(improviso.bpm + 5)}>+5</button>
      </div>
    </div>
  </div>

  <h2>Base <span class="muted">({improviso.compassos.length} {improviso.compassos.length === 1 ? "compasso" : "compassos"})</span></h2>
  <div class="base">
    {#each improviso.compassos as c, i (i)}
      <button
        class="compasso"
        class:selecionado={indiceSel === i}
        class:soando={improviso.tocando && improviso.compassoAtual === i}
        onclick={() => {
          sel = i;
          cheio = false;
        }}
      >
        <span class="num">{i + 1}</span>
        <span class="cifras">
          {#each c.acordes.slice(0, maxAcordes) as a, j (j)}
            <span class="acorde" class:agora={improviso.tocando && improviso.compassoAtual === i && improviso.acordeAtual === j}>
              <b>{cifra(a, improviso.tom)}</b>
              <small>{grauRomano(a)}</small>
            </span>
          {/each}
        </span>
      </button>
    {/each}
    <button class="compasso novo" onclick={novoCompasso} aria-label="Adicionar compasso">+</button>
  </div>

  {#if selecionado}
    <div class="painel">
      <div class="topo-edicao">
        <span class="rotulo">Compasso {indiceSel + 1}</span>
        <span class="acoes-compasso">
          <button class="link" onclick={duplicar}>Duplicar</button>
          <button class="link perigo" disabled={improviso.compassos.length <= 1} onclick={remover}>Remover</button>
        </span>
      </div>
      <div class="chips">
        {#each selecionado.acordes as a, j (j)}
          <span class="chip-acorde">
            {cifra(a, improviso.tom)} <small>{grauRomano(a)}</small>
            <button
              aria-label="Remover acorde"
              disabled={selecionado.acordes.length <= 1}
              onclick={() => removerAcordeImproviso(indiceSel, j)}>✕</button
            >
          </span>
        {/each}
      </div>

      <span class="rotulo">Grau</span>
      <div class="grade-tons">
        {#each GRAUS as g, n (n)}
          <button class="chip" class:ativo={grau === n} onclick={() => (grau = n)}>{g}</button>
        {/each}
      </div>
      <span class="rotulo">Tipo</span>
      <div class="chips">
        {#each QUALIDADES as q (q.q)}
          <button class="chip" class:ativo={qual === q.q} onclick={() => (qual = q.q)}>{q.rotulo}</button>
        {/each}
      </div>
      <button class="adicionar" onclick={adicionar}>+ Adicionar {cifra({ g: grau, q: qual }, improviso.tom)} ({GRAUS[grau]})</button>
      {#if cheio}<p class="erro">Este compasso já tem {maxAcordes} acordes em {improviso.metrica}.</p>{/if}
    </div>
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
  .painel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .rotulo {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .muted {
    color: var(--surface-muted);
    font-weight: 400;
  }
  .tom-linha {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .tom-valor {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .tom {
    font-size: 40px;
    font-weight: 800;
    line-height: 1.1;
  }
  .passo {
    width: 56px;
    height: 56px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: 26px;
    cursor: pointer;
  }
  .grade-tons {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: var(--space-2);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .chip {
    min-width: 0;
    height: 40px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .grade-tons .chip {
    padding: 0;
  }
  .chip.ativo {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .bloco {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .bpm-linha {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .bpm-linha .chip {
    flex: 1;
  }
  .bpm {
    flex: 1.4;
    min-width: 0;
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-md);
    font-weight: 800;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .bpm::-webkit-outer-spin-button,
  .bpm::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  .tocar {
    width: 100%;
    height: 56px;
    margin-bottom: var(--space-3);
    border: none;
    border-radius: var(--radius-lg);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .tocar.tocando {
    background: var(--color-negative-bg);
    color: var(--surface-fg);
  }
  .tocar:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .base {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .compasso {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 76px;
    padding: var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .compasso.selecionado {
    border-color: var(--color-primary);
  }
  .compasso.soando {
    background: var(--color-success-bg);
  }
  .compasso.novo {
    align-items: center;
    color: var(--color-primary);
    font-size: 28px;
  }
  .num {
    position: absolute;
    top: 4px;
    right: 8px;
    font-size: 11px;
    color: var(--surface-muted);
  }
  .cifras {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
  }
  .acorde {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
  }
  .acorde b {
    font-size: var(--font-size-base);
  }
  .acorde small,
  .chip-acorde small {
    font-size: 11px;
    color: var(--surface-muted);
  }
  .acorde.agora b {
    color: var(--color-success);
  }
  .topo-edicao {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .acoes-compasso {
    display: flex;
    gap: var(--space-3);
  }
  .link {
    border: none;
    background: none;
    color: var(--color-primary);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .link.perigo {
    color: var(--color-negative, #e5484d);
  }
  .link:disabled {
    opacity: 0.4;
  }
  .chip-acorde {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    height: 40px;
    padding: 0 var(--space-2) 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    font-weight: 700;
  }
  .chip-acorde button {
    border: none;
    background: none;
    color: var(--surface-muted);
    font-size: 14px;
    cursor: pointer;
  }
  .adicionar {
    height: 48px;
    border: none;
    border-radius: var(--radius-md);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .erro {
    margin: 0 0 var(--space-3);
    text-align: center;
    color: var(--color-negative, #e5484d);
    font-size: var(--font-size-sm);
  }
</style>
