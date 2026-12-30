<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { navigate } from "../../lib/router.svelte";
  import {
    gravador,
    carregarGravacoes,
    iniciarGravacao,
    pararGravacao,
    tocarGravacao,
    pararReproducao,
    renomearGravacaoLista,
    excluirGravacaoLista,
  } from "../../lib/musica/gravador.svelte";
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
    definirDuracao,
    definirAcaoBpm,
  } from "../../lib/musica/metronomo.svelte";

  onMount(() => void carregarGravacoes());
  // Sair da tela encerra a gravação (guardando o que já foi gravado) e a reprodução.
  onDestroy(() => {
    pararGravacao();
    pararReproducao();
  });
  let excluindo = $state<string | null>(null);
  const mmss = (seg: number) => Math.floor(seg / 60) + ":" + String(Math.floor(seg % 60)).padStart(2, "0");

  function aoDigitarBpm(e: Event) {
    const campo = e.currentTarget as HTMLInputElement;
    definirBpm(Number(campo.value));
    campo.value = String(metronomo.bpm);
  }

  import WheelPicker from "../../components/WheelPicker.svelte";

  function formatarDuracao(seg: number): string {
    if (seg < 60) return `${seg}s`;
    const m = Math.floor(seg / 60);
    const s = seg % 60;
    return s === 0 ? `${m} min` : `${m} min ${s}s`;
  }
  /** Contagem regressiva "1:23" do ciclo atual. */
  function relogio(seg: number): string {
    return `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}`;
  }
  const OPCOES_DURACAO: { valor: number | null; label: string }[] = [
    { valor: null, label: "Sem limite" },
    ...[30, 60, 120, 300, 600, 900, 1800, 3600].map((s) => ({ valor: s, label: formatarDuracao(s) })),
  ];
  const OPCOES_ACAO: { valor: number; label: string }[] = [
    { valor: 0, label: "Parar" },
    ...[2, 5, 10, 20].map((n) => ({ valor: n, label: `+${n} BPM` })),
    ...[2, 5, 10, 20].map((n) => ({ valor: -n, label: `−${n} BPM` })),
  ];
  const rotuloAcao = $derived(OPCOES_ACAO.find((o) => o.valor === metronomo.acaoBpm)?.label ?? "Parar");
  let escolhendo = $state<"duracao" | "acao" | null>(null);

  const NOME_FIGURA: Record<number, string> = { 2: "mínima", 4: "semínima", 8: "colcheia", 16: "semicolcheia" };
</script>

