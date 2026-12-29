<script lang="ts">
  /** Botão giratório: arraste o dedo para cima para aumentar e para baixo para diminuir; toque duplo volta ao padrão. */
  interface Props {
    valor: number;
    rotulo: string;
    min?: number;
    max?: number;
    padrao?: number;
    /** Texto do valor no centro (ex.: "+3"). */
    formato?: (v: number) => string;
    aoMudar: (v: number) => void;
    /** Travado: não responde a toque nem teclado e deixa a tela rolar por cima (evita mexer sem querer). */
    travado?: boolean;
  }
  let { valor, rotulo, min = 0, max = 100, padrao = min, formato = (v: number) => String(v), aoMudar, travado = false }: Props = $props();

  const INICIO = -135; // graus a partir do alto, no sentido horário
  const FIM = 135;
  const PASSO_PX = 170; // arrastar isso inteiro percorre toda a faixa

  const centrado = $derived(min < 0 && max > 0);
  const angulo = (v: number) => INICIO + ((v - min) / (max - min)) * (FIM - INICIO);
  const ponto = (a: number, r: number) => {
    const rad = (a * Math.PI) / 180;
    return `${(24 + r * Math.sin(rad)).toFixed(2)} ${(24 - r * Math.cos(rad)).toFixed(2)}`;
  };
  function arco(a1: number, a2: number, r: number): string {
    if (Math.abs(a2 - a1) < 0.5) return "";
    const [de, ate] = a1 < a2 ? [a1, a2] : [a2, a1];
    return `M ${ponto(de, r)} A ${r} ${r} 0 ${ate - de > 180 ? 1 : 0} 1 ${ponto(ate, r)}`;
  }
  const trilho = arco(INICIO, FIM, 17);
  const preenchido = $derived(arco(centrado ? 0 : INICIO, angulo(valor), 17));
  const ponteiro = $derived(ponto(angulo(valor), 10));

  let arrastando = $state(false);
  let y0 = 0;
  let v0 = 0;

  const limitar = (v: number) => Math.min(max, Math.max(min, Math.round(v)));

  function aoPressionar(e: PointerEvent) {
    if (travado) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    arrastando = true;
    y0 = e.clientY;
    v0 = valor;
  }
  function aoMover(e: PointerEvent) {
    if (!arrastando) return;
    aoMudar(limitar(v0 + ((y0 - e.clientY) / PASSO_PX) * (max - min)));
  }
  function aoSoltar() {
    arrastando = false;
  }
  function aoTeclar(e: KeyboardEvent) {
    if (travado) return;
    const passo = Math.max(1, Math.round((max - min) / 20));
    if (e.key === "ArrowUp" || e.key === "ArrowRight") aoMudar(limitar(valor + passo));
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") aoMudar(limitar(valor - passo));
    else return;
    e.preventDefault();
  }
</script>

<div class="knob" class:ativo={arrastando} class:travado>
  <div
    class="botao"
    role="slider"
    tabindex="0"
    aria-label={rotulo}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={valor}
    aria-disabled={travado}
    onpointerdown={aoPressionar}
    onpointermove={aoMover}
    onpointerup={aoSoltar}
    onpointercancel={aoSoltar}
    ondblclick={() => !travado && aoMudar(padrao)}
    onkeydown={aoTeclar}
  >
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path class="trilho" d={trilho} />
      {#if preenchido}<path class="valor-arco" d={preenchido} />{/if}
      <line class="ponteiro" x1="24" y1="24" x2={ponteiro.split(" ")[0]} y2={ponteiro.split(" ")[1]} />
    </svg>
    <span class="numero">{formato(valor)}</span>
  </div>
  <span class="rotulo">{rotulo}</span>
</div>

<style>
  .knob {
    display: grid;
    justify-items: center;
    gap: 2px;
    min-width: 0;
  }
  .botao {
    position: relative;
    width: 100%;
    max-width: 56px;
    aspect-ratio: 1;
    cursor: ns-resize;
    touch-action: none; /* o arrasto vertical é do botão: não rola a tela nem troca de aba */
    user-select: none;
    -webkit-user-select: none;
    border-radius: 50%;
    outline: none;
  }
  .travado .botao {
    touch-action: auto;
    cursor: default;
  }
  .travado {
    opacity: 0.5;
  }
  .botao:focus-visible {
    box-shadow: 0 0 0 2px var(--color-primary);
  }
  svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .trilho,
  .valor-arco {
    fill: none;
    stroke-width: 4;
    stroke-linecap: round;
  }
  .trilho {
    stroke: var(--surface-bg);
  }
  .valor-arco {
    stroke: var(--color-primary);
  }
  .ponteiro {
    stroke: var(--color-text, currentColor);
    stroke-width: 2.5;
    stroke-linecap: round;
    opacity: 0.85;
  }
  .ativo .valor-arco {
    filter: brightness(1.15);
  }
  .numero {
    position: absolute;
    inset: auto 0 2px 0;
    text-align: center;
    font-size: 0.62rem;
    font-weight: 800;
    pointer-events: none;
    opacity: 0.9;
  }
  .rotulo {
    font-size: var(--font-size-xs, 0.7rem);
    font-weight: 700;
    opacity: 0.75;
    white-space: nowrap;
  }
</style>
