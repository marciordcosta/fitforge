/** Ação Svelte: no computador o mouse também arrasta uma faixa com rolagem horizontal (no celular o toque já rola
 * sozinho). Durante o arrasto o "prender no item" (scroll-snap) é desligado e volta ao soltar; um arrasto não conta como
 * clique no que estiver embaixo do cursor. Uso: `<div use:arrastarComMouse>` num elemento com `overflow-x: auto`. */
export function arrastarComMouse(el: HTMLElement) {
  let inicioX = 0;
  let inicioScroll = 0;
  let arrastando = false;
  let moveu = false;

  function aoPressionar(e: PointerEvent) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    arrastando = true;
    moveu = false;
    inicioX = e.clientX;
    inicioScroll = el.scrollLeft;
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
  }
  function aoSoltar() {
    if (!arrastando) return;
    arrastando = false;
    el.style.scrollSnapType = "";
    el.style.cursor = "";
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
      el.removeEventListener("pointerdown", aoPressionar);
      window.removeEventListener("pointermove", aoMover);
      window.removeEventListener("pointerup", aoSoltar);
      window.removeEventListener("pointercancel", aoSoltar);
      el.removeEventListener("click", aoClicar, true);
    },
  };
}