{#snippet figura(d: number)}
  <!-- Figura da nota que vale 1 tempo: mínima (vazada), semínima (cheia), colcheia (1 colchete), semicolcheia (2). -->
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <ellipse
      cx="9"
      cy="19"
      rx="4.4"
      ry="3.2"
      transform="rotate(-20 9 19)"
      fill={d === 2 ? "none" : "currentColor"}
      stroke="currentColor"
      stroke-width="2"
    />
    <line x1="13" y1="18" x2="13" y2="3" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    {#if d >= 8}
      <path d="M13 3c.5 4 5.5 5 5 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    {/if}
    {#if d >= 16}
      <path d="M13 8c.5 4 5.5 5 5 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    {/if}
  </svg>
{/snippet}

<div class="container has-bottom-nav">
  <div class="header">
    <button class="voltar" onclick={() => navigate("/musica")} aria-label="Voltar">‹</button>
    <h1>Metrônomo</h1>
  </div>

  <!-- Batidas do compasso: a atual acende (a primeira, em destaque). Altura fixa: não pula ao mudar o compasso. -->
  <div class="batidas" aria-hidden="true">
    {#each Array(metronomo.numerador) as _, i (i)}
      <span class="batida" class:primeira={i === 0} class:acesa={metronomo.batidaAtual === i}></span>
    {/each}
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
    style={`--p:${((metronomo.bpm - BPM_MIN) / (BPM_MAX - BPM_MIN)) * 100}%`}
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

  <button class="gravar" class:gravando={gravador.gravando || gravador.contagem !== null} onclick={() => (gravador.gravando || gravador.contagem !== null ? pararGravacao() : void iniciarGravacao())}>
    <span class="bolinha" aria-hidden="true"></span>
    {gravador.contagem !== null ? "Cancelar · começa em " + gravador.contagem : gravador.gravando ? "Parar gravação · " + mmss(gravador.tempoS) : "Gravar uma base"}
  </button>
  {#if gravador.erro}<p class="erro-grav">{gravador.erro}</p>{/if}

  <div class="campos">
    <button class="campo" onclick={() => (escolhendo = "duracao")}>
      <span class="campo-rotulo">Duração</span>
      <span class="campo-valor">
        {#if metronomo.restanteS != null}{relogio(metronomo.restanteS)}{:else if metronomo.duracaoS != null}{formatarDuracao(metronomo.duracaoS)}{:else}Sem limite{/if}
      </span>
    </button>
    <button class="campo" class:apagado={metronomo.duracaoS == null} disabled={metronomo.duracaoS == null} onclick={() => (escolhendo = "acao")}>
      <span class="campo-rotulo">Ao encerrar</span>
      <span class="campo-valor">{rotuloAcao}</span>
    </button>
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
      <div class="chips figuras">
        {#each DENOMINADORES as d (d)}
          <button class="chip" class:ativo={metronomo.denominador === d} onclick={() => definirDenominador(d)} aria-label={NOME_FIGURA[d]} title={NOME_FIGURA[d]}>
            {@render figura(d)}
          </button>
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

  {#if gravador.gravacoes.length}
    <div class="secao">
      <p class="secao-titulo">Gravações</p>
      {#each gravador.gravacoes as g (g.id)}
        <div class="gravacao">
          <button class="gravacao-tocar" class:ativo={gravador.tocandoId === g.id} onclick={() => (gravador.tocandoId === g.id ? pararReproducao() : void tocarGravacao(g.id))} aria-label={gravador.tocandoId === g.id ? "Parar" : "Tocar em laço"}>
            {gravador.tocandoId === g.id ? "■" : "▶"}
          </button>
          <div class="gravacao-info">
            <input class="gravacao-nome" type="text" maxlength="40" value={g.nome} onchange={(e) => void renomearGravacaoLista(g.id, e.currentTarget.value)} aria-label="Nome da gravação" />
            <span class="gravacao-meta">{mmss(g.duracaoS)} · {g.bpm} BPM</span>
          </div>
          <button
            class="gravacao-excluir"
            class:ativo={excluindo === g.id}
            onclick={() => {
              if (excluindo === g.id) {
                excluindo = null;
                void excluirGravacaoLista(g.id);
              } else {
                excluindo = g.id;
                setTimeout(() => (excluindo = null), 4000);
              }
            }}>{excluindo === g.id ? "Excluir?" : "Excluir"}</button
          >
        </div>
      {/each}
    </div>
  {/if}

  <div class="secao">
    <p class="secao-titulo">Volume</p>
    <input
      class="deslizante"
      type="range"
      min="0"
      max="1"
      step="0.05"
      value={metronomo.volume}
      style={`--p:${metronomo.volume * 100}%`}
      oninput={(e) => definirVolume(Number(e.currentTarget.value))}
      aria-label="Volume"
    />
  </div>
</div>

{#if escolhendo === "duracao"}
  <WheelPicker
    titulo="Duração"
    subtitulo="Quanto tempo o metrônomo toca"
    opcoes={OPCOES_DURACAO}
    valorAtual={metronomo.duracaoS}
    onSelecionar={(v) => definirDuracao(v)}
    onFechar={() => (escolhendo = null)}
  />
{:else if escolhendo === "acao"}
  <WheelPicker
    titulo="Ao encerrar"
    subtitulo="Parar, ou somar/tirar BPM e seguir por mais uma duração"
    opcoes={OPCOES_ACAO}
    valorAtual={metronomo.acaoBpm}
    onSelecionar={(v) => definirAcaoBpm(v)}
    onFechar={() => (escolhendo = null)}
  />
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
    display: flex;
    justify-content: center;
    align-items: center;
    gap: var(--space-2);
    height: 28px;
    margin-bottom: var(--space-3);
  }
  .batida {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--surface-border);
    transition: background 60ms linear, transform 60ms linear;
  }
  .batida.primeira {
    width: 18px;
    height: 18px;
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
  /* Deslizante próprio (sem o contorno claro do padrão do navegador): trilha cinza, parte já percorrida na cor do app. */
  .deslizante {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 28px;
    margin: 0 0 var(--space-3);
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
    background: linear-gradient(to right, var(--color-primary) var(--p), var(--surface-card) var(--p));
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
    background: var(--surface-card);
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
    margin-bottom: var(--space-3);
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
  .gravar {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    width: 100%;
    height: 44px;
    margin-bottom: var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    cursor: pointer;
  }
  .gravar .bolinha {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--color-danger);
  }
  .gravar.gravando {
    border-color: var(--color-danger);
    color: var(--color-danger);
  }
  .gravar.gravando .bolinha {
    animation: pulsar 1s ease-in-out infinite;
  }
  @keyframes pulsar {
    50% {
      opacity: 0.25;
    }
  }
  .erro-grav {
    margin: 0 0 var(--space-3);
    color: var(--color-danger);
    font-size: var(--font-size-sm);
  }
  .gravacao {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--surface-border);
  }
  .gravacao-tocar {
    flex: none;
    width: 44px;
    height: 44px;
    border: 1px solid var(--surface-border);
    border-radius: 50%;
    background: var(--surface-card);
    color: var(--surface-fg);
    font-size: 16px;
    cursor: pointer;
  }
  .gravacao-tocar.ativo {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .gravacao-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .gravacao-nome {
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
  }
  .gravacao-meta {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .gravacao-excluir {
    flex: none;
    padding: 0 var(--space-2);
    height: 36px;
    border: none;
    background: transparent;
    color: var(--color-danger);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .campos {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }
  .campo {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    height: 60px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .campo.apagado {
    opacity: 0.45;
    cursor: default;
  }
  .campo-rotulo {
    font-size: 11px;
    color: var(--surface-muted);
  }
  .campo-valor {
    font-size: var(--font-size-md);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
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
  /* Figuras das notas encostadas na direita (o compasso fica à esquerda). */
  .chips.figuras {
    margin-left: auto;
  }
  .chip svg {
    display: block;
    width: 22px;
    height: 22px;
    margin: 0 auto;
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
