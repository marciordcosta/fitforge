<script lang="ts">
  import { untrack } from "svelte";
  import Sheet from "./Sheet.svelte";
  import Button from "./Button.svelte";

  interface Opcao {
    valor: number;
    label: string;
  }
  interface ColunaMacro {
    chave: string;
    titulo: string;
    cor: string;
    opcoes: Opcao[];
    valorAtual: number;
    kcalPorGrama: number;
    /** Texto da unidade oposta à que está sendo editada (ex: g/kg quando o seletor edita em gramas), a partir do valor canônico em gramas. */
    secundario: (valorGramas: number) => string;
    /** Coluna TRAVADA: não rola; o valor é calculado a partir das colunas livres (que o usuário ajusta) e acompanha
     * a rolagem em tempo real. `valores` traz só as colunas livres. */
    derivado?: (valores: Record<string, number>) => number;
    /** Texto do valor da coluna travada (padrão: o número puro). */
    formatar?: (valor: number) => string;
  }

  let {
    titulo,
    colunas,
    onSelecionar,
    onFechar,
    formatarRodape,
    mostrarPct = true,
    rodapeNaLinha = false,
    semRodape = false,
  }: {
    titulo: string;
    colunas: ColunaMacro[];
    onSelecionar: (valores: Record<string, number>) => void;
    onFechar: () => void;
    /** Substitui o texto padrão "≈ X kcal" do rodapé, recebendo as calorias totais da seleção atual e os valores de todas as colunas. */
    formatarRodape?: (caloriasTotais: number, valores: Record<string, number>) => string;
    /** Mostra o % de calorias que cada macro representa da seleção atual, ao lado do título da coluna. */
    mostrarPct?: boolean;
    /** O texto do rodapé vai numa linha abaixo do título (em vez de ao lado dele) — pra textos longos que não cabem no cabeçalho. */
    rodapeNaLinha?: boolean;
    /** Esconde o texto de calorias do cabeçalho (quando as calorias não fazem sentido na roleta). */
    semRodape?: boolean;
  } = $props();

  const ALTURA_ITEM = 40;
  const ITENS_VISIVEIS = 3;
  const PADDING_VERTICAL = (ALTURA_ITEM * (ITENS_VISIVEIS - 1)) / 2;

  let indices = $state(
    untrack(() =>
      colunas.map((c) => {
        const i = c.opcoes.findIndex((o) => o.valor === c.valorAtual);
        return i < 0 ? 0 : i;
      }),
    ),
  );
  let listaEls: (HTMLDivElement | undefined)[] = [];

  function posicionarInicial(el: HTMLDivElement, idx: number) {
    el.scrollTop = indices[idx] * ALTURA_ITEM;
  }

  function aoRolar(idx: number) {
    const el = listaEls[idx];
    if (!el) return;
    const novoIndice = Math.round(el.scrollTop / ALTURA_ITEM);
    if (novoIndice !== indices[idx] && novoIndice >= 0 && novoIndice < colunas[idx].opcoes.length) {
      indices[idx] = novoIndice;
      if (navigator.vibrate) navigator.vibrate(5);
    }
  }

  function selecionarIndice(idx: number, i: number) {
    listaEls[idx]?.scrollTo({ top: i * ALTURA_ITEM, behavior: "smooth" });
  }

  function opacidade(idx: number, i: number): number {
    return Math.max(1 - Math.abs(i - indices[idx]) * 0.4, 0.25);
  }

  /** Valores das colunas livres (as que rolam) — base do cálculo das colunas travadas. */
  function valoresLivres(): Record<string, number> {
    const v: Record<string, number> = {};
    colunas.forEach((c, idx) => {
      if (!c.derivado) v[c.chave] = c.opcoes[indices[idx]].valor;
    });
    return v;
  }

  function valorDe(idx: number): number {
    const c = colunas[idx];
    return c.derivado ? c.derivado(valoresLivres()) : c.opcoes[indices[idx]].valor;
  }

  function valoresTodos(): Record<string, number> {
    const v: Record<string, number> = {};
    colunas.forEach((c, idx) => (v[c.chave] = valorDe(idx)));
    return v;
  }

  const caloriasTotais = $derived(Math.round(colunas.reduce((acc, c, idx) => acc + valorDe(idx) * c.kcalPorGrama, 0)));

  function pctColuna(idx: number): number {
    if (caloriasTotais <= 0) return 0;
    return (valorDe(idx) * colunas[idx].kcalPorGrama * 100) / caloriasTotais;
  }

  function confirmar() {
    onSelecionar(valoresTodos());
    onFechar();
  }
