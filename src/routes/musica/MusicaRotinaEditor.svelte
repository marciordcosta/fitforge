<script lang="ts">
  import { untrack } from "svelte";
  import { navigate, voltar, registrarGuardaSaida, limparGuardaSaida } from "../../lib/router.svelte";
  import { mostrarToast } from "../../lib/toast.svelte";
  import {
    getMusicaRotina,
    listMusicaExercicios,
    criarMusicaExercicio,
    salvarMusicaRotina,
    excluirMusicaRotina,
    DESCANSO_PADRAO_SEG,
    BPM_PADRAO_SERIE,
    DURACAO_PADRAO_SERIE_SEG,
    type MusicaExercicio,
  } from "../../lib/musica/musicaApi";
  import { BPM_MIN, BPM_MAX } from "../../lib/musica/metronomo.svelte";
  import { formatarDuracao } from "../../lib/musica/formatar";
  import WheelPicker from "../../components/WheelPicker.svelte";
  import Sheet from "../../components/Sheet.svelte";
  import ConfirmDialog from "../../components/ConfirmDialog.svelte";

  let { rotinaId }: { rotinaId: string | null } = $props();

  interface ItemEditor {
    chave: string;
    exercicio_id: string;
    nome: string;
    descanso_seg: number | null;
    series: { chave: string; bpm: number; duracao_seg: number }[];
  }

  let nome = $state("");
  let itens = $state<ItemEditor[]>([]);
  let carregando = $state(true);
  let salvando = $state(false);
  /** Foto do que está salvo — pra saber se há alteração pendente. */
  let original = $state("");

  const instantaneo = () => JSON.stringify({ nome: nome.trim(), itens: itens.map((i) => ({ ...i, chave: 0, series: i.series.map((s) => ({ ...s, chave: 0 })) })) });
  const alterado = $derived(!carregando && instantaneo() !== original);

  const OPCOES_DURACAO = [30, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1800, 2700, 3600].map((s) => ({ valor: s, label: formatarDuracao(s) }));
  const OPCOES_DESCANSO: { valor: number | null; label: string }[] = [
    { valor: null, label: "Desativado" },
    ...[30, 45, 60, 90, 120, 180, 240, 300, 420, 600].map((s) => ({ valor: s, label: formatarDuracao(s) })),
  ];

  async function carregar() {
    if (rotinaId) {
      const r = await getMusicaRotina(rotinaId);
      if (r) {
        nome = r.nome;
        itens = r.exercicios.map((e) => ({
          chave: crypto.randomUUID(),
          exercicio_id: e.exercicio_id,
          nome: e.exercicio.nome,
          descanso_seg: e.descanso_seg,
          series: e.series.map((s) => ({ chave: crypto.randomUUID(), bpm: s.bpm, duracao_seg: s.duracao_seg })),
        }));
      }
    }
    carregando = false;
    original = instantaneo();
  }
  void carregar();

  // ---------- Sair com alteração pendente ----------
  let confirmarSair = $state(false);
  let seguirSaida: (() => void) | null = null;

  $effect(() => {
    if (alterado) {
      registrarGuardaSaida((prosseguir) => {
        seguirSaida = prosseguir;
        confirmarSair = true;
      });
    } else {
      untrack(() => limparGuardaSaida());
    }
  });
  $effect(() => () => limparGuardaSaida());

  function tentarVoltar() {
    if (alterado) {
      seguirSaida = null;
      confirmarSair = true;
    } else {
      voltar("/musica/rotinas");
    }
  }

  function descartarESair() {
    confirmarSair = false;
    original = instantaneo();
    if (seguirSaida) seguirSaida();
    else {
      limparGuardaSaida();
      voltar("/musica/rotinas");
    }
  }

  // ---------- Edição ----------
  function novaSerie(base?: { bpm: number; duracao_seg: number }) {
    return { chave: crypto.randomUUID(), bpm: base?.bpm ?? BPM_PADRAO_SERIE, duracao_seg: base?.duracao_seg ?? DURACAO_PADRAO_SERIE_SEG };
  }

  function adicionarSerie(i: number) {
    const ultima = itens[i].series[itens[i].series.length - 1];
    itens[i].series.push(novaSerie(ultima));
  }
  function removerSerie(i: number, j: number) {
    itens[i].series.splice(j, 1);
  }
  function removerItem(i: number) {
    itens.splice(i, 1);
  }
  function mover(i: number, delta: number) {
    const k = i + delta;
    if (k < 0 || k >= itens.length) return;
    [itens[i], itens[k]] = [itens[k], itens[i]];
  }
  function ajustarBpm(i: number, j: number, valor: number) {
    if (!Number.isFinite(valor)) return;
    itens[i].series[j].bpm = Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(valor)));
  }

  // ---------- Escolher exercício ----------
  let mostrarCatalogo = $state(false);
  let catalogo = $state<MusicaExercicio[]>([]);
  let busca = $state("");
  let criando = $state(false);

  async function abrirCatalogo() {
    mostrarCatalogo = true;
    busca = "";
    try {
      catalogo = await listMusicaExercicios();
    } catch (e) {
      mostrarToast(`Não carregou os exercícios: ${(e as Error).message}`, 4000);
    }
  }

  const filtrado = $derived(catalogo.filter((e) => e.nome.toLowerCase().includes(busca.trim().toLowerCase())));
  const podeCriar = $derived(busca.trim().length > 0 && !catalogo.some((e) => e.nome.toLowerCase() === busca.trim().toLowerCase()));

  function adicionarExercicio(e: MusicaExercicio) {
    itens.push({ chave: crypto.randomUUID(), exercicio_id: e.id, nome: e.nome, descanso_seg: DESCANSO_PADRAO_SEG, series: [novaSerie()] });
    mostrarCatalogo = false;
  }

  async function criarEAdicionar() {
    if (criando || !podeCriar) return;
    criando = true;
    try {
      adicionarExercicio(await criarMusicaExercicio(busca));
    } catch (e) {
      mostrarToast(`Não criou o exercício: ${(e as Error).message}`, 4000);
    }
    criando = false;
  }

  // ---------- Roletas ----------
  let escolhendo = $state<{ tipo: "duracao"; i: number; j: number } | { tipo: "descanso"; i: number } | null>(null);

  // ---------- Salvar / excluir ----------
  async function salvar() {
    if (salvando) return;
    if (!nome.trim()) {
      mostrarToast("Dê um nome para a rotina.");
      return;
    }
    salvando = true;
    try {
      const id = await salvarMusicaRotina(
        rotinaId,
        nome,
        itens.map((it) => ({
          exercicio_id: it.exercicio_id,
          descanso_seg: it.descanso_seg,
          observacao: null,
          series: it.series.map((s) => ({ bpm: s.bpm, duracao_seg: s.duracao_seg })),
        })),
      );
      original = instantaneo();
      limparGuardaSaida();
      mostrarToast("Salvo");
      if (rotinaId) voltar("/musica/rotinas");
      else navigate(`/musica/rotina/${id}`);
    } catch (e) {
      mostrarToast(`Não salvou: ${(e as Error).message}`, 4000);
    }
    salvando = false;
  }

  let confirmarExcluir = $state(false);
  async function excluir() {
    if (!rotinaId) return;
    confirmarExcluir = false;
    try {
      await excluirMusicaRotina(rotinaId);
      original = instantaneo();
      limparGuardaSaida();
      voltar("/musica/rotinas");
    } catch (e) {
      mostrarToast(`Não excluiu: ${(e as Error).message}`, 4000);
    }
  }
