/** As telas secundárias de Treino e Dieta carregam sob demanda (o pacote inicial fica menor e o app abre mais rápido).
 * Depois que o app abriu e a CPU está ociosa, baixa todas em segundo plano — já estão no cache do service worker,
 * então abrir qualquer tela depois disso é imediato (sem o instante em branco do carregamento). */
export function precarregarTelas(): void {
  const carregar = () => {
    const imports: (() => Promise<unknown>)[] = [
      () => import("../routes/treino/RotinaVisualizar.svelte"),
      () => import("../routes/treino/RotinaEditor.svelte"),
      () => import("../routes/treino/TreinoLog.svelte"),
      () => import("../routes/treino/Exercicios.svelte"),
      () => import("../routes/treino/ExercicioDetalhe.svelte"),
      () => import("../routes/treino/ExercicioForm.svelte"),
      () => import("../routes/treino/Movimentos.svelte"),
      () => import("../routes/treino/MovimentoDetalhe.svelte"),
      () => import("../routes/treino/MovimentoForm.svelte"),
      () => import("../routes/treino/Musculos.svelte"),
      () => import("../routes/treino/MusculoDetalhe.svelte"),
      () => import("../routes/treino/MusculoForm.svelte"),
      () => import("../routes/treino/AgrupamentosMusculares.svelte"),
      () => import("../routes/treino/AgrupamentoMuscularDetalhe.svelte"),
      () => import("../routes/treino/AgrupamentoMuscularForm.svelte"),
      () => import("../routes/treino/DistribuicaoMusculos.svelte"),
      () => import("../routes/treino/DistribuicaoParametrizacao.svelte"),
      () => import("../routes/treino/TreinoAvulso.svelte"),
      () => import("../routes/treino/HistoricoCalendario.svelte"),
      () => import("../routes/treino/HistoricoDia.svelte"),
      () => import("../routes/musica/Metronomo.svelte"),
      () => import("../routes/musica/MusicaRotinas.svelte"),
      () => import("../routes/musica/MusicaRotinaEditor.svelte"),
      () => import("../routes/musica/MusicaAoVivo.svelte"),
      () => import("../routes/dieta/DietaRefeicaoVisualizar.svelte"),
      () => import("../routes/dieta/DietaAlimentos.svelte"),
      () => import("../routes/dieta/DietaItemForm.svelte"),
      () => import("../routes/dieta/DietaReceitaForm.svelte"),
      () => import("../routes/dieta/DietaReceitas.svelte"),
      () => import("../routes/dieta/DietaReceitaVisualizar.svelte"),
      () => import("../routes/dieta/DietaRefeicoesGerenciar.svelte"),
      () => import("../routes/dieta/DietaRefeicaoMetaEditar.svelte"),
      () => import("../routes/dieta/DietaParametrizacao.svelte"),
    ];
    // Uma por vez, devolvendo o controle entre elas, pra não travar a primeira interação.
    let i = 0;
    const proxima = () => {
      if (i >= imports.length) return;
      void imports[i++]().catch(() => {}).finally(() => setTimeout(proxima, 0));
    };
    proxima();
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(carregar, { timeout: 4000 });
  else setTimeout(carregar, 2000);
}
