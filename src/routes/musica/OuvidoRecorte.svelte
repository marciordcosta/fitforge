<script lang="ts">
  import { onMount, onDestroy, untrack } from "svelte";
  import {
    TRECHO_MAX_S,
    FADE_SAIDA_S,
    FADE_ENTRADA_S,
    contexto,
    decodificarArquivo,
    recortarParaWav,
    guardarTrechoOuvido,
    pararOuvido,
  } from "../../lib/musica/ouvido.svelte";

  let { arquivo, restantes, onConcluir }: { arquivo: File; restantes: number; onConcluir: () => void } = $props();

  let buf = $state<AudioBuffer | null>(null);
  let erro = $state<string | null>(null);
  let nome = $state(untrack(() => arquivo.name.replace(/\.[^.]+$/, "")));
  let inicio = $state(0);
  let duracao = $state(TRECHO_MAX_S);
  let salvando = $state(false);
  let ouvindo = $state(false);
  let canvas = $state<HTMLCanvasElement>();
  let fonte: AudioBufferSourceNode | null = null;

  const total = $derived(buf?.duration ?? 0);
  const duracaoMax = $derived(Math.min(TRECHO_MAX_S, total));
  const inicioMax = $derived(Math.max(0, total - duracao));

  onMount(async () => {
    pararOuvido();
    try {
      const b = await decodificarArquivo(arquivo);
      duracao = Math.min(TRECHO_MAX_S, b.duration);
      buf = b;
    } catch {
      erro = "Não deu para ler este arquivo de áudio.";
    }
  });
  onDestroy(parar);

  // Desenha a forma de onda quando o áudio carrega.
  $effect(() => {
    if (!buf || !canvas) return;
    const c = canvas;
    const largura = (c.width = c.clientWidth * devicePixelRatio);
    const altura = (c.height = c.clientHeight * devicePixelRatio);
    const g = c.getContext("2d");
    if (!g) return;
    const dados = buf.getChannelData(0);
    const passo = Math.max(1, Math.floor(dados.length / largura));
    g.fillStyle = getComputedStyle(c).color;
    for (let x = 0; x < largura; x++) {
      let pico = 0;
      for (let i = x * passo; i < Math.min(dados.length, (x + 1) * passo); i += Math.max(1, passo >> 4)) {
        pico = Math.max(pico, Math.abs(dados[i]));
      }
      const h = Math.max(1, pico * altura);
      g.fillRect(x, (altura - h) / 2, 1, h);
    }
  });

  function parar() {
    if (fonte) {
      try {
        fonte.stop();
      } catch {
        /* já parada */
      }
      fonte.disconnect();
      fonte = null;
    }
    ouvindo = false;
  }

  async function ouvir() {
    if (!buf) return;
    if (ouvindo) return parar();
    const c = contexto();
    if (c.state === "suspended") await c.resume();
    const no = c.createBufferSource();
    no.buffer = buf;
    // Prévia com o mesmo fade que será gravado no trecho.
    const g = c.createGain();
    const t0 = c.currentTime;
    const fo = Math.min(FADE_SAIDA_S, duracao / 2);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(1, t0 + Math.min(FADE_ENTRADA_S, duracao / 4));
    g.gain.setValueAtTime(1, t0 + duracao - fo);
    g.gain.linearRampToValueAtTime(0, t0 + duracao);
    no.connect(g).connect(c.destination);
    no.onended = () => {
      if (fonte === no) parar();
    };
    no.start(0, inicio, duracao);
    fonte = no;
    ouvindo = true;
  }

  async function salvar() {
    if (!buf) return;
    salvando = true;
    parar();
    try {
      await guardarTrechoOuvido(recortarParaWav(buf, inicio, duracao), nome);
      onConcluir();
    } catch {
      erro = "Não deu para guardar o trecho.";
      salvando = false;
    }
  }

  function mmss(s: number): string {
    const t = Math.round(s * 10) / 10;
    const m = Math.floor(t / 60);
    return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0")}`;
  }

  function aoMudarDuracao() {
    if (inicio > inicioMax) inicio = inicioMax;
    if (ouvindo) parar();
  }
</script>

<div class="recorte">
  <div class="topo">
    <h2>Escolher trecho</h2>
    {#if restantes > 0}<span class="muted">+{restantes} na fila</span>{/if}
  </div>

  <input class="campo-nome" type="text" bind:value={nome} placeholder="Nome" aria-label="Nome do áudio" />

  {#if erro}
    <p class="erro">{erro}</p>
    <button class="secundario" onclick={onConcluir}>Pular</button>
  {:else if !buf}
    <p class="muted centro">Lendo o áudio…</p>
  {:else}
    <div class="onda-caixa">
      <canvas bind:this={canvas} class="onda"></canvas>
      <div class="janela" style="left:{(inicio / total) * 100}%; width:{(duracao / total) * 100}%"></div>
    </div>
    <div class="tempos">
      <span>{mmss(inicio)} → {mmss(inicio + duracao)}</span>
      <span class="muted">de {mmss(total)}</span>
    </div>

    <label class="linha">
      <span>Início</span>
      <input
        class="deslizante"
        type="range"
        min="0"
        max={inicioMax}
        step="0.1"
        style={`--p:${inicioMax > 0 ? (inicio / inicioMax) * 100 : 0}%`}
        bind:value={inicio}
        oninput={() => ouvindo && parar()}
        disabled={inicioMax === 0}
      />
    </label>
    <label class="linha">
      <span>Duração <b>{Math.round(duracao)}s</b></span>
      <input
        class="deslizante"
        type="range"
        min={Math.min(3, duracaoMax)}
        max={duracaoMax}
        step="1"
        style={`--p:${duracaoMax > 3 ? ((duracao - 3) / (duracaoMax - 3)) * 100 : 100}%`}
        bind:value={duracao}
        oninput={aoMudarDuracao}
      />
    </label>

    <div class="botoes">
      <button class="secundario" onclick={ouvir}>{ouvindo ? "Parar" : "Ouvir trecho"}</button>
      <button class="principal" disabled={salvando} onclick={salvar}>Salvar trecho</button>
    </div>
    <button class="pular" onclick={() => { parar(); onConcluir(); }}>Descartar este arquivo</button>
  {/if}
</div>

<style>
  .recorte {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .topo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: var(--font-size-base);
  }
  .campo-nome {
    height: 44px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
  }
  .onda-caixa {
    position: relative;
    height: 84px;
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    overflow: hidden;
  }
  .onda {
    width: 100%;
    height: 100%;
    display: block;
    color: var(--surface-muted);
  }
  .janela {
    position: absolute;
    top: 0;
    bottom: 0;
    background: color-mix(in srgb, var(--color-primary) 28%, transparent);
    border-left: 2px solid var(--color-primary);
    border-right: 2px solid var(--color-primary);
    pointer-events: none;
    min-width: 4px;
  }
  .tempos {
    display: flex;
    justify-content: space-between;
    font-size: var(--font-size-sm);
    font-weight: 700;
  }
  .linha {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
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
  .principal:disabled {
    opacity: 0.4;
  }
  .pular {
    border: none;
    background: none;
    color: var(--surface-muted);
    font-family: inherit;
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .muted {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .centro {
    text-align: center;
  }
  .erro {
    margin: 0;
    color: var(--color-danger, #e5484d);
    font-size: var(--font-size-sm);
  }
</style>