</script>

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={tentarVoltar} aria-label="Voltar">‹</button>
      <h1>{rotinaId ? "Editar rotina" : "Nova rotina"}</h1>
    </div>
    <button class="salvar" onclick={salvar} disabled={salvando || carregando}>{salvando ? "Salvando…" : "Salvar"}</button>
  </div>

  {#if carregando}
    <div class="skeleton" style="height:48px; margin-bottom:var(--space-4); border-radius:var(--radius-md)"></div>
    <div class="skeleton" style="height:200px; border-radius:var(--radius-lg)"></div>
  {:else}
    <input class="campo-nome" type="text" placeholder="Nome da rotina" bind:value={nome} maxlength="60" />

    {#each itens as item, i (item.chave)}
      <div class="item">
        <div class="item-topo">
          <span class="item-nome">{item.nome}</span>
          <div class="item-acoes">
            <button onclick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir">▲</button>
            <button onclick={() => mover(i, 1)} disabled={i === itens.length - 1} aria-label="Descer">▼</button>
            <button class="perigo" onclick={() => removerItem(i)} aria-label="Remover exercício">✕</button>
          </div>
        </div>

        <button class="descanso" onclick={() => (escolhendo = { tipo: "descanso", i })}>
          Descanso: <strong>{item.descanso_seg == null ? "Desativado" : formatarDuracao(item.descanso_seg)}</strong>
        </button>

        <div class="cab-series"><span>Série</span><span>BPM</span><span>Duração</span><span></span></div>
        {#each item.series as s, j (s.chave)}
          <div class="serie">
            <span class="serie-n">{j + 1}</span>
            <input
              class="bpm"
              type="number"
              inputmode="numeric"
              min={BPM_MIN}
              max={BPM_MAX}
              value={s.bpm}
              onchange={(e) => {
                ajustarBpm(i, j, Number(e.currentTarget.value));
                e.currentTarget.value = String(itens[i].series[j].bpm);
              }}
              aria-label={`BPM da série ${j + 1}`}
            />
            <button class="dur" onclick={() => (escolhendo = { tipo: "duracao", i, j })}>{formatarDuracao(s.duracao_seg)}</button>
            <button class="perigo mini" onclick={() => removerSerie(i, j)} disabled={item.series.length <= 1} aria-label="Remover série">✕</button>
          </div>
        {/each}
        <button class="add-serie" onclick={() => adicionarSerie(i)}>+ Série</button>
      </div>
    {/each}

    <button class="add-exercicio" onclick={abrirCatalogo}>+ Adicionar exercício</button>

    {#if rotinaId}
      <button class="excluir" onclick={() => (confirmarExcluir = true)}>Excluir rotina</button>
    {/if}
  {/if}
</div>

{#if mostrarCatalogo}
  <Sheet titulo="Adicionar exercício" onFechar={() => (mostrarCatalogo = false)} abrirCompleto>
    <input class="campo-nome" type="text" placeholder="Buscar ou criar (ex.: Escala maior)" bind:value={busca} />
    {#if podeCriar}
      <button class="criar" onclick={criarEAdicionar} disabled={criando}>{criando ? "Criando…" : `Criar “${busca.trim()}”`}</button>
    {/if}
    {#each filtrado as e (e.id)}
      <button class="op" onclick={() => adicionarExercicio(e)}>{e.nome}</button>
    {/each}
    {#if !filtrado.length && !podeCriar}
      <p class="muted">Nenhum exercício ainda. Digite um nome para criar.</p>
    {/if}
  </Sheet>
{/if}

{#if escolhendo?.tipo === "duracao"}
  {@const alvo = escolhendo}
  <WheelPicker
    titulo="Duração"
    subtitulo={`${itens[alvo.i].nome} · série ${alvo.j + 1}`}
    opcoes={OPCOES_DURACAO}
    valorAtual={itens[alvo.i].series[alvo.j].duracao_seg}
    onSelecionar={(v) => (itens[alvo.i].series[alvo.j].duracao_seg = v)}
    onFechar={() => (escolhendo = null)}
  />
{:else if escolhendo?.tipo === "descanso"}
  {@const alvo = escolhendo}
  <WheelPicker
    titulo="Tempo de descanso"
    subtitulo={itens[alvo.i].nome}
    opcoes={OPCOES_DESCANSO}
    valorAtual={itens[alvo.i].descanso_seg}
    onSelecionar={(v) => (itens[alvo.i].descanso_seg = v)}
    onFechar={() => (escolhendo = null)}
  />
{/if}

{#if confirmarSair}
  <ConfirmDialog
    titulo="Sair sem salvar? As alterações desta rotina serão perdidas."
    textoConfirmar="Descartar"
    onConfirmar={descartarESair}
    onCancelar={() => (confirmarSair = false)}
  />
{/if}

{#if confirmarExcluir}
  <ConfirmDialog
    titulo="Excluir esta rotina? O histórico dos exercícios continua guardado."
    textoConfirmar="Excluir rotina"
    onConfirmar={excluir}
    onCancelar={() => (confirmarExcluir = false)}
  />
{/if}

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    padding: var(--space-4) var(--space-4) calc(var(--bottom-nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-5));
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
  .salvar {
    height: 34px;
    padding: 0 var(--space-4);
    border: none;
    border-radius: var(--radius-md);
    background: var(--color-primary);
    color: var(--color-primary-fg);
    font-family: inherit;
    font-weight: 800;
    cursor: pointer;
  }
  .salvar:disabled {
    opacity: 0.5;
  }
  .campo-nome {
    width: 100%;
    height: 48px;
    margin-bottom: var(--space-4);
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-md);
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
    margin-bottom: var(--space-2);
  }
  .item-nome {
    font-size: var(--font-size-md);
    font-weight: 700;
    min-width: 0;
  }
  .item-acoes {
    display: flex;
    gap: var(--space-1);
    flex-shrink: 0;
  }
  .item-acoes button,
  .mini {
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 50%;
    background: var(--surface-bg);
    color: var(--surface-muted);
    font-size: 12px;
    cursor: pointer;
  }
  .item-acoes button:disabled,
  .mini:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .perigo {
    color: var(--color-danger) !important;
  }
  .descanso {
    width: 100%;
    height: 40px;
    margin-bottom: var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: none;
    color: var(--surface-muted);
    font-family: inherit;
    font-size: var(--font-size-sm);
    text-align: left;
    padding: 0 var(--space-3);
    cursor: pointer;
  }
  .descanso strong {
    color: var(--surface-fg);
  }
  .cab-series,
  .serie {
    display: grid;
    grid-template-columns: 40px 1fr 1fr 30px;
    gap: var(--space-2);
    align-items: center;
  }
  .cab-series {
    margin-bottom: var(--space-1);
    font-size: 11px;
    color: var(--surface-muted);
    text-transform: uppercase;
  }
  .serie {
    margin-bottom: var(--space-2);
  }
  .serie-n {
    font-weight: 700;
    text-align: center;
  }
  .bpm,
  .dur {
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    text-align: center;
    min-width: 0;
  }
  .dur {
    cursor: pointer;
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
    margin-bottom: var(--space-5);
  }
  .excluir {
    width: 100%;
    height: 44px;
    border: none;
    background: none;
    color: var(--color-danger);
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .criar,
  .op {
    display: block;
    width: 100%;
    min-height: 48px;
    padding: var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    text-align: left;
    cursor: pointer;
  }
  .criar {
    border-color: var(--color-primary);
    color: var(--color-primary);
    font-weight: 700;
  }
  .muted {
    color: var(--surface-muted);
  }
</style>
