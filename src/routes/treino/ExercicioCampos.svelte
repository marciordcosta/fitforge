<script lang="ts">
  import {
    listPadroesMovimento,
    listMusculosDoPadrao,
    PESOS_CONTRIBUICAO_PRESET,
    type PadraoMovimento,
    type LinhaMusculoInput,
  } from "../../lib/treinoApi";
  import WheelPicker from "../../components/WheelPicker.svelte";
  import ActionSheet from "../../components/ActionSheet.svelte";
  import ExercicioAvatar from "../../components/ExercicioAvatar.svelte";

  let {
    nome = $bindable(),
    padraoId = $bindable(),
    linhasMusculos = $bindable(),
    imagemPath = null,
    novaImagem = $bindable(null),
    removerImagem = $bindable(false),
  }: {
    nome: string;
    padraoId: string;
    linhasMusculos: LinhaMusculoInput[];
    /** Foto já salva do exercício (null = sem foto). */
    imagemPath?: string | null;
    /** Foto escolhida agora, ainda não salva (vai pro banco junto com o resto, no botão de salvar da tela). */
    novaImagem?: File | null;
    /** Marcou "Remover foto" (também só vale ao salvar). */
    removerImagem?: boolean;
  } = $props();

  let mostrarOpcoesFoto = $state(false);
  let inputCamera = $state<HTMLInputElement | undefined>();
  let inputGaleria = $state<HTMLInputElement | undefined>();
  let previaUrl = $state<string | null>(null);

  $effect(() => {
    const arquivo = novaImagem;
    if (!arquivo) {
      previaUrl = null;
      return;
    }
    const url = URL.createObjectURL(arquivo);
    previaUrl = url;
    return () => URL.revokeObjectURL(url);
  });

  const temFoto = $derived(novaImagem != null || (imagemPath != null && !removerImagem));

  function aoEscolherArquivo(e: Event): void {
    const input = e.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (arquivo) {
      novaImagem = arquivo;
      removerImagem = false;
    }
    input.value = "";
  }

  function removerFoto(): void {
    novaImagem = null;
    removerImagem = imagemPath != null;
  }

  const opcoesFoto = $derived([
    { label: "Tirar foto", onSelect: () => inputCamera?.click() },
    { label: "Escolher da galeria", onSelect: () => inputGaleria?.click() },
    ...(temFoto ? [{ label: "Remover foto", destructive: true, onSelect: removerFoto }] : []),
  ]);

  let padroes = $state<PadraoMovimento[]>([]);
  let erroPadroes = $state(false);

  async function carregarPadroes() {
    erroPadroes = false;
    try {
      padroes = await listPadroesMovimento();
    } catch {
      erroPadroes = true;
    }
  }

  void carregarPadroes();

  function abrirPadraoPicker(): void {
    if (erroPadroes) {
      void carregarPadroes();
      return;
    }
    mostrarPadraoPicker = true;
  }

  /** Ao escolher um Padrão de Movimento, lança automaticamente todos os músculos
   * cadastrados nele — a contribuição de quem já estava na lista é preservada. */
  $effect(() => {
    const id = padraoId;
    if (!id) return;
    listMusculosDoPadrao(id).then((lista) => {
      // Escolher um Padrão e trocar rápido pra outro antes dessa busca terminar podia deixar a
      // resposta do Padrão ANTERIOR chegar depois e sobrescrever a lista com os músculos errados.
      if (id !== padraoId) return;
      const pesosAtuais = new Map(linhasMusculos.map((l) => [l.nome, l.peso]));
      linhasMusculos = lista.map((m) => ({ nome: m.nome, peso: pesosAtuais.get(m.nome) ?? 1 }));
    });
  });

  const opcoesPeso = PESOS_CONTRIBUICAO_PRESET.slice()
    .sort((a, b) => a - b)
    .map((p) => ({ valor: p, label: String(p) }));

  const opcoesPadrao = $derived([
    { valor: "", label: "Nenhum" },
    ...padroes
      .slice()
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      .map((p) => ({ valor: p.id, label: p.nome })),
  ]);

  let editandoIdx = $state<number | null>(null);
  let mostrarPadraoPicker = $state(false);
</script>

