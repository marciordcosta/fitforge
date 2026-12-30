import { supabase } from "../supabase";
import { auth } from "../auth.svelte";
import { comCache, invalidarNamespace } from "../offline/cache.svelte";

/** Camada de dados da aba Música (tabelas musica_*, ver migração 0079). Leituras com cópia guardada no
 * aparelho (namespace "musica"); toda gravação apaga essa cópia pra próxima leitura vir certa. */

export interface MusicaExercicio {
  id: string;
  nome: string;
  compasso_num: number;
  compasso_den: number;
}

export interface MusicaSerie {
  serie: number;
  bpm: number;
  duracao_seg: number;
}

export interface MusicaRotinaExercicio {
  id: string;
  exercicio_id: string;
  descanso_seg: number | null;
  observacao: string | null;
  ordem: number;
  exercicio: MusicaExercicio;
  series: MusicaSerie[];
}

export interface MusicaRotina {
  id: string;
  nome: string;
  ordem: number;
  exercicios: MusicaRotinaExercicio[];
}

/** Item de rotina na hora de salvar (o editor monta isso). */
export interface ItemRotinaMusica {
  /** Nulo = exercício novo (nasce junto com a rotina). */
  exercicio_id: string | null;
  nome: string;
  descanso_seg: number | null;
  observacao: string | null;
  series: { bpm: number; duracao_seg: number }[];
}

export const DESCANSO_PADRAO_SEG = 60;
export const BPM_PADRAO_SERIE = 60;
export const DURACAO_PADRAO_SERIE_SEG = 300;

function uid(): string {
  const id = auth.user?.id;
  if (!id) throw new Error("Usuário não autenticado.");
  return id;
}

const SELECT_ROTINA = `id, nome, ordem, exercicios:musica_rotina_exercicios(id, exercicio_id, descanso_seg, observacao, ordem,
  exercicio:musica_exercicios(id, nome, compasso_num, compasso_den), series:musica_rotina_series(serie, bpm, duracao_seg))`;

function ordenar(r: MusicaRotina): void {
  r.exercicios.sort((a, b) => a.ordem - b.ordem);
  for (const e of r.exercicios) e.series.sort((a, b) => a.serie - b.serie);
}

export async function listMusicaRotinas(): Promise<MusicaRotina[]> {
  return comCache("musica:listRotinas", async () => {
    const { data, error } = await supabase.from("musica_rotinas").select(SELECT_ROTINA).order("ordem", { ascending: true });
    if (error) throw error;
    const rotinas = (data ?? []) as unknown as MusicaRotina[];
    rotinas.forEach(ordenar);
    return rotinas;
  });
}

export async function getMusicaRotina(id: string): Promise<MusicaRotina | null> {
  const lista = await listMusicaRotinas();
  const achada = lista.find((r) => r.id === id);
  if (achada) return achada;
  const { data, error } = await supabase.from("musica_rotinas").select(SELECT_ROTINA).eq("id", id).maybeSingle();
  if (error) throw error;
  const r = data as unknown as MusicaRotina | null;
  if (r) ordenar(r);
  return r;
}

/** Cria (id nulo) ou atualiza uma rotina inteira: nome + exercícios + séries. Na atualização os exercícios/séries
 * antigos são trocados pelos novos (o histórico guarda o exercício, não o item da rotina, então nada se perde). */
export async function salvarMusicaRotina(id: string | null, nome: string, itens: ItemRotinaMusica[]): Promise<string> {
  const user = uid();
  let rotinaId = id;
  if (rotinaId) {
    const { error } = await supabase.from("musica_rotinas").update({ nome: nome.trim() }).eq("id", rotinaId);
    if (error) throw error;
    const { error: e2 } = await supabase.from("musica_rotina_exercicios").delete().eq("rotina_id", rotinaId);
    if (e2) throw e2;
  } else {
    const { count } = await supabase.from("musica_rotinas").select("id", { count: "exact", head: true });
    const { data, error } = await supabase
      .from("musica_rotinas")
      .insert({ user_id: user, nome: nome.trim(), ordem: count ?? 0 })
      .select("id")
      .single();
    if (error) throw error;
    rotinaId = data.id as string;
  }

  if (itens.length) {
    // Os exercícios são "avulsos": vivem dentro da rotina. Novos ganham um id aqui; os que já existiam só têm o nome
    // atualizado (o compasso e o histórico ficam como estavam).
    const exercicioIds = itens.map((it) => it.exercicio_id ?? crypto.randomUUID());
    const { error: eEx } = await supabase
      .from("musica_exercicios")
      .upsert(itens.map((it, i) => ({ id: exercicioIds[i], user_id: user, nome: it.nome.trim() })), { onConflict: "id" });
    if (eEx) throw eEx;
    const linhas = itens.map((it, i) => ({
      id: crypto.randomUUID(),
      user_id: user,
      rotina_id: rotinaId,
      exercicio_id: exercicioIds[i],
      descanso_seg: it.descanso_seg,
      observacao: it.observacao,
      ordem: i,
    }));
    const { error } = await supabase.from("musica_rotina_exercicios").insert(linhas);
    if (error) throw error;
    const series = itens.flatMap((it, i) =>
      it.series.map((s, j) => ({
        user_id: user,
        rotina_exercicio_id: linhas[i].id,
        serie: j + 1,
        bpm: s.bpm,
        duracao_seg: s.duracao_seg,
      })),
    );
    if (series.length) {
      const { error: e3 } = await supabase.from("musica_rotina_series").insert(series);
      if (e3) throw e3;
    }
  }
  await invalidarNamespace("musica");
  return rotinaId as string;
}

