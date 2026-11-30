<script lang="ts">
  import { router } from "../../lib/router.svelte";
  import Rotinas from "./Rotinas.svelte";

  const segmentos = $derived(
    router.path.replace(/^\/treino\/?/, "").split("/").filter(Boolean),
  );
</script>

{#if segmentos.length === 0}
  <Rotinas />
{:else if segmentos[0] === "rotina" && segmentos[1] === "nova"}
  {#await import("./RotinaEditor.svelte") then { default: RotinaEditor }}
    <RotinaEditor treinoId={null} />
  {/await}
{:else if segmentos[0] === "rotina" && segmentos[1] && segmentos[2] === "ver"}
  {#await import("./RotinaVisualizar.svelte") then { default: RotinaVisualizar }}
    <RotinaVisualizar treinoId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "rotina" && segmentos[1]}
  {#await import("./RotinaEditor.svelte") then { default: RotinaEditor }}
    <RotinaEditor treinoId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "log" && segmentos[1] && segmentos[2]}
  {#await import("./TreinoLog.svelte") then { default: TreinoLog }}
    <TreinoLog treinoId={segmentos[1]} data={segmentos[2]} />
  {/await}
{:else if segmentos[0] === "log" && segmentos[1]}
  {#await import("./TreinoLog.svelte") then { default: TreinoLog }}
    <TreinoLog treinoId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "exercicios" && segmentos[1] === "novo" && segmentos[2] === "voltar"}
  {#await import("./ExercicioForm.svelte") then { default: ExercicioForm }}
    <ExercicioForm voltarAoSalvar={true} />
  {/await}
{:else if segmentos[0] === "exercicios" && segmentos[1] === "novo"}
  {#await import("./ExercicioForm.svelte") then { default: ExercicioForm }}
    <ExercicioForm />
  {/await}
{:else if segmentos[0] === "exercicios" && segmentos[1]}
  {#await import("./ExercicioDetalhe.svelte") then { default: ExercicioDetalhe }}
    <ExercicioDetalhe exercicioId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "exercicios"}
  {#await import("./Exercicios.svelte") then { default: Exercicios }}
    <Exercicios />
  {/await}
{:else if segmentos[0] === "movimentos" && segmentos[1] === "novo"}
  {#await import("./MovimentoForm.svelte") then { default: MovimentoForm }}
    <MovimentoForm />
  {/await}
{:else if segmentos[0] === "movimentos" && segmentos[1]}
  {#await import("./MovimentoDetalhe.svelte") then { default: MovimentoDetalhe }}
    <MovimentoDetalhe padraoId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "movimentos"}
  {#await import("./Movimentos.svelte") then { default: Movimentos }}
    <Movimentos />
  {/await}
{:else if segmentos[0] === "musculos" && segmentos[1] === "novo"}
  {#await import("./MusculoForm.svelte") then { default: MusculoForm }}
    <MusculoForm />
  {/await}
{:else if segmentos[0] === "musculos" && segmentos[1]}
  {#await import("./MusculoDetalhe.svelte") then { default: MusculoDetalhe }}
    <MusculoDetalhe musculoId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "musculos"}
  {#await import("./Musculos.svelte") then { default: Musculos }}
    <Musculos />
  {/await}
{:else if segmentos[0] === "agrupamentos" && segmentos[1] === "novo"}
  {#await import("./AgrupamentoMuscularForm.svelte") then { default: AgrupamentoMuscularForm }}
    <AgrupamentoMuscularForm />
  {/await}
{:else if segmentos[0] === "agrupamentos" && segmentos[1]}
  {#await import("./AgrupamentoMuscularDetalhe.svelte") then { default: AgrupamentoMuscularDetalhe }}
    <AgrupamentoMuscularDetalhe agrupamentoId={segmentos[1]} />
  {/await}
{:else if segmentos[0] === "agrupamentos"}
  {#await import("./AgrupamentosMusculares.svelte") then { default: AgrupamentosMusculares }}
    <AgrupamentosMusculares />
  {/await}
{:else if segmentos[0] === "distribuicao"}
  {#await import("./DistribuicaoMusculos.svelte") then { default: DistribuicaoMusculos }}
    <DistribuicaoMusculos />
  {/await}
{:else if segmentos[0] === "parametrizacao"}
  {#await import("./DistribuicaoParametrizacao.svelte") then { default: DistribuicaoParametrizacao }}
    <DistribuicaoParametrizacao />
  {/await}
{:else if segmentos[0] === "avulso"}
  {#await import("./TreinoAvulso.svelte") then { default: TreinoAvulso }}
    <TreinoAvulso />
  {/await}
{:else if segmentos[0] === "historico" && segmentos[1] === "avulso" && segmentos[2]}
  {#await import("./HistoricoDia.svelte") then { default: HistoricoDia }}
    <HistoricoDia treinoId={null} data={segmentos[2]} destaqueExercicioId={segmentos[3] ?? null} />
  {/await}
{:else if segmentos[0] === "historico" && segmentos[1] && segmentos[2]}
  {#await import("./HistoricoDia.svelte") then { default: HistoricoDia }}
    <HistoricoDia treinoId={segmentos[1]} data={segmentos[2]} destaqueExercicioId={segmentos[3] ?? null} />
  {/await}
{:else if segmentos[0] === "historico"}
  {#await import("./HistoricoCalendario.svelte") then { default: HistoricoCalendario }}
    <HistoricoCalendario />
  {/await}
{:else}
  <Rotinas />
{/if}
