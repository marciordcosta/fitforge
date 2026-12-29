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
    definirSomImproviso,
    aplicarLevadaATodos,
    definirVolumeImproviso,
    definirBatidasPorTempoImproviso,
    definirSustainImproviso,
    definirGeralImproviso,
    redefinirGeralImproviso,
    proximaVariacaoImproviso,
    proximaVariacaoInstrumentoImproviso,
    adicionarCompassoImproviso,
    removerCompassoImproviso,
    duplicarCompassoImproviso,
    definirAcordeImproviso,
    alternarAnteciparImproviso,
  } from "../../lib/musica/improviso.svelte";
  import { NOMES_TOM, cifra, lerCifra, nomeTom } from "../../lib/musica/harmonia";
  import { ESTILOS, METRICAS, VARIACOES_BATERIA } from "../../lib/musica/estilos";
  import { SONS } from "../../lib/musica/sons";
  import { VARIACOES_BAIXO, VARIACOES_COMP } from "../../lib/musica/arranjo";

  const INSTRUMENTOS = [
    { chave: "comp", nome: "Acordes" },
    { chave: "baixo", nome: "Baixo" },
    { chave: "bateria", nome: "Bateria" },
  ] as const;
  const nomeVariacao = $derived(VARIACOES_BATERIA[improviso.levadas.bateria][improviso.variacoes[improviso.levadas.bateria]]);
  const nomeVariacaoComp = $derived(VARIACOES_COMP[improviso.levadas.comp][improviso.variacoesComp[improviso.levadas.comp]]);
  const nomeVariacaoBaixo = $derived(VARIACOES_BAIXO[improviso.levadas.baixo][improviso.variacoesBaixo[improviso.levadas.baixo]]);

  // Texto em edição de cada caixa ("compasso-caixa"). Só some quando o acorde é aceito ou a caixa fica vazia.
  let rascunhos = $state<Record<string, string>>({});

  function texto(i: number, j: number): string {
    const k = `${i}-${j}`;
    if (k in rascunhos) return rascunhos[k];
    const a = improviso.compassos[i].acordes[j];
    return a ? cifra(a, improviso.tom) : "";
  }
  function invalido(i: number, j: number): boolean {
    const k = `${i}-${j}`;
    return k in rascunhos && rascunhos[k].trim() !== "" && lerCifra(rascunhos[k], improviso.tom) === null;
  }
  function confirmar(i: number, j: number) {
    const k = `${i}-${j}`;
    if (!(k in rascunhos)) return;
    const t = rascunhos[k].trim();
    if (t === "") {
      definirAcordeImproviso(i, j, null);
    } else {
      const a = lerCifra(t, improviso.tom);
      if (!a) return; // continua vermelho até corrigir
      definirAcordeImproviso(i, j, a);
    }
    delete rascunhos[k];
  }
  function aoRemoverCompasso(i: number) {
    removerCompassoImproviso(i);
    rascunhos = {};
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

  <div class="painel">
    <span class="rotulo">Levada</span>
    <div class="chips">
      {#each ESTILOS as e (e.id)}
        <button
          class="chip"
          class:ativo={INSTRUMENTOS.every((i) => improviso.levadas[i.chave] === e.id)}
          onclick={() => aplicarLevadaATodos(e.id)}>{e.nome}</button
        >
      {/each}
    </div>
  </div>

  {#each INSTRUMENTOS as inst (inst.chave)}
    <div class="painel instrumento">
      <span class="instr-nome">{inst.nome}</span>
      <label class="seletor">
        <span>Som</span>
        <select value={improviso.sons[inst.chave]} onchange={(e) => definirSomImproviso(inst.chave, e.currentTarget.value)}>
          {#each SONS[inst.chave] as som (som.id)}
            <option value={som.id}>{som.nome}</option>
          {/each}
        </select>
      </label>
      {#if inst.chave === "comp"}
        <div class="canal">
          <span class="canal-nome">Sustain</span>
          <input
            class="deslizante"
            type="range"
            min="0"
            max="100"
            step="1"
            value={improviso.sustainComp}
            style={`--p:${improviso.sustainComp}%`}
            oninput={(e) => definirSustainImproviso(Number(e.currentTarget.value))}
            aria-label="Sustain dos acordes"
          />
          <span class="canal-valor">{improviso.sustainComp}</span>
        </div>
      {/if}
      {#if inst.chave === "bateria"}
        <button class="variar" onclick={proximaVariacaoImproviso}>
          <span>Variação: <b>{nomeVariacao}</b></span>
          <span class="trocar">Variar ⟳</span>
        </button>
      {:else}
        <button class="variar" onclick={() => proximaVariacaoInstrumentoImproviso(inst.chave)}>
          <span>Variação: <b>{inst.chave === "comp" ? nomeVariacaoComp : nomeVariacaoBaixo}</b></span>
          <span class="trocar">Variar ⟳</span>
        </button>
      {/if}
      <div class="canal">
        <span class="canal-nome">Volume</span>
        <input
          class="deslizante"
          type="range"
          min="0"
          max="100"
          step="1"
          value={improviso.volumes[inst.chave]}
          style={`--p:${improviso.volumes[inst.chave]}%`}
          oninput={(e) => definirVolumeImproviso(inst.chave, Number(e.currentTarget.value))}
          aria-label={`Volume: ${inst.nome}`}
        />
        <span class="canal-valor">{improviso.volumes[inst.chave]}</span>
      </div>
    </div>
  {/each}

  <div class="painel">
    <div class="canal">
      <span class="canal-nome">Metrônomo</span>
      <input
        class="deslizante"
        type="range"
        min="0"
        max="100"
        step="1"
        value={improviso.volumes.metronomo}
        style={`--p:${improviso.volumes.metronomo}%`}
        oninput={(e) => definirVolumeImproviso("metronomo", Number(e.currentTarget.value))}
        aria-label="Volume: metrônomo"
      />
      <span class="canal-valor">{improviso.volumes.metronomo}</span>
    </div>
    <div class="bloco">
      <span class="rotulo">Batidas por tempo</span>
      <div class="chips">
        {#each [1, 2, 4] as n (n)}
          <button class="chip" class:ativo={improviso.batidasPorTempo === n} onclick={() => definirBatidasPorTempoImproviso(n as 1 | 2 | 4)}>{n}</button>
        {/each}
      </div>
    </div>
  </div>

  <div class="painel">
    <div class="topo-geral">
      <span class="instr-nome">Mix geral</span>
      <button class="link" onclick={redefinirGeralImproviso}>Redefinir</button>
    </div>
    <div class="canal">
      <span class="canal-nome">Solto</span>
      <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.geral.humano} style={`--p:${improviso.geral.humano}%`} oninput={(e) => definirGeralImproviso("humano", Number(e.currentTarget.value))} aria-label="Humanização: quão solta toca a banda" />
      <span class="canal-valor">{improviso.geral.humano}</span>
    </div>
    <div class="canal">
      <span class="canal-nome">Reverb</span>
      <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.geral.reverb} style={`--p:${improviso.geral.reverb}%`} oninput={(e) => definirGeralImproviso("reverb", Number(e.currentTarget.value))} aria-label="Reverb geral" />
      <span class="canal-valor">{improviso.geral.reverb}</span>
    </div>
    <div class="canal">
      <span class="canal-nome">Volume</span>
      <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.geral.volume} style={`--p:${improviso.geral.volume}%`} oninput={(e) => definirGeralImproviso("volume", Number(e.currentTarget.value))} aria-label="Volume geral" />
      <span class="canal-valor">{improviso.geral.volume}</span>
    </div>
    <div class="canal">
      <span class="canal-nome">Graves</span>
      <input class="deslizante" type="range" min="-12" max="12" step="1" value={improviso.geral.graves} style={`--p:${((improviso.geral.graves + 12) / 24) * 100}%`} oninput={(e) => definirGeralImproviso("graves", Number(e.currentTarget.value))} aria-label="Graves geral" />
      <span class="canal-valor">{improviso.geral.graves > 0 ? "+" : ""}{improviso.geral.graves}</span>
    </div>
    <div class="canal">
      <span class="canal-nome">Médios</span>
      <input class="deslizante" type="range" min="-12" max="12" step="1" value={improviso.geral.medios} style={`--p:${((improviso.geral.medios + 12) / 24) * 100}%`} oninput={(e) => definirGeralImproviso("medios", Number(e.currentTarget.value))} aria-label="Médios geral" />
      <span class="canal-valor">{improviso.geral.medios > 0 ? "+" : ""}{improviso.geral.medios}</span>
    </div>
    <div class="canal">
      <span class="canal-nome">Agudos</span>
      <input class="deslizante" type="range" min="-12" max="12" step="1" value={improviso.geral.agudos} style={`--p:${((improviso.geral.agudos + 12) / 24) * 100}%`} oninput={(e) => definirGeralImproviso("agudos", Number(e.currentTarget.value))} aria-label="Agudos geral" />
      <span class="canal-valor">{improviso.geral.agudos > 0 ? "+" : ""}{improviso.geral.agudos}</span>
    </div>
  </div>

  <h2>Base <span class="muted">({improviso.compassos.length} {improviso.compassos.length === 1 ? "compasso" : "compassos"})</span></h2>
  <p class="dica">
    Digite o acorde em cada tempo (ex.: Dm7, F#maj7, Bb, Em7b5). Caixa vazia mantém o acorde anterior. O
    <b>♪</b> faz o acorde entrar meio tempo antes (mudança quebrada).
  </p>
  {#each improviso.compassos as c, i (i)}
    <div class="compasso" class:soando={improviso.tocando && improviso.compassoAtual === i}>
      <div class="topo-compasso">
        <span class="num">Compasso {i + 1}</span>
        <span class="acoes-compasso">
          <button class="link" onclick={() => duplicarCompassoImproviso(i)}>Duplicar</button>
          <button class="link perigo" disabled={improviso.compassos.length <= 1} onclick={() => aoRemoverCompasso(i)}>Remover</button>
        </span>
      </div>
      <div class="caixas">
        {#each c.acordes as a, j (j)}
          <div class="caixa">
            <input
              class="campo"
              class:invalido={invalido(i, j)}
              class:agora={improviso.tocando && improviso.compassoAtual === i && improviso.acordeAtual === j}
              type="text"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
              enterkeyhint="done"
              placeholder={String(j + 1)}
              aria-label={`Acorde do tempo ${j + 1}, compasso ${i + 1}`}
              value={texto(i, j)}
              oninput={(e) => (rascunhos[`${i}-${j}`] = e.currentTarget.value)}
              onchange={() => confirmar(i, j)}
              onblur={() => confirmar(i, j)}
              onkeydown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <button
              class="ant"
              class:ligado={a?.ant}
              disabled={!a}
              aria-label="Antecipar meio tempo"
              aria-pressed={!!a?.ant}
              onclick={() => alternarAnteciparImproviso(i, j)}>♪</button
            >
          </div>
        {/each}
      </div>
    </div>
  {/each}
  <button class="novo" onclick={adicionarCompassoImproviso}>+ Compasso</button>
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
  .instrumento {
    gap: var(--space-3);
  }
  .topo-geral {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .instr-nome {
    font-weight: 800;
  }
  .seletor {
    display: grid;
    grid-template-columns: 64px 1fr;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .seletor select {
    min-width: 0;
    height: 44px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
  }
  .canal {
    display: grid;
    grid-template-columns: 84px 1fr 34px;
    align-items: center;
    gap: var(--space-3);
  }
  .canal-nome {
    font-size: var(--font-size-sm);
    font-weight: 700;
  }
  .canal-valor {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
    text-align: right;
  }
  /* Mesmo deslizante do metrônomo: trilha cinza sem contorno, parte percorrida na cor do app. */
  .deslizante {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 28px;
    margin: 0;
    background: transparent;
    touch-action: pan-y;
  }
  .deslizante:focus {
    outline: none;
  }
  .deslizante::-webkit-slider-runnable-track {
    height: 6px;
    border: none;
    border-radius: 3px;
    background: linear-gradient(to right, var(--color-primary) var(--p), var(--surface-bg) var(--p));
  }
  .deslizante::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 22px;
    height: 22px;
    margin-top: -8px;
    border: none;
    border-radius: 50%;
    background: var(--color-primary);
  }
  .deslizante::-moz-range-track {
    height: 6px;
    border: none;
    border-radius: 3px;
    background: var(--surface-bg);
  }
  .deslizante::-moz-range-progress {
    height: 6px;
    border-radius: 3px;
    background: var(--color-primary);
  }
  .deslizante::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 50%;
    background: var(--color-primary);
  }
  .variar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .trocar {
    color: var(--color-primary);
    font-weight: 800;
  }
  .dica {
    margin: 0 0 var(--space-3);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .compasso {
    margin-bottom: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .compasso.soando {
    background: var(--color-success-bg);
  }
  .topo-compasso {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-2);
  }
  .num {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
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
    color: var(--color-negative);
  }
  .link:disabled {
    opacity: 0.4;
  }
  .caixas {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
  }
  .caixa {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .campo {
    width: 100%;
    min-width: 0;
    height: 48px;
    padding: 0 4px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    text-align: center;
  }
  .campo::placeholder {
    color: var(--surface-muted);
    font-weight: 400;
  }
  .campo:focus {
    outline: none;
    border-color: var(--color-primary);
  }
  .campo.invalido,
  .campo.invalido:focus {
    border-color: var(--color-negative);
  }
  .campo.agora {
    border-color: var(--color-success);
    color: var(--color-success);
  }
  .ant {
    height: 26px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--surface-muted);
    font-size: 14px;
    cursor: pointer;
  }
  .ant.ligado {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .ant:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .novo {
    width: 100%;
    height: 48px;
    margin-top: var(--space-2);
    border: 1px dashed var(--surface-border);
    border-radius: var(--radius-lg);
    background: none;
    color: var(--color-primary);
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