</script>

{#snippet totalCalTitulo()}
  <p class="total-cal-titulo">
    {#if formatarRodape}
      {formatarRodape(caloriasTotais, valoresTodos())}
    {:else}
      ≈ {caloriasTotais} kcal
    {/if}
  </p>
{/snippet}

<Sheet {titulo} {onFechar} acaoTituloDireita={rodapeNaLinha || semRodape ? undefined : totalCalTitulo}>
  {#if rodapeNaLinha}
    <p class="total-cal-linha">{formatarRodape ? formatarRodape(caloriasTotais, valoresTodos()) : `≈ ${caloriasTotais} kcal`}</p>
  {/if}
  <div class="colunas">
    {#each colunas as coluna, idx (coluna.chave)}
      <div class="coluna">
        <p class="coluna-titulo">
          {coluna.titulo}
          {#if mostrarPct}<span class="coluna-pct">{pctColuna(idx).toFixed(0)}%</span>{/if}
        </p>
        <p class="coluna-secundario">{coluna.secundario(valorDe(idx))}</p>
        <div class="roda-wrap" style={`height: ${ALTURA_ITEM * ITENS_VISIVEIS}px;`}>
          <div class="roda-marcador" style={`height: ${ALTURA_ITEM}px;`}></div>
          {#if coluna.derivado}
            <!-- Coluna travada: não rola, só mostra o valor calculado a partir das outras. -->
            <div class="roda-item ativo roda-travada" style={`height: ${ALTURA_ITEM}px; margin-top: ${PADDING_VERTICAL}px;`}>
              {coluna.formatar ? coluna.formatar(valorDe(idx)) : valorDe(idx)}
            </div>
          {:else}
            <div
              class="roda-lista"
              bind:this={listaEls[idx]}
              onscroll={() => aoRolar(idx)}
              use:posicionarInicial={idx}
              style={`padding: ${PADDING_VERTICAL}px 0;`}
            >
              {#each coluna.opcoes as opcao, i (i)}
                <button
                  class="roda-item"
                  class:ativo={i === indices[idx]}
                  style={`height: ${ALTURA_ITEM}px; opacity: ${opacidade(idx, i)};`}
                  onclick={() => selecionarIndice(idx, i)}
                >
                  {opcao.label}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    {/each}
  </div>
  <Button onclick={confirmar}>Feito</Button>
</Sheet>

<style>
  .total-cal-titulo {
    margin: 0;
    font-size: var(--font-size-base);
    color: var(--surface-muted);
    white-space: nowrap;
  }
  .total-cal-linha {
    margin: 0 0 var(--space-3);
    text-align: center;
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .colunas {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .coluna {
    flex: 1;
    min-width: 0;
  }
  .coluna-titulo {
    margin: 0 0 var(--space-1);
    color: var(--surface-fg);
    text-align: center;
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .coluna-pct {
    font-weight: 400;
  }
  .coluna-secundario {
    margin: 0 0 var(--space-2);
    text-align: center;
    font-size: 11px;
    color: var(--surface-muted);
  }
  .roda-wrap {
    position: relative;
    overflow: hidden;
    mask-image: linear-gradient(to bottom, transparent, #000 20%, #000 80%, transparent);
  }
  .roda-marcador {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    transform: translateY(-50%);
    background: var(--surface-bg);
    border-radius: var(--radius-md);
    pointer-events: none;
  }
  .roda-lista {
    position: relative;
    height: 100%;
    overflow-y: auto;
    scroll-snap-type: y mandatory;
    scrollbar-width: none;
  }
  .roda-lista::-webkit-scrollbar {
    display: none;
  }
  .roda-travada {
    position: relative;
    color: var(--surface-muted);
  }
  .roda-item {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    scroll-snap-align: center;
    border: none;
    background: none;
    color: var(--surface-muted);
    font-size: var(--font-size-lg);
    font-family: inherit;
    cursor: pointer;
    padding: 0;
  }
  .roda-item.ativo {
    color: var(--surface-fg);
    font-weight: 700;
  }
</style>