<div class="foto-topo">
  <button type="button" class="foto-btn" onclick={() => (mostrarOpcoesFoto = true)} aria-label={temFoto ? "Trocar a foto da máquina" : "Adicionar foto da máquina"}>
    <ExercicioAvatar {nome} imagemPath={removerImagem ? null : imagemPath} previa={previaUrl} tamanho={104} />
    <span class="foto-camera" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
        <circle cx="12" cy="13" r="4" />
      </svg>
    </span>
  </button>
  <span class="foto-legenda">Foto da máquina</span>
  <input bind:this={inputCamera} type="file" accept="image/*" capture="environment" hidden onchange={aoEscolherArquivo} />
  <input bind:this={inputGaleria} type="file" accept="image/*" hidden onchange={aoEscolherArquivo} />
</div>

{#if mostrarOpcoesFoto}
  <ActionSheet titulo="Foto da máquina" opcoes={opcoesFoto} onFechar={() => (mostrarOpcoesFoto = false)} />
{/if}

<label class="field">
  <span>Nome</span>
  <input type="text" bind:value={nome} placeholder="Ex: Supino Inclinado" />
</label>

<div class="field">
  <span>Padrão de Movimento</span>
  <button type="button" class="select-btn" onclick={abrirPadraoPicker}>
    {erroPadroes ? "Erro ao carregar — toque para tentar de novo" : (padroes.find((p) => p.id === padraoId)?.nome ?? "Nenhum")}
  </button>
</div>

<div class="field">
  <span>Músculos Envolvidos</span>
  {#if !linhasMusculos.length}
    <p class="musculos-vazio">
      {padraoId
        ? "Esse movimento ainda não tem músculos cadastrados."
        : "Selecione um Padrão de Movimento para lançar os músculos."}
    </p>
  {:else}
    <div class="card-musculos">
      {#each linhasMusculos as linha, idx (linha.nome)}
        <div class="musculo-linha">
          <span class="musculo-nome">{linha.nome}</span>
          <button type="button" class="musculo-valor" onclick={() => (editandoIdx = idx)}>{linha.peso}</button>
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if editandoIdx !== null}
  {@const idx = editandoIdx}
  <WheelPicker
    titulo={linhasMusculos[idx]?.nome ?? "Contribuição"}
    opcoes={opcoesPeso}
    valorAtual={linhasMusculos[idx]?.peso ?? 1}
    onSelecionar={(v) => (linhasMusculos[idx].peso = v)}
    onFechar={() => (editandoIdx = null)}
  />
{/if}

{#if mostrarPadraoPicker}
  <WheelPicker
    titulo="Padrão de Movimento"
    opcoes={opcoesPadrao}
    valorAtual={padraoId}
    onSelecionar={(v) => (padraoId = v)}
    onFechar={() => (mostrarPadraoPicker = false)}
  />
{/if}

<style>
  .foto-topo {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-5);
  }
  .foto-btn {
    position: relative;
    border: none;
    background: none;
    padding: 0;
    cursor: pointer;
  }
  .foto-camera {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--color-primary);
    color: var(--color-primary-fg);
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px solid var(--surface-bg);
  }
  .foto-camera svg {
    width: 16px;
    height: 16px;
  }
  .foto-legenda {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
  }
  .field > span {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .field input,
  .select-btn {
    box-sizing: border-box;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    border: 1px solid var(--surface-border);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-size: var(--font-size-base);
    font-family: inherit;
  }
  .select-btn {
    width: 100%;
    text-align: left;
    cursor: pointer;
  }
  .musculos-vazio {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
    margin: 0;
  }
  .card-musculos {
    background: var(--surface-card);
    border-radius: var(--radius-lg);
    padding: 0 var(--space-4);
  }
  .musculo-linha {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--surface-border);
  }
  .musculo-linha:last-child {
    border-bottom: none;
  }
  .musculo-nome {
    color: var(--surface-fg);
    font-size: var(--font-size-base);
  }
  .musculo-valor {
    background: none;
    border: none;
    color: var(--surface-fg);
    font-size: var(--font-size-base);
    font-family: inherit;
    cursor: pointer;
    padding: var(--space-1) var(--space-2);
  }
</style>
