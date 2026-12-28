<script lang="ts">
  import { navigate, voltar } from "../../lib/router.svelte";
  import { mostrarToast } from "../../lib/toast.svelte";
  import { getMusicaRotina } from "../../lib/musica/musicaApi";
  import {
    musicaSessao,
    iniciarSessaoMusica,
    iniciarExercicioMusica,
    pausarMusica,
    continuarMusica,
    pararExercicioMusica,
    pularDescanso,
    refazerSerieMusica,
    ajustarDescansoMusica,
    definirDescansoMusica,
    definirCompassoMusica,
    encerrarSessaoMusica,
    adicionarSerieMusica,
    adicionarExercicioMusica,
    descartarSessaoMusica,
  } from "../../lib/musica/musicaSessao.svelte";
  import { metronomo, ajustarBpm, NUMERADOR_MIN, NUMERADOR_MAX, DENOMINADORES } from "../../lib/musica/metronomo.svelte";
  import { formatarDuracao, formatarRelogio, NOME_FIGURA, OPCOES_DESCANSO } from "../../lib/musica/formatar";
  import FiguraNota from "./FiguraNota.svelte";
  import Sheet from "../../components/Sheet.svelte";
  import WheelPicker from "../../components/WheelPicker.svelte";
  import ConfirmDialog from "../../components/ConfirmDialog.svelte";

  let { rotinaId }: { rotinaId: string } = $props();

  let erro = $state<string | null>(null);
  let carregando = $state(true);

  async function carregar() {
    try {
      const r = await getMusicaRotina(rotinaId);
      if (!r) {
        erro = "Rotina não encontrada.";
      } else if (musicaSessao.atual && musicaSessao.atual.rotinaId !== rotinaId) {
        erro = null; // a tela mostra o aviso de outra sessão em andamento
      } else {
        iniciarSessaoMusica(r);
      }
    } catch (e) {
      erro = (e as Error).message;
    }
    carregando = false;
  }
  void carregar();

  const s = $derived(musicaSessao.atual);
  const outraSessao = $derived(s != null && s.rotinaId !== rotinaId);

  const restanteDescanso = $derived(
    s?.descansoFimEm != null
      ? Math.max(0, Math.ceil((s.descansoFimEm - s.agora) / 1000))
      : s?.descansoRestanteMs != null
        ? Math.ceil(s.descansoRestanteMs / 1000)
        : null,
  );
  const serieAtiva = $derived(s?.ativo ? s.itens[s.ativo.i].series[s.ativo.j] : null);


  let compassoDe = $state<number | null>(null);
  let confirmarFinalizar = $state(false);
  let confirmarDescartar = $state(false);
  let descansoDe = $state<number | null>(null);
  let novoExercicio = $state(false);
  let nomeNovo = $state("");
  let criandoExercicio = $state(false);

  async function descartar() {
    confirmarDescartar = false;
    try {
      await descartarSessaoMusica();
      voltar("/musica/rotinas");
      mostrarToast("Sessão descartada");
    } catch (e) {
      mostrarToast(`Não apagou os registros: ${(e as Error).message}`, 4000);
      voltar("/musica/rotinas");
    }
  }

  async function adicionarExercicio() {
    if (criandoExercicio || !nomeNovo.trim()) return;
    criandoExercicio = true;
    try {
      await adicionarExercicioMusica(nomeNovo);
      nomeNovo = "";
      novoExercicio = false;
    } catch (e) {
      mostrarToast(`Não criou o exercício: ${(e as Error).message}`, 4000);
    }
    criandoExercicio = false;
  }

  function finalizar() {
    confirmarFinalizar = false;
    encerrarSessaoMusica();
    voltar("/musica/rotinas");
    mostrarToast("Sessão encerrada");
  }

  async function iniciar(i: number) {
    try {
      await iniciarExercicioMusica(i);
    } catch (e) {
      mostrarToast(`Não iniciou: ${(e as Error).message}`, 4000);
    }
  }
</script>

