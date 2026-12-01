import { cacheInvalidacao } from "./offline/cache.svelte";
import { listExercicios } from "./treinoApi";

/** Foto (caminho no bucket) de cada exercício, buscada uma vez do catálogo (já guardado no aparelho) e mantida
 * em memória — pras telas de rotina e treino ao vivo, que só têm o id do exercício, mostrarem a foto sem
 * carregar nada a mais. Reativo: quando o catálogo muda (foto trocada/removida), atualiza sozinho. */
const caminhos = $state<Record<string, string | null>>({});
let carregando = false;
/** Só passa a buscar quando algum círculo pede a foto (telas já logadas) — nunca no carregamento do app. */
let pedido = false;

async function carregar(): Promise<void> {
  if (carregando) return;
  carregando = true;
  try {
    const lista = await listExercicios();
    for (const ex of lista) caminhos[ex.id] = ex.imagem_path ?? null;
  } catch {
    // informativo: sem a foto o círculo mostra as iniciais
  } finally {
    carregando = false;
  }
}

$effect.root(() => {
  $effect(() => {
    // Relê quando o namespace do treino muda (ex: foto nova).
    cacheInvalidacao.versao("treino");
    if (pedido) void carregar();
  });
});

/** Caminho da foto desse exercício (null = sem foto ou ainda não carregou). */
export function imagemDoExercicio(exercicioId: string): string | null {
  if (!pedido) {
    pedido = true;
    void carregar();
  }
  return caminhos[exercicioId] ?? null;
}