export async function excluirMusicaRotina(id: string): Promise<void> {
  const { error } = await supabase.from("musica_rotinas").delete().eq("id", id);
  if (error) throw error;
  await invalidarNamespace("musica");
}

/** Guarda o compasso do exercício: na próxima sessão ele já abre com o da última. */
export async function salvarCompassoMusicaExercicio(exercicioId: string, num: number, den: number): Promise<void> {
  const { error } = await supabase.from("musica_exercicios").update({ compasso_num: num, compasso_den: den }).eq("id", exercicioId);
  if (error) throw error;
  await invalidarNamespace("musica");
}

export interface RegistroSerieMusica {
  rotina_id: string | null;
  exercicio_id: string;
  data: string;
  serie: number;
  bpm_max: number | null;
  duracao_seg: number | null;
  ordem: number;
}

/** Grava (ou regrava, se a série do dia já existia) o que foi feito de fato numa série — mesmo incompleta. */
export async function salvarRegistroSerieMusica(r: RegistroSerieMusica): Promise<void> {
  const { error } = await supabase
    .from("musica_registros")
    .upsert({ ...r, user_id: uid() }, { onConflict: "user_id,rotina_id,exercicio_id,data,serie" });
  if (error) throw error;
}

export interface UltimoRegistroMusica {
  data: string;
  bpmMax: number | null;
  duracaoSeg: number;
}

/** Última sessão de cada exercício: o BPM mais alto e o tempo total daquele dia — "onde parei". */
export async function getUltimosRegistrosMusica(exercicioIds: string[]): Promise<Map<string, UltimoRegistroMusica>> {
  const mapa = new Map<string, UltimoRegistroMusica>();
  if (!exercicioIds.length) return mapa;
  const { data, error } = await supabase
    .from("musica_registros")
    .select("exercicio_id, data, bpm_max, duracao_seg")
    .in("exercicio_id", exercicioIds)
    .order("data", { ascending: false })
    .limit(600);
  if (error) throw error;
  for (const r of (data ?? []) as { exercicio_id: string; data: string; bpm_max: number | null; duracao_seg: number | null }[]) {
    const atual = mapa.get(r.exercicio_id);
    if (!atual) {
      mapa.set(r.exercicio_id, { data: r.data, bpmMax: r.bpm_max, duracaoSeg: r.duracao_seg ?? 0 });
    } else if (atual.data === r.data) {
      atual.bpmMax = Math.max(atual.bpmMax ?? 0, r.bpm_max ?? 0) || null;
      atual.duracaoSeg += r.duracao_seg ?? 0;
    }
  }
  return mapa;
}

/** Exercício criado na hora, durante a sessão ao vivo (fica só nos registros; não entra na rotina salva). */
export async function criarMusicaExercicioAvulso(nome: string): Promise<MusicaExercicio> {
  const { data, error } = await supabase
    .from("musica_exercicios")
    .insert({ user_id: uid(), nome: nome.trim() })
    .select("id, nome, compasso_num, compasso_den")
    .single();
  if (error) throw error;
  return data as MusicaExercicio;
}

/** Descartar a sessão: apaga o que ela registrou hoje desses exercícios nessa rotina. */
export async function excluirRegistrosSessaoMusica(rotinaId: string, data: string, exercicioIds: string[]): Promise<void> {
  if (!exercicioIds.length) return;
  const { error } = await supabase
    .from("musica_registros")
    .delete()
    .eq("rotina_id", rotinaId)
    .eq("data", data)
    .in("exercicio_id", exercicioIds);
  if (error) throw error;
}

/** Base do Improviso salva (migração 0080): o json guarda tudo o que a tela tem (acordes, levada, sons, mix...). */
export interface MusicaBaseImproviso {
  id: string;
  nome: string;
  dados: unknown;
  updated_at: string;
}

export async function listMusicaBasesImproviso(): Promise<MusicaBaseImproviso[]> {
  return comCache("musica:listBasesImproviso", async () => {
    const { data, error } = await supabase.from("musica_improviso_bases").select("id, nome, dados, updated_at").order("updated_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as MusicaBaseImproviso[];
  });
}

/** Cria (id nulo) ou sobrescreve uma base. */
/** Grava a base e devolve o id (o do projeto novo, quando não havia id). */
export async function salvarMusicaBaseImproviso(id: string | null, nome: string, dados: unknown): Promise<string> {
  let novoId = id ?? "";
  if (id) {
    const { error } = await supabase.from("musica_improviso_bases").update({ nome: nome.trim(), dados, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("musica_improviso_bases").insert({ user_id: uid(), nome: nome.trim(), dados }).select("id").single();
    if (error) throw error;
    novoId = data.id as string;
  }
  await invalidarNamespace("musica");
  return novoId;
}

export async function excluirMusicaBaseImproviso(id: string): Promise<void> {
  const { error } = await supabase.from("musica_improviso_bases").delete().eq("id", id);
  if (error) throw error;
  await invalidarNamespace("musica");
}