{#snippet controles(descanso: boolean)}
  <div class="controles">
    {#if s?.pausado}
      <button class="ctl" onclick={continuarMusica}>Continuar</button>
    {:else}
      <button class="ctl" onclick={pausarMusica}>Pausar</button>
    {/if}
    {#if descanso}
      <button class="ctl" onclick={pularDescanso}>Pular descanso</button>
    {/if}
    <button class="ctl parar" onclick={pararExercicioMusica}>Parar</button>
  </div>
{/snippet}

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={() => voltar("/musica/rotinas")} aria-label="Voltar">‹</button>
      <h1>{s && !outraSessao ? s.nome : "Rotina"}</h1>
    </div>
    {#if s && !outraSessao}
      <button class="finalizar" onclick={() => (confirmarFinalizar = true)}>Finalizar</button>
    {/if}
  </div>

  {#if carregando}
    <div class="skeleton" style="height:120px; margin-bottom:var(--space-4); border-radius:var(--radius-lg)"></div>
  {:else if erro}
    <p class="muted">{erro}</p>
  {:else if outraSessao && s}
    <p class="muted">Já há uma sessão em andamento ({s.nome}). Termine essa antes de iniciar outra.</p>
    <button class="botao" onclick={() => navigate(`/musica/rotina/${s.rotinaId}/ao-vivo`)}>Ir para a sessão em andamento</button>
  {:else if s}
    {#each s.itens as item, i (item.exercicioId + i)}
      <div class="item">
        <div class="item-topo">
          <span class="item-nome">{item.nome}</span>
          <button class="compasso" onclick={() => (compassoDe = i)} aria-label="Compasso">
            {item.compNum}<span class="barra">/</span><FiguraNota denominador={item.compDen} tamanho={18} />
          </button>
        </div>
        <button class="descanso" onclick={() => (descansoDe = i)}>
          Descanso: <strong>{item.descansoSeg == null ? "Desativado" : formatarDuracao(item.descansoSeg)}</strong>
        </button>

        {#each item.series as serie, j (serie.serie)}
          <!-- Série feita (linha verde): tocar refaz — recomeça de onde parou; se já zerou o tempo, roda livre, contando pra cima. -->
          <svelte:element
            this={serie.feito ? "button" : "div"}
            class="serie"
            class:feita={serie.feito}
            class:clicavel={serie.feito}
            class:ativa={s.ativo?.i === i && s.ativo?.j === j}
            {...serie.feito ? { type: "button", disabled: s.sequencia != null, onclick: () => refazerSerieMusica(i, j) } : {}}
          >
            <span class="serie-n">{serie.serie}</span>
            <span class="serie-plano">{serie.bpm} BPM · {formatarDuracao(serie.duracaoSeg)}</span>
            {#if serie.feito}
              <span class="serie-feita">✓ {serie.bpmMax} BPM · {formatarDuracao(serie.duracaoReal ?? 0)} ↻</span>
            {:else if s.ativo?.i === i && s.ativo?.j === j}
              <span class="serie-feita">{s.pausado ? "Pausada" : "Tocando…"}</span>
            {/if}
          </svelte:element>
        {/each}
        <button class="add-serie" onclick={() => adicionarSerieMusica(i)}>+ Série</button>

        {#if s.sequencia === i}
          {@render controles(restanteDescanso != null && !s.ativo)}
          <!-- Metrônomo do exercício, logo abaixo dos botões: tempo da série (ou do descanso) e ajuste de BPM. Altura fixa nos dois estados. -->
          <div class="metro" class:descansando={!s.ativo}>
            {#if serieAtiva}
              <div class="metro-info">
                <span class="metro-rotulo">Série {serieAtiva.serie}{s.livre ? " · livre" : ""}</span>
                <span class="metro-tempo">
                  {s.pausado ? "Pausado" : s.livre ? formatarRelogio(s.decorridoS) : formatarRelogio(metronomo.restanteS ?? serieAtiva.duracaoSeg)}
                </span>
              </div>
              <div class="metro-bpm">
                <button onclick={() => ajustarBpm(-5)}>−5</button>
                <button onclick={() => ajustarBpm(-1)}>−1</button>
                <span class="bpm-valor">{metronomo.bpm}<small>BPM</small></span>
                <button onclick={() => ajustarBpm(1)}>+1</button>
                <button onclick={() => ajustarBpm(5)}>+5</button>
              </div>
            {:else if restanteDescanso != null}
              <div class="metro-info">
                <span class="metro-rotulo">{s.pausado ? "Descanso pausado" : "Descanso"}</span>
                <span class="metro-tempo">{formatarRelogio(restanteDescanso)}</span>
              </div>
              <div class="metro-bpm descanso-ajuste">
                <button onclick={() => ajustarDescansoMusica(-30)}>−30s</button>
                <button onclick={() => ajustarDescansoMusica(-10)}>−10s</button>
                <span class="metro-dica">próxima série<br />sozinha</span>
                <button onclick={() => ajustarDescansoMusica(10)}>+10s</button>
                <button onclick={() => ajustarDescansoMusica(30)}>+30s</button>
              </div>
            {/if}
          </div>
        {:else}
          <button class="iniciar-ex" disabled={s.sequencia != null} onclick={() => iniciar(i)}>
            {item.series.some((x) => x.feito) && !item.series.every((x) => x.feito) ? "Continuar exercício" : "Iniciar"}
          </button>
        {/if}
      </div>
    {/each}

    <button class="add-exercicio" onclick={() => (novoExercicio = true)}>+ Adicionar exercício</button>
    <button class="descartar" onclick={() => (confirmarDescartar = true)}>Descartar treino</button>
  {/if}
</div>

{#if descansoDe != null && s}
  {@const alvo = descansoDe}
  <WheelPicker
    titulo="Tempo de descanso"
    subtitulo={`${s.itens[alvo].nome} · só nesta sessão`}
    opcoes={OPCOES_DESCANSO}
    valorAtual={s.itens[alvo].descansoSeg}
    onSelecionar={(v) => definirDescansoMusica(alvo, v)}
    onFechar={() => (descansoDe = null)}
  />
{/if}

{#if novoExercicio}
  <Sheet titulo="Adicionar exercício" onFechar={() => (novoExercicio = false)}>
    <input class="campo-nome" type="text" placeholder="Nome do exercício (ex.: Escala maior)" maxlength="60" bind:value={nomeNovo} />
    <button class="botao" onclick={adicionarExercicio} disabled={criandoExercicio || !nomeNovo.trim()}>
      {criandoExercicio ? "Adicionando…" : "Adicionar"}
    </button>
    <p class="muted">Vale só para esta sessão; a rotina salva não muda.</p>
  </Sheet>
{/if}

{#if confirmarDescartar}
  <ConfirmDialog
    titulo="Descartar o treino? As séries registradas nesta sessão serão apagadas."
    textoConfirmar="Descartar treino"
    onConfirmar={descartar}
    onCancelar={() => (confirmarDescartar = false)}
  />
{/if}

{#if compassoDe != null && s}
  {@const item = s.itens[compassoDe]}
  <Sheet titulo={`Compasso · ${item.nome}`} onFechar={() => (compassoDe = null)}>
    <div class="comp-linha">
      <button class="passo" onclick={() => definirCompassoMusica(compassoDe!, Math.max(NUMERADOR_MIN, item.compNum - 1), item.compDen)} disabled={item.compNum <= NUMERADOR_MIN}>−</button>
      <span class="comp-valor">{item.compNum}</span>
      <button class="passo" onclick={() => definirCompassoMusica(compassoDe!, Math.min(NUMERADOR_MAX, item.compNum + 1), item.compDen)} disabled={item.compNum >= NUMERADOR_MAX}>+</button>
      <span class="barra">/</span>
      {#each DENOMINADORES as d (d)}
        <button class="chip" class:ativo={item.compDen === d} onclick={() => definirCompassoMusica(compassoDe!, item.compNum, d)} aria-label={NOME_FIGURA[d]}>
          <FiguraNota denominador={d} />
        </button>
      {/each}
    </div>
    <p class="muted">Fica salvo para a próxima vez que você fizer este exercício.</p>
  </Sheet>
{/if}

{#if confirmarFinalizar}
  <ConfirmDialog
    titulo="Encerrar a sessão? As séries que você já fez continuam registradas."
    textoConfirmar="Encerrar"
    destrutivo={false}
    onConfirmar={finalizar}
    onCancelar={() => (confirmarFinalizar = false)}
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
    min-width: 0;
  }
  h1 {
    font-size: var(--font-size-lg);
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .voltar {
    flex-shrink: 0;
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
  .finalizar {
    flex-shrink: 0;
    height: 34px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .metro {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--space-3);
    height: 128px;
    margin-top: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--color-primary);
    border-radius: var(--radius-lg);
    background: var(--surface-bg);
  }
  .metro.descansando {
    border-color: var(--color-secondary);
  }
  .metro-info {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
  }
  .metro-rotulo {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .metro-tempo {
    font-size: 28px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .metro-bpm {
    display: grid;
    grid-template-columns: 1fr 1fr auto 1fr 1fr;
    gap: var(--space-2);
    align-items: center;
  }
  .metro-bpm button {
    height: 36px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .metro-dica {
    margin: 0;
    min-width: 74px;
    font-size: 10px;
    line-height: 1.2;
    text-align: center;
    color: var(--surface-muted);
  }
  .bpm-valor {
    min-width: 74px;
    text-align: center;
    font-size: 24px;
    font-weight: 800;
  }
  .bpm-valor small {
    display: block;
    font-size: 10px;
    font-weight: 400;
    color: var(--surface-muted);
  }
  .item {
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .item-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .item-nome {
    font-size: var(--font-size-md);
    font-weight: 700;
    min-width: 0;
  }
  .compasso {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 32px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    cursor: pointer;
  }
  .barra {
    color: var(--surface-muted);
    margin: 0 2px;
  }
  .serie {
    display: grid;
    grid-template-columns: 28px 1fr auto;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
    padding: 0 var(--space-2);
    margin-bottom: var(--space-1);
    border-radius: var(--radius-md);
  }
  .serie.feita {
    background: var(--color-success-bg);
  }
  /* A linha vira botão quando a série já foi feita (toque = refazer). */
  .serie.clicavel {
    width: 100%;
    border: none;
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    text-align: left;
    cursor: pointer;
  }
  .serie.clicavel:disabled {
    cursor: default;
  }
  .descanso {
    width: 100%;
    height: 40px;
    margin-bottom: var(--space-3);
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: none;
    color: var(--surface-muted);
    font-family: inherit;
    font-size: var(--font-size-sm);
    text-align: left;
    cursor: pointer;
  }
  .descanso strong {
    color: var(--surface-fg);
  }
  .serie.ativa {
    background: var(--surface-bg);
    outline: 1px solid var(--color-primary);
  }
  .serie-n {
    font-weight: 700;
    text-align: center;
  }
  .serie-plano {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .serie-feita {
    font-size: var(--font-size-sm);
    font-weight: 700;
  }
  .iniciar-ex {
    width: 100%;
    height: 44px;
    margin-top: var(--space-3);
    border: none;
    border-radius: var(--radius-md);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .iniciar-ex:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .controles {
    display: flex;
    gap: var(--space-2);
    height: 48px;
    margin-top: var(--space-3);
  }
  .ctl {
    flex: 1;
    min-width: 0;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .ctl.parar {
    border-color: transparent;
    background: var(--color-negative-bg);
    color: var(--color-danger);
  }
  .add-serie,
  .add-exercicio {
    width: 100%;
    height: 40px;
    border: 1px dashed var(--surface-border);
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-primary);
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .add-exercicio {
    height: 48px;
    margin-bottom: var(--space-4);
  }
  .descartar {
    width: 100%;
    height: 44px;
    border: none;
    background: none;
    color: var(--color-danger);
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .campo-nome {
    width: 100%;
    height: 48px;
    margin-bottom: var(--space-3);
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-md);
  }
  .botao:disabled {
    opacity: 0.5;
  }
  .botao {
    width: 100%;
    height: 48px;
    margin-top: var(--space-3);
    border: none;
    border-radius: var(--radius-md);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-weight: 800;
    cursor: pointer;
  }
  .comp-linha {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .passo {
    width: 40px;
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: 50%;
    background: var(--surface-card);
    color: var(--surface-fg);
    font-size: 20px;
    cursor: pointer;
  }
  .passo:disabled {
    opacity: 0.4;
  }
  .comp-valor {
    min-width: 28px;
    text-align: center;
    font-size: var(--font-size-lg);
    font-weight: 700;
  }
  .chip {
    min-width: 44px;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-muted);
    cursor: pointer;
  }
  .chip.ativo {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .muted {
    color: var(--surface-muted);
  }
</style>
