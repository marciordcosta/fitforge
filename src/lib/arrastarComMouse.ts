/** Ação Svelte: no computador o mouse também arrasta uma faixa com rolagem horizontal (no celular o toque já rola
 * sozinho). Durante o arrasto o "prender no item" (scroll-snap) é desligado e volta ao soltar; um arrasto não conta como
 * clique no que estiver embaixo do cursor. Uso: `<div use:arrastarComMouse>` num elemento com `overflow-x: auto`. */
export function arrastarComMouse(el: HTMLElement) {
  let inicioX = 0;
  let inicioScroll = 0;
  let arrastando = false;
  let moveu = false;
  let ultimoX = 0;
  let ultimoT = 0;
  let velocidade = 0; // px/ms, positivo = arrastando pra direita
  let temporizador: ReturnType<typeof setTimeout> | null = null;

  function aoPressionar(e: PointerEvent) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    if (temporizador) {
      clearTimeout(temporizador);
      temporizador = null;
      el.style.scrollBehavior = "";
    }
    arrastando = true;
    moveu = false;
    inicioX = e.clientX;
    inicioScroll = el.scrollLeft;
    ultimoX = e.clientX;
    ultimoT = performance.now();
    velocidade = 0;
  }
  function aoMover(e: PointerEvent) {
    if (!arrastando) return;
    const dx = e.clientX - inicioX;
    if (!moveu && Math.abs(dx) < 5) return;
    if (!moveu) {
      moveu = true;
      el.style.scrollSnapType = "none";
      el.style.cursor = "grabbing";
    }
    el.scrollLeft = inicioScroll - dx;
    const agora = performance.now();
    if (agora > ultimoT) velocidade = (e.clientX - ultimoX) / (agora - ultimoT);
    ultimoX = e.clientX;
    ultimoT = agora;
  }
  /** Ao soltar: desliza suave (com um pouco da velocidade do arrasto) até o item mais próximo e só então religa o
   * "prender no item" — sem o tranco de voltar de uma vez. */
  function aoSoltar() {
    if (!arrastando) return;
    arrastando = false;
    el.style.cursor = "";
    if (!moveu) {
      el.style.scrollSnapType = "";
      return;
    }
    // Se o mouse parou antes de soltar, não há embalo.
    const embalo = performance.now() - ultimoT < 80 ? velocidade : 0;
    const projetado = el.scrollLeft - embalo * 160;
    const base = el.getBoundingClientRect().left;
    let alvo = el.scrollLeft;
    let menor = Infinity;
    for (const filho of Array.from(el.children) as HTMLElement[]) {
      const pos = filho.getBoundingClientRect().left - base + el.scrollLeft;
      const d = Math.abs(pos - projetado);
      if (d < menor) {
        menor = d;
        alvo = pos;
      }
    }
    alvo = Math.max(0, Math.min(alvo, el.scrollWidth - el.clientWidth));
    el.style.scrollBehavior = "smooth";
    el.scrollTo({ left: alvo });
    temporizador = setTimeout(() => {
      el.style.scrollBehavior = "";
      el.style.scrollSnapType = "";
      temporizador = null;
    }, 450);
  }
  function aoClicar(e: MouseEvent) {
    if (moveu) {
      e.stopPropagation();
      e.preventDefault();
      moveu = false;
    }
  }
  el.addEventListener("pointerdown", aoPressionar);
  window.addEventListener("pointermove", aoMover);
  window.addEventListener("pointerup", aoSoltar);
  window.addEventListener("pointercancel", aoSoltar);
  el.addEventListener("click", aoClicar, true);
  return {
    destroy() {
      if (temporizador) clearTimeout(temporizador);
      el.removeEventListener("pointerdown", aoPressionar);
      window.removeEventListener("pointermove", aoMover);
      window.removeEventListener("pointerup", aoSoltar);
      window.removeEventListener("pointercancel", aoSoltar);
      el.removeEventListener("click", aoClicar, true);
    },
  };
}
