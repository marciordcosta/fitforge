import {
  lerFadigaAtiva,
  gravarFadigaAtiva,
  lerPausaReiniciarSemanas,
  gravarPausaReiniciarSemanas,
  lerJanelaProgressaoSemanas,
  gravarJanelaProgressaoSemanas,
  lerDiaInicialSemana,
  gravarDiaInicialSemana,
} from "./treinoProgressaoPrefs";
import { supabase } from "./supabase";
import { auth } from "./auth.svelte";
import { hojeISO, parseISODate, toISODate } from "./dates";
import { comCache, compartilharEmAndamento, invalidarNamespace, atualizarCache } from "./offline/cache.svelte";
import { getDb } from "./offline/db";

/** Leituras por exercício (último registro, recordes, observações) reaproveitadas por 10 minutos
 * na memória: trocar/adicionar exercício no treino ao vivo não refaz a mesma consulta. Qualquer
 * gravação do app esvazia isso na hora (ver supabase.ts), então não mostra dado de antes de uma
 * escrita. */
const TTL_TREINO_MS = 600_000;
import { enfileirar, registrarOperacao } from "./offline/queue.svelte";
import { conectividade } from "./offline/connectivity.svelte";

export const PESOS_CONTRIBUICAO_PRESET = [1, 0.75, 0.5, 0.25] as const;

export type Papel = "primario" | "secundario";
export type HistoricoFonte = "ultimo_exercicio" | "ultima_rotina";

export interface AgrupamentoMuscular {
  id: string;
  nome: string;
  ordem: number;
}

export interface Musculo {
  id: string;
  nome: string;
  agrupamento_id: string | null;
  agrupamento?: AgrupamentoMuscular | null;
  ordem: number;
  /** Override desse músculo pro mínimo de séries semanais (Manutenção) da classificação de
   * volume — null = usa o mínimo global de Parametrização. Ver classificarVolumeSemanal. */
  series_maximas: number | null;
  series_minimas: number | null;
}

export interface PadraoMovimento {
  id: string;
  nome: string;
  cor_fundo: string | null;
  cor_fonte: string | null;
  ordem: number;
}

export interface ExercicioMusculo {
  musculo_id: string;
  papel: Papel;
  peso_contribuicao: number;
  musculo?: Musculo;
}

export interface Exercicio {
  id: string;
  padrao_id: string | null;
  nome: string;
  descanso_padrao_seg: number | null;
  ordem: number;
  /** Caminho da foto da máquina no bucket público "exercicios" (null = sem foto). */
  imagem_path?: string | null;
  padrao?: PadraoMovimento | null;
  musculos: ExercicioMusculo[];
}

/** Nomes com 2+ palavras abreviam cada uma (ex: "Deltoide Anterior" -> "Delt. Ant."), pra caber em espaços estreitos. */
export function abreviarMusculo(nome: string): string {
  const partes = nome.split(" ");
  if (partes.length < 2) return nome;
  return partes.map((p) => (p.length > 4 ? `${p.slice(0, 4)}.` : p)).join(" ");
}

/**
 * % de trabalho real de cada músculo do exercício — o próprio peso_contribuicao configurado na
 * edição (0 a 1), sem renormalizar pra somar 100%. Um supino que só afeta peito mostra 100%
 * mesmo sozinho; um que divide entre peito/ombro/tríceps mostra o peso de cada um igual foi
 * digitado (ex: 100/50/50), não uma fatia proporcional entre os três.
 */
export function distribuicaoMusculosExercicio(ex: Exercicio): { musculo_id: string; nome: string; pct: number }[] {
  return ex.musculos
    .map((m) => ({ musculo_id: m.musculo_id, nome: m.musculo?.nome ?? "", pct: m.peso_contribuicao * 100 }))
    .sort((a, b) => b.pct - a.pct);
}

export interface Treino {
  id: string;
  nome_treino: string;
  dia_semana: number | null;
  ordem: number;
  /** Marca de reset manual da contagem de "registros" no rodapé do card — só conta sessões feitas
   * DEPOIS dessa data. Não muda sozinha ao editar a rotina; só via zerarRegistrosRotina, a partir
   * de Parametrização. */
  registros_zerados_em: string;
}

/** 0=domingo..6=sábado, mesma convenção de Date.getDay(). */
export const DIAS_SEMANA_ABREV = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
export const DIAS_SEMANA_COMPLETO = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

/** "Hoje"/"Amanhã"/"Ontem" quando o dia da semana cai perto de hoje, senão o nome do dia por
 * extenso — troca só o TEXTO mostrado nos cards de rotina, nunca a configuração/agendamento em
 * si (o dia_semana salvo continua o mesmo). */
export function labelDiaSemanaRelativo(diaSemana: number): string {
  const hoje = new Date().getDay();
  const delta = (diaSemana - hoje + 7) % 7;
  if (delta === 0) return "Hoje";
  if (delta === 1) return "Amanhã";
  if (delta === 6) return "Ontem";
  return DIAS_SEMANA_COMPLETO[diaSemana];
}

export interface SerieAlvo {
  id: string;
  serie: number;
  peso_alvo: number | null;
  rep_min: number | null;
  rep_max: number | null;
}

export interface TreinoExercicio {
  id: string;
  treino_id: string;
  exercicio_id: string;
  descanso_seg: number | null;
  ordem: number;
  exercicio?: Exercicio;
  series: SerieAlvo[];
}

export interface TreinoRegistro {
  id: string;
  treino_id: string;
  exercicio_id: string;
  data: string;
  serie: number;
  peso: number | null;
  repeticoes: number | null;
}

function uid(): string {
  const id = auth.user?.id;
  if (!id) throw new Error("Usuário não autenticado.");
  return id;
}

/** Remove acentos ("á" -> "a", "ç" -> "c" etc.) pra busca não depender de digitar acento certo. */
function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Busca "AND de termos": cada palavra digitada precisa aparecer em algum lugar do texto, em qualquer ordem — sem diferenciar maiúscula/minúscula nem acento. */
export function correspondeBusca(texto: string, busca: string): boolean {
  const termos = semAcento(busca.trim().toLowerCase()).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const textoLower = semAcento(texto.toLowerCase());
  return termos.every((t) => textoLower.includes(t));
}

/** Texto combinado (nome + padrão de movimento + músculos) usado pra busca de exercício cobrir tudo, não só o nome. */
export function textoBuscavelExercicio(ex: Exercicio): string {
  const musculos = ex.musculos.map((m) => m.musculo?.nome ?? "").join(" ");
  return [ex.nome, ex.padrao?.nome ?? "", musculos].join(" ");
}

// ---------------- Agrupamentos Musculares ----------------
// Catálogo próprio de "grupo de exibição" pra músculos subdivididos (ex: Ombro
// Anterior/Lateral/Posterior todos no agrupamento "Ombro") — usado futuramente
// pra somar totais por grupo. Referenciado por musculos.agrupamento_id.

export async function listAgrupamentosMusculares(): Promise<AgrupamentoMuscular[]> {
  return comCache("treino:listAgrupamentos", async () => {
    const { data, error } = await supabase
      .from("agrupamentos_musculares")
      .select("id, nome, ordem")
      .order("ordem", { ascending: true });
    if (error) throw error;
    return data ?? [];
  });
}

export async function findOrCreateAgrupamentoMuscular(nome: string): Promise<AgrupamentoMuscular> {
  const nomeTrim = nome.trim();
  const { data: existente } = await supabase
    .from("agrupamentos_musculares")
    .select("id, nome, ordem")
    .eq("user_id", uid())
    .ilike("nome", nomeTrim)
    .maybeSingle();
  if (existente) return existente;

  const { data, error } = await supabase
    .from("agrupamentos_musculares")
    .insert({ user_id: uid(), nome: nomeTrim, ordem: 0 })
    .select("id, nome, ordem")
    .single();
  if (error) throw error;
  return data;
}

export async function getAgrupamentoMuscular(id: string): Promise<AgrupamentoMuscular | null> {
  const { data, error } = await supabase
    .from("agrupamentos_musculares")
    .select("id, nome, ordem")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateAgrupamentoMuscular(id: string, nome: string): Promise<void> {
  const { error } = await supabase.from("agrupamentos_musculares").update({ nome: nome.trim() }).eq("id", id);
  if (error) throw error;
}

export async function deleteAgrupamentoMuscular(id: string): Promise<void> {
  const { error } = await supabase.from("agrupamentos_musculares").delete().eq("id", id);
  if (error) throw error;
}

// ---------------- Músculos ----------------

const MUSCULO_SELECT = "id, nome, agrupamento_id, ordem, series_minimas, series_maximas, agrupamento:agrupamentos_musculares(id, nome, ordem)";

export async function listMusculos(): Promise<Musculo[]> {
  return comCache("treino:listMusculos", async () => {
    const { data, error } = await supabase
      .from("musculos")
      .select(MUSCULO_SELECT)
      .order("ordem", { ascending: true });
    if (error) throw error;
    return (data ?? []) as unknown as Musculo[];
  });
}

/**
 * Busca um músculo pelo nome ou cria um novo. `agrupamentoId` só é usado na criação (nunca
 * sobrescreve o agrupamento de um músculo já existente que só está sendo referenciado por nome).
 */
export async function findOrCreateMusculo(nome: string, agrupamentoId?: string | null): Promise<Musculo> {
  const nomeTrim = nome.trim();
  const { data: existente } = await supabase
    .from("musculos")
    .select(MUSCULO_SELECT)
    .eq("user_id", uid())
    .ilike("nome", nomeTrim)
    .maybeSingle();
  if (existente) return existente as unknown as Musculo;

  const { data, error } = await supabase
    .from("musculos")
    .insert({ user_id: uid(), nome: nomeTrim, agrupamento_id: agrupamentoId || null, ordem: 0 })
    .select(MUSCULO_SELECT)
    .single();
  if (error) throw error;
  return data as unknown as Musculo;
}

export async function getMusculo(id: string): Promise<Musculo | null> {
  const { data, error } = await supabase.from("musculos").select(MUSCULO_SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as unknown as Musculo | null;
}

export async function updateMusculo(
  id: string,
  nome: string,
  agrupamentoId: string | null,
  seriesMinimas: number | null = null,
  seriesMaximas: number | null = null,
): Promise<void> {
  const { error } = await supabase
    .from("musculos")
    .update({ nome: nome.trim(), agrupamento_id: agrupamentoId || null, series_minimas: seriesMinimas, series_maximas: seriesMaximas })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteMusculo(id: string): Promise<void> {
  const { error } = await supabase.from("musculos").delete().eq("id", id);
  if (error) throw error;
}

// ---------------- Padrões de movimento ----------------

export async function listPadroesMovimento(): Promise<PadraoMovimento[]> {
  return comCache("treino:listPadroes", async () => {
    const { data, error } = await supabase
      .from("padroes_movimento")
      .select("id, nome, cor_fundo, cor_fonte, ordem")
      .order("ordem", { ascending: true });
    if (error) throw error;
    return data ?? [];
  });
}

export async function findOrCreatePadraoMovimento(nome: string): Promise<PadraoMovimento> {
  const nomeTrim = nome.trim();
  const { data: existente } = await supabase
    .from("padroes_movimento")
    .select("id, nome, cor_fundo, cor_fonte, ordem")
    .eq("user_id", uid())
    .ilike("nome", nomeTrim)
    .maybeSingle();
  if (existente) return existente;

  const { data, error } = await supabase
    .from("padroes_movimento")
    .insert({ user_id: uid(), nome: nomeTrim, ordem: 0 })
    .select("id, nome, cor_fundo, cor_fonte, ordem")
    .single();
  if (error) throw error;
  return data;
}

export interface PadraoMovimentoComMusculos extends PadraoMovimento {
  musculos: Musculo[];
}

const PADRAO_COM_MUSCULOS_SELECT = `id, nome, cor_fundo, cor_fonte, ordem, musculos:padrao_movimento_musculos(musculo:musculos(${MUSCULO_SELECT}))`;

interface PadraoRow {
  id: string;
  nome: string;
  cor_fundo: string | null;
  cor_fonte: string | null;
  ordem: number;
  musculos: { musculo: Musculo | null }[];
}

function mapPadraoComMusculos(row: PadraoRow): PadraoMovimentoComMusculos {
  return {
    id: row.id,
    nome: row.nome,
    cor_fundo: row.cor_fundo,
    cor_fonte: row.cor_fonte,
    ordem: row.ordem,
    musculos: row.musculos.map((m) => m.musculo).filter((m): m is Musculo => m != null),
  };
}

export async function listPadroesMovimentoComMusculos(): Promise<PadraoMovimentoComMusculos[]> {
  return comCache("treino:listPadroesComMusculos", async () => {
    const { data, error } = await supabase
      .from("padroes_movimento")
      .select(PADRAO_COM_MUSCULOS_SELECT)
      .order("nome", { ascending: true })
      .order("ordem", { ascending: true, referencedTable: "padrao_movimento_musculos" });
    if (error) throw error;
    return ((data ?? []) as unknown as PadraoRow[]).map(mapPadraoComMusculos);
  });
}

export async function getPadraoMovimentoComMusculos(id: string): Promise<PadraoMovimentoComMusculos | null> {
  const { data, error } = await supabase
    .from("padroes_movimento")
    .select(PADRAO_COM_MUSCULOS_SELECT)
    .eq("id", id)
    .order("ordem", { ascending: true, referencedTable: "padrao_movimento_musculos" })
    .maybeSingle();
  if (error) throw error;
  return data ? mapPadraoComMusculos(data as unknown as PadraoRow) : null;
}

export async function listMusculosDoPadrao(padraoId: string): Promise<Musculo[]> {
  const { data, error } = await supabase
    .from("padrao_movimento_musculos")
    .select(`musculo:musculos(${MUSCULO_SELECT})`)
    .eq("padrao_id", padraoId)
    .order("ordem", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as { musculo: Musculo | null }[])
    .map((r) => r.musculo)
    .filter((m): m is Musculo => m != null);
}

async function salvarMusculosPadrao(padraoId: string, musculoIds: string[]): Promise<void> {
  const { error: delError } = await supabase
    .from("padrao_movimento_musculos")
    .delete()
    .eq("padrao_id", padraoId);
  if (delError) throw delError;

  if (!musculoIds.length) return;
  const { error: insError } = await supabase
    .from("padrao_movimento_musculos")
    .insert(musculoIds.map((musculo_id, ordem) => ({ padrao_id: padraoId, musculo_id, ordem })));
  if (insError) throw insError;
}

/** Cria (ou reaproveita, por nome) o padrão de movimento e sincroniza os músculos associados a ele. */
export async function createPadraoMovimentoComMusculos(nome: string, musculoNomes: string[]): Promise<string> {
  const padrao = await findOrCreatePadraoMovimento(nome);
  const nomesPreenchidos = musculoNomes.filter((n) => n.trim());
  const musculosResolvidos = await Promise.all(nomesPreenchidos.map((n) => findOrCreateMusculo(n)));
  await salvarMusculosPadrao(padrao.id, musculosResolvidos.map((m) => m.id));
  return padrao.id;
}

export async function updatePadraoMovimentoComMusculos(
  id: string,
  nome: string,
  musculoNomes: string[],
): Promise<void> {
  const { error } = await supabase.from("padroes_movimento").update({ nome: nome.trim() }).eq("id", id);
  if (error) throw error;
  const nomesPreenchidos = musculoNomes.filter((n) => n.trim());
  const musculosResolvidos = await Promise.all(nomesPreenchidos.map((n) => findOrCreateMusculo(n)));
  await salvarMusculosPadrao(id, musculosResolvidos.map((m) => m.id));
}

export async function deletePadraoMovimento(id: string): Promise<void> {
  const { error } = await supabase.from("padroes_movimento").delete().eq("id", id);
  if (error) throw error;
}

// ---------------- Exercícios ----------------

const EXERCICIO_SELECT = `id, padrao_id, nome, descanso_padrao_seg, ordem, imagem_path, padrao:padroes_movimento(id, nome, cor_fundo, cor_fonte, ordem), musculos:exercicio_musculos(musculo_id, papel, peso_contribuicao, musculo:musculos(${MUSCULO_SELECT}))`;

/** Exclui exercícios avulsos (criados direto numa sessão ao vivo pra uso pontual) — só existem
 * pra manter o histórico daquele treino, nunca aparecem no catálogo reutilizável. */
export async function listExercicios(): Promise<Exercicio[]> {
  return comCache("treino:listExercicios", async () => {
    const { data, error } = await supabase
      .from("exercicios")
      .select(EXERCICIO_SELECT)
      .eq("avulso", false)
      .order("nome", { ascending: true });
    if (error) throw error;
    return (data ?? []) as unknown as Exercicio[];
  });
}

export async function getExercicio(id: string): Promise<Exercicio | null> {
  const { data, error } = await supabase
    .from("exercicios")
    .select(EXERCICIO_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as Exercicio | null;
}

export interface SalvarExercicioInput {
  nome: string;
  padrao_id: string | null;
  musculos: { musculo_id: string; papel: Papel; peso_contribuicao: number }[];
}

export async function createExercicio(input: SalvarExercicioInput): Promise<string> {
  const { data, error } = await supabase
    .from("exercicios")
    .insert({ user_id: uid(), nome: input.nome, padrao_id: input.padrao_id, ordem: 0 })
    .select("id")
    .single();
  if (error) throw error;
  await salvarMusculosExercicio(data.id, input.musculos);
  return data.id;
}

/** Cria um exercício "avulso" (marcado no banco, ver listExercicios) direto de uma sessão de
 * treino ao vivo — pra registrar um exercício pontual (aparelho de outra academia, variação de
 * uma vez) sem sujar o catálogo reutilizável de exercícios. */
export async function createExercicioAvulso(input: SalvarExercicioInput): Promise<string> {
  const { data, error } = await supabase
    .from("exercicios")
    .insert({ user_id: uid(), nome: input.nome, padrao_id: input.padrao_id, ordem: 0, avulso: true })
    .select("id")
    .single();
  if (error) throw error;
  await salvarMusculosExercicio(data.id, input.musculos);
  return data.id;
}

export async function updateExercicio(id: string, input: SalvarExercicioInput): Promise<void> {
  const { error } = await supabase
    .from("exercicios")
    .update({ nome: input.nome, padrao_id: input.padrao_id })
    .eq("id", id);
  if (error) throw error;
  await salvarMusculosExercicio(id, input.musculos);
}

// ---------------- Foto do exercício ----------------

const BUCKET_EXERCICIOS = "exercicios";
const LADO_IMAGEM_EXERCICIO = 256;

/** Link público da foto da máquina (fixo, o navegador guarda em cache); null sem foto. */
export function urlImagemExercicio(path: string | null | undefined): string | null {
  if (!path) return null;
  return supabase.storage.from(BUCKET_EXERCICIOS).getPublicUrl(path).data.publicUrl;
}

/** Recorta o centro em quadrado e reduz (256 px, JPEG): a foto fica com poucos KB e o app continua rápido. */
async function reduzirImagemExercicio(arquivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  const lado = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = LADO_IMAGEM_EXERCICIO;
  canvas.height = LADO_IMAGEM_EXERCICIO;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui processar a imagem.");
  ctx.drawImage(bitmap, (bitmap.width - lado) / 2, (bitmap.height - lado) / 2, lado, lado, 0, 0, LADO_IMAGEM_EXERCICIO, LADO_IMAGEM_EXERCICIO);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Não consegui processar a imagem.");
  return blob;
}

async function apagarArquivoImagemExercicio(path: string | null | undefined): Promise<void> {
  if (!path) return;
  // Sem importância se falhar (sobra um arquivo solto no bucket): não atrapalha quem salvou.
  await supabase.storage.from(BUCKET_EXERCICIOS).remove([path]).catch(() => {});
}

/** Salva (ou troca) a foto do exercício e devolve o caminho novo. O nome do arquivo leva um código, então a foto
 * trocada tem link novo (o cache do navegador nunca mostra a antiga). */
export async function salvarImagemExercicio(exercicioId: string, arquivo: File, caminhoAnterior: string | null): Promise<string> {
  const blob = await reduzirImagemExercicio(arquivo);
  const path = `${uid()}/${exercicioId}-${Date.now().toString(36)}.jpg`;
  const { error: erroUpload } = await supabase.storage.from(BUCKET_EXERCICIOS).upload(path, blob, { contentType: "image/jpeg" });
  if (erroUpload) throw new Error(`Não consegui enviar a foto: ${erroUpload.message}`);
  const { error } = await supabase.from("exercicios").update({ imagem_path: path }).eq("id", exercicioId);
  if (error) {
    await apagarArquivoImagemExercicio(path);
    throw error;
  }
  await apagarArquivoImagemExercicio(caminhoAnterior);
  await invalidarNamespace("treino");
  return path;
}

export async function removerImagemExercicio(exercicioId: string, caminhoAnterior: string | null): Promise<void> {
  const { error } = await supabase.from("exercicios").update({ imagem_path: null }).eq("id", exercicioId);
  if (error) throw error;
  await apagarArquivoImagemExercicio(caminhoAnterior);
  await invalidarNamespace("treino");
}

async function salvarMusculosExercicio(
  exercicioId: string,
  musculos: { musculo_id: string; papel: Papel; peso_contribuicao: number }[],
): Promise<void> {
  const { error: delError } = await supabase
    .from("exercicio_musculos")
    .delete()
    .eq("exercicio_id", exercicioId);
  if (delError) throw delError;

  if (!musculos.length) return;
  const { error: insError } = await supabase.from("exercicio_musculos").insert(
    musculos.map((m) => ({
      exercicio_id: exercicioId,
      musculo_id: m.musculo_id,
      papel: m.papel,
      peso_contribuicao: m.peso_contribuicao,
    })),
  );
  if (insError) throw insError;
}

export async function deleteExercicio(id: string): Promise<void> {
  const { error } = await supabase.from("exercicios").delete().eq("id", id);
  if (error) throw error;
}

/** Apaga todo o histórico de séries registradas desse exercício, em qualquer dia — usado pra desbloquear a exclusão do exercício. */
export async function excluirHistoricoExercicio(exercicioId: string): Promise<void> {
  const { error } = await supabase.from("treino_registros").delete().eq("exercicio_id", exercicioId);
  if (error) throw error;
}

export interface LinhaMusculoInput {
  nome: string;
  peso: number;
}

/** Resolve os nomes digitados em músculos (criando se necessário) e marca o de maior peso como primário. */
export async function construirMusculosInput(
  linhas: LinhaMusculoInput[],
): Promise<{ musculo_id: string; papel: Papel; peso_contribuicao: number }[]> {
  const preenchidos = linhas.filter((l) => l.nome.trim());
  if (!preenchidos.length) return [];

  const maiorPeso = Math.max(...preenchidos.map((l) => l.peso));
  let jaMarcouPrimario = false;
  const musculosInput: { musculo_id: string; papel: Papel; peso_contribuicao: number }[] = [];

  for (const l of preenchidos) {
    const m = await findOrCreateMusculo(l.nome);
    const ehPrimario = !jaMarcouPrimario && l.peso === maiorPeso;
    if (ehPrimario) jaMarcouPrimario = true;
    musculosInput.push({ musculo_id: m.id, papel: ehPrimario ? "primario" : "secundario", peso_contribuicao: l.peso });
  }
  return musculosInput;
}

export interface HistoricoPonto {
  data: string;
  maiorPeso: number;
  melhor1rm: number;
  melhorVolumeSerie: { peso: number; reps: number; volume: number };
  /** Volume total do dia: soma de peso × repetições de todas as séries do exercício. */
  volumeTotal: number;
  /** Quantidade de séries válidas (com peso) feitas nesse dia — mostrado no tooltip do gráfico. */
  numSeries: number;
}

export function calcular1RM(peso: number, reps: number): number {
  return peso * (1 + reps / 30);
}

/** `antesDe`, quando informado, restringe ao histórico ESTRITAMENTE anterior a essa data — mesmo
 * critério de getMelhoresAntesDe, usado por getRecordesExercicio pra calcular a base de recordes
 * de uma sessão (ao vivo ou edição retroativa) sem contar o que já foi feito nesse mesmo dia. */
export function getHistoricoExercicio(exercicioId: string, antesDe?: string): Promise<HistoricoPonto[]> {
  return compartilharEmAndamento(`treino:rede:historico:${exercicioId}:${antesDe ?? ""}`, () => getHistoricoExercicioImpl(exercicioId, antesDe), TTL_TREINO_MS);
}

async function getHistoricoExercicioImpl(exercicioId: string, antesDe?: string): Promise<HistoricoPonto[]> {
  // Pagina de 1000 em 1000: o Supabase corta cada consulta em 1000 linhas, e sem isso as sessões MAIS
  // RECENTES (a ordem é crescente) sumiam do histórico de quem tem muito registro no exercício.
  const data: { data: string; peso: number | null; repeticoes: number | null }[] = [];
  for (let de = 0; ; de += 1000) {
    let query = supabase.from("treino_registros").select("data, peso, repeticoes").eq("exercicio_id", exercicioId).not("peso", "is", null);
    if (antesDe) query = query.lt("data", antesDe);
    const { data: pagina, error } = await query.order("data", { ascending: true }).order("id", { ascending: true }).range(de, de + 999);
    if (error) throw error;
    data.push(...(pagina ?? []));
    if ((pagina?.length ?? 0) < 1000) break;
  }

  return agruparPontosPorDia(data ?? []);
}

/** Linhas de série (já em ordem de data) -> um ponto por dia (maior peso, melhor 1RM, volume). */
function agruparPontosPorDia(linhas: { data: string; peso: number | null; repeticoes: number | null }[]): HistoricoPonto[] {
  const porData = new Map<string, { peso: number; repeticoes: number }[]>();
  for (const r of linhas) {
    if (r.peso == null) continue;
    const lista = porData.get(r.data) ?? [];
    lista.push({ peso: Number(r.peso), repeticoes: Number(r.repeticoes ?? 0) });
    porData.set(r.data, lista);
  }

  return Array.from(porData.entries()).map(([data, sets]) => {
    const maiorPeso = Math.max(...sets.map((s) => s.peso));
    let melhor1rm = 0;
    let melhorVolumeSerie = { peso: 0, reps: 0, volume: 0 };
    let volumeTotal = 0;
    for (const s of sets) {
      const rm = calcular1RM(s.peso, s.repeticoes);
      if (rm > melhor1rm) melhor1rm = rm;
      const vol = s.peso * s.repeticoes;
      if (vol > melhorVolumeSerie.volume) melhorVolumeSerie = { peso: s.peso, reps: s.repeticoes, volume: vol };
      volumeTotal += vol;
    }
    return { data, maiorPeso, melhor1rm, melhorVolumeSerie, volumeTotal, numSeries: sets.length };
  });
}

/** Histórico (pontos por dia) e marcadores de VÁRIOS exercícios de uma vez: poucas consultas em vez de duas por
 * exercício, com a primeira página trazendo o total e as demais saindo em paralelo. Fica no cache persistente
 * (abre na hora e revalida em segundo plano); objetos simples, não Map, pra o cache comparar o conteúdo. */
export async function getHistoricoEMarcadoresLote(
  exercicioIds: string[],
): Promise<{ historico: Record<string, HistoricoPonto[]>; marcadores: Record<string, MarcadorExercicio[]> }> {
  const ids = [...new Set(exercicioIds)].sort();
  if (!ids.length) return { historico: {}, marcadores: {} };
  return comCache(`treino:historicoLote:${ids.join(",")}`, async () => {
    type Linha = { exercicio_id: string; data: string; peso: number | null; repeticoes: number | null };
    const TAM = 1000;
    const pagina = (de: number, primeira: boolean) =>
      supabase
        .from("treino_registros")
        .select("exercicio_id, data, peso, repeticoes", primeira ? { count: "exact" } : undefined)
        .in("exercicio_id", ids)
        .not("peso", "is", null)
        .order("data", { ascending: true })
        .order("id", { ascending: true })
        .range(de, de + TAM - 1);

    const [primeira, marcadoresRes] = await Promise.all([
      pagina(0, true),
      supabase.from("treino_marcadores").select("exercicio_id, data, observacao, tipo").in("exercicio_id", ids).order("data", { ascending: true }),
    ]);
    if (primeira.error) throw primeira.error;
    if (marcadoresRes.error) throw marcadoresRes.error;
    const linhas: Linha[] = [...((primeira.data ?? []) as Linha[])];
    const total = primeira.count ?? linhas.length;
    const restantes: number[] = [];
    for (let de = TAM; de < total; de += TAM) restantes.push(de);
    const outras = await Promise.all(restantes.map((de) => pagina(de, false)));
    for (const o of outras) {
      if (o.error) throw o.error;
      linhas.push(...((o.data ?? []) as Linha[]));
    }

    const porExercicio = new Map<string, Linha[]>();
    for (const l of linhas) {
      const lista = porExercicio.get(l.exercicio_id) ?? [];
      lista.push(l);
      porExercicio.set(l.exercicio_id, lista);
    }
    const historico: Record<string, HistoricoPonto[]> = {};
    const marcadores: Record<string, MarcadorExercicio[]> = {};
    for (const id of ids) {
      historico[id] = agruparPontosPorDia(porExercicio.get(id) ?? []);
      marcadores[id] = [];
    }
    for (const m of (marcadoresRes.data ?? []) as (MarcadorExercicio & { exercicio_id: string })[]) {
      marcadores[m.exercicio_id]?.push({ data: m.data, observacao: m.observacao, tipo: m.tipo });
    }
    return { historico, marcadores };
  });
}

export interface SessaoHistorico {
  treinoId: string | null;
  treinoNome: string;
  data: string;
  sets: { serie: number; peso: number | null; repeticoes: number | null; recorde1rm: boolean; recordeVolume: boolean }[];
}

/** Histórico detalhado do exercício, agrupado por sessão (rotina + data), mais recente primeiro. */
export async function getHistoricoDetalhadoExercicio(exercicioId: string): Promise<SessaoHistorico[]> {
  const { data, error } = await supabase
    .from("treino_registros")
    .select("data, serie, peso, repeticoes, recorde_1rm, recorde_volume, treino_id, treinos(nome_treino)")
    .eq("exercicio_id", exercicioId)
    .order("data", { ascending: false })
    .order("serie", { ascending: true });
  if (error) throw error;

  const grupos = new Map<string, SessaoHistorico>();
  for (const r of data ?? []) {
    const chave = `${r.treino_id}-${r.data}`;
    let grupo = grupos.get(chave);
    if (!grupo) {
      grupo = {
        treinoId: r.treino_id,
        treinoNome: (r.treinos as unknown as { nome_treino: string } | null)?.nome_treino ?? "",
        data: r.data,
        sets: [],
      };
      grupos.set(chave, grupo);
    }
    grupo.sets.push({
      serie: r.serie,
      peso: r.peso,
      repeticoes: r.repeticoes,
      recorde1rm: r.recorde_1rm,
      recordeVolume: r.recorde_volume,
    });
  }
  return Array.from(grupos.values());
}

export interface RecordesExercicio {
  maiorPeso: number;
  melhor1rm: number;
  melhorVolumeSerie: number;
}

/** Recordes pessoais do exercício até agora (antes da sessão atual), usados para detectar novas marcas ao logar. */
export function getRecordesExercicio(exercicioId: string, antesDe?: string): Promise<RecordesExercicio> {
  return compartilharEmAndamento(`treino:rede:recordes:${exercicioId}:${antesDe ?? ""}`, () => getRecordesExercicioImpl(exercicioId, antesDe), TTL_TREINO_MS);
}

async function getRecordesExercicioImpl(exercicioId: string, antesDe?: string): Promise<RecordesExercicio> {
  const historico = await getHistoricoExercicio(exercicioId, antesDe);
  if (!historico.length) return { maiorPeso: 0, melhor1rm: 0, melhorVolumeSerie: 0 };
  return {
    maiorPeso: Math.max(...historico.map((h) => h.maiorPeso)),
    melhor1rm: Math.max(...historico.map((h) => h.melhor1rm)),
    melhorVolumeSerie: Math.max(...historico.map((h) => h.melhorVolumeSerie.volume)),
  };
}

/** "desconsiderar": o dia continua no histórico/gráfico normalmente, mas esse ponto específico
 * não entra na conta de tendência de progressão (ex: dia ruim isolado) -- some só da média, não
 * da visualização. "reiniciar": mesmo efeito de sempre -- a conta de tendência passa a considerar
 * só sessões a partir dessa data em diante (ex: troca de equipamento/técnica). "apenas_marcar":
 * só a bandeirinha no histórico/gráfico, sem nenhum efeito na conta. */
export type TipoMarcadorExercicio = "desconsiderar" | "reiniciar" | "apenas_marcar";

export interface MarcadorExercicio {
  data: string;
  observacao: string;
  tipo: TipoMarcadorExercicio;
}

/** Marca um dia específico de um exercício com uma observação (ex: troca de equipamento/máquina,
 * ou um dia ruim isolado) — ver TipoMarcadorExercicio pro efeito de cada tipo na conta de
 * tendência de progressão. Upsert: marcar de novo no mesmo dia substitui a observação/tipo. */
export async function salvarMarcadorExercicio(
  exercicioId: string,
  data: string,
  observacao: string,
  tipo: TipoMarcadorExercicio,
): Promise<void> {
  const { error } = await supabase.from("treino_marcadores").upsert(
    { user_id: uid(), exercicio_id: exercicioId, data, observacao, tipo },
    { onConflict: "user_id,exercicio_id,data" },
  );
  if (error) throw error;
}

export async function listMarcadoresExercicio(exercicioId: string): Promise<MarcadorExercicio[]> {
  const { data, error } = await supabase
    .from("treino_marcadores")
    .select("data, observacao, tipo")
    .eq("exercicio_id", exercicioId)
    .order("data", { ascending: true });
  if (error) throw error;
  return (data ?? []) as MarcadorExercicio[];
}

export async function removerMarcadorExercicio(exercicioId: string, data: string): Promise<void> {
  const { error } = await supabase.from("treino_marcadores").delete().eq("exercicio_id", exercicioId).eq("data", data);
  if (error) throw error;
}

/** Observação do exercício (não da rotina): aparece em toda rotina que o usa, sempre editável,
 * mas versionada por data — cada edição vale a partir de quando foi feita pra frente, sem
 * reescrever o que já valia antes (mesmo padrão de treino_marcadores). */
export async function salvarObservacaoExercicio(exercicioId: string, observacao: string, data: string): Promise<void> {
  const { error } = await supabase.from("treino_observacoes").upsert(
    { user_id: uid(), exercicio_id: exercicioId, data, observacao },
    { onConflict: "user_id,exercicio_id,data" },
  );
  if (error) throw error;
}

/** Observação atual (mais recente com data <= hoje) de cada exercício, em lote — evita N+1 nas
 * telas com lista de exercícios (rotina inteira, log de treino etc). */
export function getObservacoesAtuais(exercicioIds: string[]): Promise<Map<string, string>> {
  const chave = [...exercicioIds].sort().join(",");
  return compartilharEmAndamento(`treino:rede:observacoesAtuais:${chave}`, () => getObservacoesAtuaisImpl(exercicioIds), TTL_TREINO_MS);
}

async function getObservacoesAtuaisImpl(exercicioIds: string[]): Promise<Map<string, string>> {
  if (!exercicioIds.length) return new Map();
  const { data, error } = await supabase
    .from("treino_observacoes")
    .select("exercicio_id, data, observacao")
    .in("exercicio_id", exercicioIds)
    .lte("data", hojeISO())
    .order("data", { ascending: true });
  if (error) throw error;
  const mapa = new Map<string, string>();
  for (const r of data ?? []) mapa.set(r.exercicio_id, r.observacao);
  return mapa;
}

export interface ObservacaoExercicio {
  data: string;
  observacao: string;
}

/** Todas as versões da observação do exercício, ascendente por data — usado no histórico pra
 * resolver "qual observação valia" numa sessão passada (última com data <= a da sessão). */
export async function listObservacoesExercicio(exercicioId: string): Promise<ObservacaoExercicio[]> {
  const { data, error } = await supabase
    .from("treino_observacoes")
    .select("data, observacao")
    .eq("exercicio_id", exercicioId)
    .order("data", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/** Mesmo que listObservacoesExercicio, em lote — evita N+1 em telas que resolvem a observação de
 * vários exercícios de uma vez (ex: todos os exercícios de um dia no histórico). */
export async function listObservacoesExerciciosEmLote(exercicioIds: string[]): Promise<Map<string, ObservacaoExercicio[]>> {
  const mapa = new Map<string, ObservacaoExercicio[]>();
  if (!exercicioIds.length) return mapa;
  const { data, error } = await supabase
    .from("treino_observacoes")
    .select("exercicio_id, data, observacao")
    .in("exercicio_id", exercicioIds)
    .order("data", { ascending: true });
  if (error) throw error;
  for (const r of data ?? []) {
    const lista = mapa.get(r.exercicio_id) ?? [];
    lista.push({ data: r.data, observacao: r.observacao });
    mapa.set(r.exercicio_id, lista);
  }
  return mapa;
}

/** Resolve, numa lista ascendente de versões, qual observação valia numa data (última versão
 * com data <= a informada) — null se nenhuma versão existia ainda naquela data. */
export function observacaoNaData(lista: ObservacaoExercicio[], data: string): string | null {
  let atual: string | null = null;
  for (const o of lista) {
    if (o.data > data) break;
    atual = o.observacao;
  }
  return atual;
}

// ---------------- Rotinas (treinos) ----------------

const TREINO_EXERCICIO_SELECT =
  "id, treino_id, exercicio_id, descanso_seg, ordem, exercicio:exercicios(id, padrao_id, nome, descanso_padrao_seg, ordem, imagem_path, padrao:padroes_movimento(id, nome, cor_fundo, cor_fonte, ordem), musculos:exercicio_musculos(musculo_id, papel, peso_contribuicao)), series:treino_exercicio_series(id, serie, peso_alvo, rep_min, rep_max)";

export interface TreinoComExercicios extends Treino {
  exercicios: TreinoExercicio[];
}

function ordenarExercicios(treino: TreinoComExercicios): void {
  treino.exercicios.sort((a, b) => a.ordem - b.ordem);
  for (const ex of treino.exercicios) {
    ex.series.sort((a, b) => a.serie - b.serie);
  }
}

export async function listTreinos(): Promise<TreinoComExercicios[]> {
  return comCache("treino:listTreinos", async () => {
    const { data, error } = await supabase
      .from("treinos")
      .select(`id, nome_treino, dia_semana, ordem, registros_zerados_em, exercicios:treino_exercicios(${TREINO_EXERCICIO_SELECT})`)
      .order("ordem", { ascending: true });
    if (error) throw error;
    const treinos = (data ?? []) as unknown as TreinoComExercicios[];
    treinos.forEach(ordenarExercicios);
    return treinos;
  });
}

/** Abrir/editar/iniciar uma rotina lê primeiro a cópia guardada no aparelho (a mesma lista que a tela
 * inicial do Treino usa) — a tela abre na hora; a lista é conferida com o servidor em segundo plano.
 * Qualquer gravação em rotinas apaga essa cópia (ver supabase.ts), então depois de editar a leitura
 * seguinte vem direto do servidor. Rotina que não está na cópia (nova demais) também cai no servidor. */
export async function getTreino(id: string): Promise<TreinoComExercicios | null> {
  try {
    const db = await getDb();
    const salvo = await db.get("cache", "treino:listTreinos");
    const local = (salvo?.valor as TreinoComExercicios[] | undefined)?.find((t) => t.id === id);
    if (local) {
      void listTreinos().catch(() => {});
      return local;
    }
  } catch {
    // sem cópia local: busca no servidor
  }
  return getTreinoDoServidor(id);
}

export async function getTreinoDoServidor(id: string): Promise<TreinoComExercicios | null> {
  const { data, error } = await supabase
    .from("treinos")
    .select(`id, nome_treino, dia_semana, ordem, registros_zerados_em, exercicios:treino_exercicios(${TREINO_EXERCICIO_SELECT})`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  const treino = data as unknown as TreinoComExercicios | null;
  if (treino) ordenarExercicios(treino);
  return treino;
}

export async function createTreino(nome: string, diaSemana: number | null = null): Promise<string> {
  const { count } = await supabase.from("treinos").select("id", { count: "exact", head: true });
  const { data, error } = await supabase
    .from("treinos")
    .insert({ user_id: uid(), nome_treino: nome, dia_semana: diaSemana, ordem: count ?? 0 })
    .select("id")
    .single();
  if (error) throw error;
  await invalidarNamespace("treino");
  return data.id;
}

export async function renameTreino(id: string, nome: string, diaSemana: number | null): Promise<void> {
  const { error } = await supabase
    .from("treinos")
    .update({ nome_treino: nome, dia_semana: diaSemana })
    .eq("id", id);
  if (error) throw error;
  await invalidarNamespace("treino");
}

export async function deleteTreino(id: string): Promise<void> {
  const { error } = await supabase.from("treinos").delete().eq("id", id);
  if (error) throw error;
  await invalidarNamespace("treino");
}

/** Atualiza a ordem das rotinas na tela inicial, na sequência dos ids informados. */
export async function atualizarOrdemTreinos(idsOrdenados: string[]): Promise<void> {
  await Promise.all(
    idsOrdenados.map((id, ordem) => supabase.from("treinos").update({ ordem }).eq("id", id)),
  );
  await invalidarNamespace("treino");
}

// ---------------- Override semanal (mudar/cancelar o treino de um dia só nessa semana) ----------------

/** Segunda-feira da semana que contém essa data — mesma convenção de "semana" já usada em
 * Rotinas.svelte (registros de segunda até hoje). */
export function segundaDaSemana(data: string): string {
  const d = parseISODate(data);
  const delta = (d.getDay() + 6) % 7;
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - delta));
}

export interface TreinoOverrideDia {
  diaSemana: number;
  treinoId: string;
}

/** Overrides de uma semana (identificada pela segunda-feira dela). Vazio = a semana segue o
 * horário fixo normalmente. QUALQUER linha presente significa que a semana inteira "destravou"
 * do horário fixo — um dia dessa semana sem nenhuma linha aqui é um dia sem treino de propósito,
 * não "ainda não configurado". */
export async function listOverrideSemana(semanaInicio: string): Promise<TreinoOverrideDia[]> {
  return comCache(`treino:listOverrideSemana:${semanaInicio}`, async () => {
    const { data, error } = await supabase
      .from("treino_semana_override")
      .select("dia_semana, treino_id")
      .eq("user_id", uid())
      .eq("semana_inicio", semanaInicio);
    if (error) throw error;
    return (data ?? []).map((l) => ({ diaSemana: l.dia_semana as number, treinoId: l.treino_id as string }));
  });
}

/** Substitui o override de UMA semana pelas linhas informadas (uma por combinação dia+treino; um
 * dia pode aparecer 0, 1 ou várias vezes). Lista vazia "destrava" a semana com NENHUM treino em
 * dia nenhum — pra voltar ao horário fixo de verdade, use limparOverrideSemana. */
export async function salvarOverrideSemana(semanaInicio: string, dias: TreinoOverrideDia[]): Promise<void> {
  const usuario = uid();
  const { error: errDel } = await supabase
    .from("treino_semana_override")
    .delete()
    .eq("user_id", usuario)
    .eq("semana_inicio", semanaInicio);
  if (errDel) throw errDel;
  if (!dias.length) {
    await invalidarNamespace("treino");
    return;
  }
  const { error: errIns } = await supabase
    .from("treino_semana_override")
    .insert(dias.map((d) => ({ user_id: usuario, semana_inicio: semanaInicio, dia_semana: d.diaSemana, treino_id: d.treinoId })));
  if (errIns) throw errIns;
  await invalidarNamespace("treino");
}

/** Remove o override de uma semana — ela volta a seguir o horário fixo normalmente. */
export async function limparOverrideSemana(semanaInicio: string): Promise<void> {
  const { error } = await supabase.from("treino_semana_override").delete().eq("user_id", uid()).eq("semana_inicio", semanaInicio);
  if (error) throw error;
  await invalidarNamespace("treino");
}

/** Converte o horário FIXO (treinos.dia_semana) numa lista de overrides — base pra "destravar"
 * uma semana ainda sem override nenhum (usado por cancelarTreinoDoDia e ao abrir o modal "Mudar
 * dia"). */
export function horarioFixoComoOverride(treinos: TreinoComExercicios[]): TreinoOverrideDia[] {
  return treinos.filter((t) => t.dia_semana != null).map((t) => ({ diaSemana: t.dia_semana as number, treinoId: t.id }));
}

/** Cancela só o treino de UMA data específica: "destrava" a semana dela a partir do horário fixo
 * (se ainda não estava destravada) e remove esse dia da lista — os outros dias da semana
 * continuam exatamente como o horário fixo já dizia. */
export async function cancelarTreinoDoDia(data: string): Promise<void> {
  const semanaInicio = segundaDaSemana(data);
  const diaSemana = parseISODate(data).getDay();
  const existentes = await listOverrideSemana(semanaInicio);
  const base = existentes.length ? existentes : horarioFixoComoOverride(await listTreinos());
  await salvarOverrideSemana(semanaInicio, base.filter((d) => d.diaSemana !== diaSemana));
}

/** Rotinas efetivamente agendadas pra essa data: override da semana se ela tiver um (mesmo que
 * fique vazio de propósito), senão o horário fixo (treinos.dia_semana). Aceita os overrides já
 * carregados (evita refazer a mesma busca de quem já os tem, ex: pra montar os "fantasmas" de
 * statusSemanalDoTreino ao mesmo tempo). */
export async function getTreinosEfetivosDoDia(
  data: string,
  todosOsTreinos?: TreinoComExercicios[],
  overridesSemana?: TreinoOverrideDia[],
): Promise<TreinoComExercicios[]> {
  const treinos = todosOsTreinos ?? (await listTreinos());
  const semanaInicio = segundaDaSemana(data);
  const diaSemana = parseISODate(data).getDay();
  const overrides = overridesSemana ?? (await listOverrideSemana(semanaInicio));
  if (overrides.length) {
    const idsHoje = new Set(overrides.filter((o) => o.diaSemana === diaSemana).map((o) => o.treinoId));
    return treinos.filter((t) => idsHoje.has(t.id));
  }
  return treinos.filter((t) => t.dia_semana === diaSemana);
}

export type StatusSemanalTreino = { tipo: "normal" } | { tipo: "reagendado"; novoDia: number } | { tipo: "cancelado" };

/** Como uma rotina com dia fixo está indo essa semana: "normal" (segue o horário fixo, ou a semana
 * não tem override nenhum), "reagendado" (o override moveu ela pra outro dia) ou "cancelado" (o
 * override removeu ela da semana, sem dia nenhum). Rotinas sem dia fixo (avulsas) são sempre
 * "normal" — não fazem parte do horário fixo, não há o que reagendar/cancelar. */
export function statusSemanalDoTreino(treino: TreinoComExercicios, overridesSemana: TreinoOverrideDia[]): StatusSemanalTreino {
  if (treino.dia_semana == null || !overridesSemana.length) return { tipo: "normal" };
  const doOverride = overridesSemana.find((o) => o.treinoId === treino.id);
  if (!doOverride) return { tipo: "cancelado" };
  if (doOverride.diaSemana === treino.dia_semana) return { tipo: "normal" };
  return { tipo: "reagendado", novoDia: doOverride.diaSemana };
}

/** Move (ou remove, com novoDia null) UMA rotina específica pra um dia da semana ATUAL, sem mexer
 * nas outras rotinas já reposicionadas nessa semana — usado pelos atalhos de reverter/cancelar que
 * agem numa rotina só (diferente de salvarOverrideSemana, que substitui a semana inteira). */
export async function moverTreinoParaDia(treinoId: string, novoDia: number | null, data: string): Promise<void> {
  const semanaInicio = segundaDaSemana(data);
  const existentes = await listOverrideSemana(semanaInicio);
  const base = existentes.length ? existentes : horarioFixoComoOverride(await listTreinos());
  const semEssaRotina = base.filter((o) => o.treinoId !== treinoId);
  const novaLista = novoDia != null ? [...semEssaRotina, { diaSemana: novoDia, treinoId }] : semEssaRotina;
  await salvarOverrideSemana(semanaInicio, novaLista);
}

export async function duplicateTreino(id: string): Promise<string> {
  const original = await getTreinoDoServidor(id);
  if (!original) throw new Error("Rotina não encontrada.");
  const novoId = await createTreino(`${original.nome_treino} (cópia)`);
  if (original.exercicios.length) {
    await salvarExerciciosRotina(
      novoId,
      original.exercicios.map((e) => ({
        exercicio_id: e.exercicio_id,
        descanso_seg: e.descanso_seg,
        series: e.series.map((s) => ({
          serie: s.serie,
          peso_alvo: s.peso_alvo,
          rep_min: s.rep_min,
          rep_max: s.rep_max,
        })),
      })),
    );
  }
  return novoId;
}

export interface ItemSerieRotina {
  serie: number;
  peso_alvo: number | null;
  rep_min: number | null;
  rep_max: number | null;
}

export interface ItemRotina {
  exercicio_id: string;
  descanso_seg: number | null;
  series: ItemSerieRotina[];
}

/** Substitui a composição da rotina inteira (delete+insert), mesmo padrão usado no log de treino. */
export async function salvarExerciciosRotina(treinoId: string, itens: ItemRotina[]): Promise<void> {
  const { error: delError } = await supabase.from("treino_exercicios").delete().eq("treino_id", treinoId);
  if (delError) throw delError;
  if (!itens.length) {
    await invalidarNamespace("treino");
    return;
  }

  // Todos os exercícios num único insert e todas as séries noutro (antes: 2 pedidos em sequência
  // POR exercício) — gravar uma rotina de 8 exercícios passa de ~17 idas ao servidor pra 3.
  const { data: criados, error: insError } = await supabase
    .from("treino_exercicios")
    .insert(
      itens.map((item, idx) => ({
        user_id: uid(),
        treino_id: treinoId,
        exercicio_id: item.exercicio_id,
        descanso_seg: item.descanso_seg,
        ordem: idx,
      })),
    )
    .select("id, ordem");
  if (insError) throw insError;
  const idPorOrdem = new Map((criados ?? []).map((c) => [c.ordem as number, c.id as string]));

  const series = itens.flatMap((item, idx) =>
    item.series.map((s) => ({
      treino_exercicio_id: idPorOrdem.get(idx)!,
      serie: s.serie,
      peso_alvo: s.peso_alvo,
      rep_min: s.rep_min,
      rep_max: s.rep_max,
    })),
  );
  if (series.length) {
    const { error: seriesError } = await supabase.from("treino_exercicio_series").insert(series);
    if (seriesError) throw seriesError;
  }
  await invalidarNamespace("treino");
}

/** Um "mover/trocar com outra rotina" ainda não aplicado (ver RotinaEditor). */
export interface PendenteRotinaSalvar {
  destinoTreinoId: string;
  exercicioEntraId: string;
  exercicioEntraNumSeries: number;
  exercicioSaiTreinoExercicioId?: string;
  destinoOrdem?: number;
}

export interface DadosSalvarRotina {
  treinoId: string;
  nome: string;
  diaSemana: number | null;
  itens: ItemRotina[];
  pendentes: PendenteRotinaSalvar[];
}

/** Tudo o que "Salvar rotina" grava, numa função só — pra poder rodar em segundo plano e, se falhar,
 * ir pra fila de sincronização. Regravar é seguro: salvarExerciciosRotina apaga e recria a lista. */
export async function salvarRotinaExistente(d: DadosSalvarRotina): Promise<void> {
  await renameTreino(d.treinoId, d.nome, d.diaSemana);
  await salvarExerciciosRotina(d.treinoId, d.itens);
  for (const p of d.pendentes) {
    const anterior = await getUltimoRegistro(p.exercicioEntraId);
    await adicionarTreinoExercicio(p.destinoTreinoId, p.exercicioEntraId, p.exercicioEntraNumSeries, anterior, p.destinoOrdem);
    if (p.exercicioSaiTreinoExercicioId) await removerTreinoExercicio(p.exercicioSaiTreinoExercicioId);
  }
  // A meta de músculo é um alvo pra guiar o ajuste — salvo o resultado, ela deixa de fazer sentido.
  await limparMetasMusculoRotina(d.treinoId);
}

registrarOperacao("treino:salvarRotinaExistente", (...args: unknown[]) => salvarRotinaExistente(args[0] as DadosSalvarRotina));

export type ResultadoSalvarRotina = { estado: "salvo" } | { estado: "enfileirado"; erro?: Error };

/** Grava a rotina; se não der (sem conexão, ou erro do servidor), guarda na fila de sincronização
 * pra tentar de novo sozinha — nunca perde a edição. Quem chamou decide como avisar o usuário. */
export async function salvarRotinaOuEnfileirar(d: DadosSalvarRotina): Promise<ResultadoSalvarRotina> {
  let erro: Error | undefined;
  if (conectividade.online) {
    try {
      await salvarRotinaExistente(d);
      return { estado: "salvo" };
    } catch (e) {
      erro = e as Error;
    }
  }
  await enfileirar("treino:salvarRotinaExistente", [d], `Rotina ${d.nome}`);
  // Sem erro = estava offline desde o início; com erro = falhou online (ou caiu no meio).
  return { estado: "enfileirado", erro: conectividade.online ? erro : undefined };
}

/** Atualiza só o descanso de um exercício dentro de uma rotina (editável direto na tela de log). */
export async function updateDescansoTreinoExercicio(
  treinoExercicioId: string,
  descansoSeg: number | null,
): Promise<void> {
  const { error } = await supabase
    .from("treino_exercicios")
    .update({ descanso_seg: descansoSeg })
    .eq("id", treinoExercicioId);
  if (error) throw error;
}

/** Ajusta o número de séries de um exercício dentro de uma rotina já salva (ex: pela tela de
 * Distribuição Muscular), sem reescrever a rotina inteira — adiciona ou remove linhas em
 * treino_exercicio_series preservando as que já existem; séries novas repetem peso/reps da
 * última existente. */
export async function updateSeriesCountTreinoExercicio(treinoExercicioId: string, novoNumero: number): Promise<void> {
  const { data: atuais, error: selError } = await supabase
    .from("treino_exercicio_series")
    .select("id, serie, peso_alvo, rep_min, rep_max")
    .eq("treino_exercicio_id", treinoExercicioId)
    .order("serie");
  if (selError) throw selError;
  const lista = atuais ?? [];

  if (novoNumero < lista.length) {
    const remover = lista.slice(novoNumero).map((s) => s.id);
    const { error } = await supabase.from("treino_exercicio_series").delete().in("id", remover);
    if (error) throw error;
  } else if (novoNumero > lista.length) {
    const ultima = lista[lista.length - 1];
    const novas = Array.from({ length: novoNumero - lista.length }, (_, i) => ({
      treino_exercicio_id: treinoExercicioId,
      serie: lista.length + i + 1,
      peso_alvo: ultima?.peso_alvo ?? null,
      rep_min: ultima?.rep_min ?? null,
      rep_max: ultima?.rep_max ?? null,
    }));
    const { error } = await supabase.from("treino_exercicio_series").insert(novas);
    if (error) throw error;
  }
}

/** Remove um exercício de uma rotina já salva (a exclusão em cascata cuida das séries dele). */
export async function removerTreinoExercicio(treinoExercicioId: string): Promise<void> {
  const { error } = await supabase.from("treino_exercicios").delete().eq("id", treinoExercicioId);
  if (error) throw error;
}

/** Atualiza a ordem dos exercícios dentro de uma rotina já salva, na sequência dos ids informados. */
export async function atualizarOrdemTreinoExercicios(idsOrdenados: string[]): Promise<void> {
  await Promise.all(
    idsOrdenados.map((id, ordem) => supabase.from("treino_exercicios").update({ ordem }).eq("id", id)),
  );
}

/** Adiciona um exercício a uma rotina já salva — usado pela edição visual na tela de Distribuição
 * Muscular, grava direto sem passar pelo rascunho do editor de rotina. Por padrão entra no fim da
 * ordem; `ordemForcada` (usado ao substituir um exercício por outro entre rotinas) faz o novo
 * assumir a posição exata de quem saiu, em vez de ir pro final da lista. */
export async function adicionarTreinoExercicio(
  treinoId: string,
  exercicioId: string,
  numSeries: number,
  anterior: SetRegistro[],
  ordemForcada?: number,
): Promise<string> {
  let ordem = ordemForcada;
  if (ordem == null) {
    const { data: existentes, error: ordError } = await supabase
      .from("treino_exercicios")
      .select("ordem")
      .eq("treino_id", treinoId)
      .order("ordem", { ascending: false })
      .limit(1);
    if (ordError) throw ordError;
    ordem = existentes?.length ? existentes[0].ordem + 1 : 0;
  }

  const { data: te, error: insError } = await supabase
    .from("treino_exercicios")
    .insert({ user_id: uid(), treino_id: treinoId, exercicio_id: exercicioId, ordem })
    .select("id")
    .single();
  if (insError) throw insError;

  const series = Array.from({ length: numSeries }, (_, i) => {
    const ant = anterior.find((a) => a.serie === i + 1);
    return {
      treino_exercicio_id: te.id,
      serie: i + 1,
      peso_alvo: ant?.peso ?? null,
      rep_min: ant?.repeticoes ?? null,
      rep_max: ant?.repeticoes ?? null,
    };
  });
  if (series.length) {
    const { error: seriesError } = await supabase.from("treino_exercicio_series").insert(series);
    if (seriesError) throw seriesError;
  }
  return te.id;
}

/** Troca o exercício de um treino_exercicio já salvo, mantendo o mesmo lugar (ordem, séries,
 * descanso, observação) — usado pra trocar sem desmontar/remontar a linha inteira. */
export async function trocarExercicioTreinoExercicio(treinoExercicioId: string, novoExercicioId: string): Promise<void> {
  const { error } = await supabase.from("treino_exercicios").update({ exercicio_id: novoExercicioId }).eq("id", treinoExercicioId);
  if (error) throw error;
}

/** "Move" um exercício de uma rotina pra outra trocando de lugar com um exercício da rotina de
 * destino — cada linha mantém seu próprio lugar (ordem, séries, descanso), só troca qual
 * exercicio_id ela aponta. Sem isso teríamos que desmontar/remontar as duas linhas inteiras. */
export async function trocarExercicioEntreRotinas(
  treinoExercicioIdOrigem: string,
  exercicioIdOrigem: string,
  treinoExercicioIdDestino: string,
  exercicioIdDestino: string,
): Promise<void> {
  const { error: e1 } = await supabase
    .from("treino_exercicios")
    .update({ exercicio_id: exercicioIdDestino })
    .eq("id", treinoExercicioIdOrigem);
  if (e1) throw e1;
  const { error: e2 } = await supabase
    .from("treino_exercicios")
    .update({ exercicio_id: exercicioIdOrigem })
    .eq("id", treinoExercicioIdDestino);
  if (e2) throw e2;
}

// ---------------- Log de treino (registros) ----------------

export interface SetRegistro {
  serie: number;
  peso: number | null;
  repeticoes: number | null;
  /** Só preenchido na leitura do histórico (marcado no momento em que a série foi salva,
   * nunca recalculado depois) — ausente/undefined em sets ainda não persistidos. */
  recorde1rm?: boolean;
  recordeVolume?: boolean;
}

export async function getRegistrosDoDia(treinoId: string, data: string): Promise<TreinoRegistro[]> {
  const { data: rows, error } = await supabase
    .from("treino_registros")
    .select("id, treino_id, exercicio_id, data, serie, peso, repeticoes")
    .eq("treino_id", treinoId)
    .eq("data", data);
  if (error) throw error;
  return rows ?? [];
}

/** Melhores marcas do exercício ESTRITAMENTE antes de uma data — usado pra decidir se uma
 * série sendo salva bate recorde, sem contar o próprio dia sendo salvo/reeditado. */
async function getMelhoresAntesDe(exercicioId: string, data: string): Promise<{ melhor1rm: number; melhorVolume: number }> {
  const { data: rows, error } = await supabase
    .from("treino_registros")
    .select("peso, repeticoes")
    .eq("exercicio_id", exercicioId)
    .lt("data", data)
    .not("peso", "is", null);
  if (error) throw error;
  let melhor1rm = 0;
  let melhorVolume = 0;
  for (const r of rows ?? []) {
    if (r.peso == null) continue;
    const peso = Number(r.peso);
    const reps = Number(r.repeticoes ?? 0);
    melhor1rm = Math.max(melhor1rm, calcular1RM(peso, reps));
    melhorVolume = Math.max(melhorVolume, peso * reps);
  }
  return { melhor1rm, melhorVolume };
}

/** Corrige recorde_1rm/recorde_volume dos dias POSTERIORES a `apartirDeData` pro exercício, depois
 * de uma edição retroativa (ex: corrigir um erro de digitação num treino antigo). Sem isso, um dia
 * futuro podia continuar com o troféu de um valor que a correção do dia antigo tornou obsoleto (o
 * dia antigo passou a ter uma marca maior, mas o troféu antigo ficava "congelado" e desatualizado).
 * Refaz a mesma lógica de empate (só a primeira série do dia que bate o máximo marca — mesmo
 * critério de salvarRegistrosDoDia/atualizarRecordesExercicio) dia a dia, em ordem cronológica,
 * partindo do melhor 1RM/volume já confirmado até `apartirDeData` (inclusive). */
async function reconciliarRecordesFuturos(
  exercicioId: string,
  apartirDeData: string,
  melhor1rmInicial: number,
  melhorVolumeInicial: number,
): Promise<void> {
  const { data: rows, error } = await supabase
    .from("treino_registros")
    .select("id, data, serie, peso, repeticoes, recorde_1rm, recorde_volume")
    .eq("exercicio_id", exercicioId)
    .gt("data", apartirDeData)
    .not("peso", "is", null)
    .order("data", { ascending: true })
    .order("serie", { ascending: true });
  if (error) throw error;
  if (!rows?.length) return;

  const porDia = new Map<string, typeof rows>();
  for (const r of rows) {
    const lista = porDia.get(r.data) ?? [];
    lista.push(r);
    porDia.set(r.data, lista);
  }

  let melhor1rm = melhor1rmInicial;
  let melhorVolume = melhorVolumeInicial;
  const updates: { id: string; recorde_1rm: boolean; recorde_volume: boolean }[] = [];

  for (const data of Array.from(porDia.keys()).sort()) {
    const linhasDoDia = porDia.get(data)!;
    const validas = linhasDoDia.filter((r) => r.peso != null && r.repeticoes != null);
    const rmDia = Math.max(0, ...validas.map((r) => calcular1RM(Number(r.peso), Number(r.repeticoes))));
    const volumeDia = Math.max(0, ...validas.map((r) => Number(r.peso) * Number(r.repeticoes)));
    const bate1rm = rmDia > melhor1rm;
    const bateVolume = volumeDia > melhorVolume;
    let marcou1rm = false;
    let marcouVolume = false;
    for (const r of linhasDoDia) {
      if (r.peso == null || r.repeticoes == null) continue;
      const rm = calcular1RM(Number(r.peso), Number(r.repeticoes));
      const vol = Number(r.peso) * Number(r.repeticoes);
      const eh1rm = bate1rm && !marcou1rm && rm === rmDia;
      const ehVolume = bateVolume && !marcouVolume && vol === volumeDia;
      if (eh1rm) marcou1rm = true;
      if (ehVolume) marcouVolume = true;
      if (r.recorde_1rm !== eh1rm || r.recorde_volume !== ehVolume) {
        updates.push({ id: r.id, recorde_1rm: eh1rm, recorde_volume: ehVolume });
      }
    }
    if (bate1rm) melhor1rm = rmDia;
    if (bateVolume) melhorVolume = volumeDia;
  }

  if (updates.length) {
    await Promise.all(
      updates.map((u) =>
        supabase.from("treino_registros").update({ recorde_1rm: u.recorde_1rm, recorde_volume: u.recorde_volume }).eq("id", u.id),
      ),
    );
  }
}

/** Salva todos os registros de uma sessão (substitui o que existir para essa data+rotina).
 * Também marca recorde_1rm/recorde_volume na série que bateu o maior 1RM/volume DESSE DIA,
 * quando ele supera tudo que já existia antes dessa data. Se houver dias posteriores já salvos
 * pro mesmo exercício (edição retroativa), seus troféus são reconciliados em seguida — ver
 * reconciliarRecordesFuturos. */
export async function salvarRegistrosDoDia(
  treinoId: string | null,
  data: string,
  porExercicio: Map<string, SetRegistro[]>,
): Promise<void> {
  let delQuery = supabase.from("treino_registros").delete().eq("data", data);
  delQuery = treinoId ? delQuery.eq("treino_id", treinoId) : delQuery.is("treino_id", null);
  const { error: delError } = await delQuery;
  if (delError) throw delError;

  const exercicioIds = Array.from(porExercicio.keys());
  const anteriores = new Map(
    await Promise.all(exercicioIds.map(async (id) => [id, await getMelhoresAntesDe(id, data)] as const)),
  );

  const linhas: Record<string, unknown>[] = [];
  const novosMelhores = new Map<string, { melhor1rm: number; melhorVolume: number }>();
  let ordem = 0;
  for (const [exercicioId, sets] of porExercicio.entries()) {
    const validos = sets.filter((s) => s.peso != null && s.repeticoes != null);
    const { melhor1rm, melhorVolume } = anteriores.get(exercicioId) ?? { melhor1rm: 0, melhorVolume: 0 };
    const rmDia = Math.max(0, ...validos.map((s) => calcular1RM(s.peso!, s.repeticoes!)));
    const volumeDia = Math.max(0, ...validos.map((s) => s.peso! * s.repeticoes!));
    const bate1rm = rmDia > melhor1rm;
    const bateVolume = volumeDia > melhorVolume;
    novosMelhores.set(exercicioId, {
      melhor1rm: bate1rm ? rmDia : melhor1rm,
      melhorVolume: bateVolume ? volumeDia : melhorVolume,
    });
    // Empate no mesmo dia (duas séries idênticas batendo o mesmo máximo): só a primeira conta como
    // recorde — a segunda apenas igualou, não superou a anterior. Séries diferentes podem segurar
    // troféus de critérios diferentes ao mesmo tempo (uma de 1RM, outra de volume) — não é bug.
    let marcou1rm = false;
    let marcouVolume = false;

    for (const s of sets) {
      if (s.peso == null && s.repeticoes == null) continue;
      const rm = s.peso != null && s.repeticoes != null ? calcular1RM(s.peso, s.repeticoes) : null;
      const vol = s.peso != null && s.repeticoes != null ? s.peso * s.repeticoes : null;
      const eh1rm = bate1rm && !marcou1rm && rm === rmDia;
      const ehVolume = bateVolume && !marcouVolume && vol === volumeDia;
      if (eh1rm) marcou1rm = true;
      if (ehVolume) marcouVolume = true;
      linhas.push({
        user_id: uid(),
        treino_id: treinoId,
        exercicio_id: exercicioId,
        data,
        serie: s.serie,
        peso: s.peso,
        repeticoes: s.repeticoes,
        ordem,
        recorde_1rm: eh1rm,
        recorde_volume: ehVolume,
      });
    }
    ordem++;
  }
  if (linhas.length) {
    const { error: insError } = await supabase.from("treino_registros").insert(linhas);
    if (insError) throw insError;
  }

  // Reconcilia dias FUTUROS já salvos pro mesmo exercício — só faz diferença numa edição
  // retroativa (HistoricoDia); pro caso comum (salvando o treino de hoje) não há dias depois, a
  // consulta volta vazia e não há nada pra atualizar.
  await Promise.all(
    exercicioIds.map((id) => {
      const melhores = novosMelhores.get(id) ?? anteriores.get(id) ?? { melhor1rm: 0, melhorVolume: 0 };
      return reconciliarRecordesFuturos(id, data, melhores.melhor1rm, melhores.melhorVolume);
    }),
  );
  await invalidarNamespace("treino");
}

/** Grava (substituindo qualquer duração já salva) o tempo total da sessão — chamado só ao concluir
 * o treino ao vivo (TreinoLog.svelte), nunca ao editar peso/reps de um dia retroativamente em
 * HistoricoDia.svelte, pra não sobrescrever a duração real com algo sem sentido. `null` só apaga a
 * duração salva (sem gravar nada no lugar), usado por excluirRegistrosDoDia. */
export async function salvarDuracaoSessao(treinoId: string | null, data: string, duracaoSeg: number | null): Promise<void> {
  let delQuery = supabase.from("treino_sessoes").delete().eq("data", data);
  delQuery = treinoId ? delQuery.eq("treino_id", treinoId) : delQuery.is("treino_id", null);
  const { error: delError } = await delQuery;
  if (delError) throw delError;
  if (duracaoSeg == null) {
    await invalidarNamespace("treino");
    return;
  }
  const { error } = await supabase.from("treino_sessoes").insert({ user_id: uid(), treino_id: treinoId, data, duracao_seg: duracaoSeg });
  if (error) throw error;
  await invalidarNamespace("treino");
}

// As 3 mutações do fluxo de finalizar treino (TreinoLog.svelte) registradas pra poder
// rodar depois, via fila (offline/queue.ts), quando a tentativa direta falha por
// falta de conexão — ver offline/syncEngine.ts.
registrarOperacao("treino:salvarRegistrosDoDia", (...args: unknown[]) =>
  salvarRegistrosDoDia(args[0] as string | null, args[1] as string, args[2] as Map<string, SetRegistro[]>),
);
registrarOperacao("treino:salvarDuracaoSessao", (...args: unknown[]) =>
  salvarDuracaoSessao(args[0] as string | null, args[1] as string, args[2] as number | null),
);
registrarOperacao("treino:salvarExerciciosRotina", (...args: unknown[]) =>
  salvarExerciciosRotina(args[0] as string, args[1] as ItemRotina[]),
);

export interface DiaComTreino {
  data: string;
  treinoId: string | null;
  treinoNome: string;
}

/** Dias do período que têm ao menos um registro, com a rotina feita naquele dia (uma por dia; se houver mais de uma, pega a primeira). */
export async function getDiasComTreino(dataInicio: string, dataFim: string): Promise<DiaComTreino[]> {
  return comCache(`treino:getDiasComTreino:${dataInicio}:${dataFim}`, async () => {
    const { data, error } = await supabase
      .from("treino_registros")
      .select("data, treino_id, treinos(nome_treino)")
      .gte("data", dataInicio)
      .lte("data", dataFim);
    if (error) throw error;

    const porDia = new Map<string, DiaComTreino>();
    for (const r of data ?? []) {
      if (porDia.has(r.data)) continue;
      // O embed às vezes volta objeto, às vezes array (depende de como o PostgREST infere a
      // relação) — cobre os dois formatos. Se o nome vier vazio mesmo com treino_id preenchido
      // (linha órfã, nome em branco etc.), mostra "Treino" genérico em vez de sumir com o link.
      const relacionado = r.treinos as unknown as { nome_treino: string } | { nome_treino: string }[] | null;
      const nomeRelacionado = Array.isArray(relacionado) ? relacionado[0]?.nome_treino : relacionado?.nome_treino;
      porDia.set(r.data, {
        data: r.data,
        treinoId: r.treino_id,
        treinoNome: r.treino_id ? nomeRelacionado || "Treino" : "Treino avulso",
      });
    }
    return Array.from(porDia.values());
  });
}

export interface ExercicioRegistroDia {
  exercicioId: string;
  exercicioNome: string;
  sets: SetRegistro[];
}

export interface HistoricoDia {
  treinoNome: string;
  exercicios: ExercicioRegistroDia[];
  duracaoSeg: number | null;
}

/** Registro completo de uma sessão específica (rotina + data, ou avulsa se `treinoId` for null), agrupado por exercício e com nomes já resolvidos. */
export async function getHistoricoDia(treinoId: string | null, data: string): Promise<HistoricoDia> {
  let query = supabase
    .from("treino_registros")
    .select("exercicio_id, serie, peso, repeticoes, recorde_1rm, recorde_volume, exercicios(nome)")
    .eq("data", data)
    .order("ordem", { ascending: true })
    .order("serie", { ascending: true });
  query = treinoId ? query.eq("treino_id", treinoId) : query.is("treino_id", null);

  let duracaoQuery = supabase.from("treino_sessoes").select("duracao_seg").eq("data", data).limit(1);
  duracaoQuery = treinoId ? duracaoQuery.eq("treino_id", treinoId) : duracaoQuery.is("treino_id", null);

  const [{ data: rows, error }, treino, { data: duracaoRows }] = await Promise.all([
    query,
    treinoId ? getTreino(treinoId) : null,
    duracaoQuery,
  ]);
  if (error) throw error;

  const porExercicio = new Map<string, ExercicioRegistroDia>();
  for (const r of rows ?? []) {
    let grupo = porExercicio.get(r.exercicio_id);
    if (!grupo) {
      grupo = {
        exercicioId: r.exercicio_id,
        exercicioNome: (r.exercicios as unknown as { nome: string } | null)?.nome ?? "",
        sets: [],
      };
      porExercicio.set(r.exercicio_id, grupo);
    }
    grupo.sets.push({
      serie: r.serie,
      peso: r.peso,
      repeticoes: r.repeticoes,
      recorde1rm: r.recorde_1rm,
      recordeVolume: r.recorde_volume,
    });
  }

  // Dia sem nenhum registro ainda (lançamento retroativo do zero, ver HistoricoCalendario.svelte)
  // — parte dos exercícios ATUAIS da rotina, com séries vazias, em vez de uma lista vazia.
  const exercicios =
    porExercicio.size === 0 && treino
      ? treino.exercicios.map((te) => ({ exercicioId: te.exercicio_id, exercicioNome: te.exercicio?.nome ?? "", sets: [] }))
      : Array.from(porExercicio.values());

  return {
    treinoNome: treinoId ? (treino?.nome_treino ?? "") : "Treino avulso",
    exercicios,
    duracaoSeg: duracaoRows?.[0]?.duracao_seg ?? null,
  };
}

/** Apaga todos os registros de uma sessão específica (rotina + data, ou avulsa) — usado pra excluir um dia do histórico. */
export async function excluirRegistrosDoDia(treinoId: string | null, data: string): Promise<void> {
  let query = supabase.from("treino_registros").delete().eq("data", data);
  query = treinoId ? query.eq("treino_id", treinoId) : query.is("treino_id", null);
  const { error } = await query;
  if (error) throw error;
  await salvarDuracaoSessao(treinoId, data, null);
}

/** Apaga só os registros de um exercício específico numa sessão (rotina + data, ou avulsa) — usado pra remover um dia registrado errado, sem mexer nos outros exercícios daquele dia. */
export async function excluirRegistroExercicioDia(
  exercicioId: string,
  treinoId: string | null,
  data: string,
): Promise<void> {
  let query = supabase.from("treino_registros").delete().eq("exercicio_id", exercicioId).eq("data", data);
  query = treinoId ? query.eq("treino_id", treinoId) : query.is("treino_id", null);
  const { error } = await query;
  if (error) throw error;
}

/** Cria uma rotina nova a partir dos exercícios/séries de uma sessão do histórico (peso e reps feitos viram peso-alvo/faixa inicial, editável depois). */
export async function criarRotinaAPartirDeSessao(
  nome: string,
  exercicios: { exercicioId: string; sets: SetRegistro[] }[],
): Promise<string> {
  const treinoId = await createTreino(nome);
  const itens: ItemRotina[] = exercicios.map((ex) => ({
    exercicio_id: ex.exercicioId,
    descanso_seg: null,
    series: ex.sets
      .filter((s) => s.peso != null || s.repeticoes != null)
      .map((s) => ({ serie: s.serie, peso_alvo: s.peso, rep_min: s.repeticoes, rep_max: s.repeticoes })),
  }));
  await salvarExerciciosRotina(treinoId, itens);
  return treinoId;
}

/** Último registro de um exercício, filtrado por rotina se `treinoId` for informado. */
export function getUltimoRegistro(exercicioId: string, treinoId?: string): Promise<SetRegistro[]> {
  return compartilharEmAndamento(`treino:rede:ultimoRegistro:${exercicioId}:${treinoId ?? ""}`, () => getUltimoRegistroImpl(exercicioId, treinoId), TTL_TREINO_MS);
}

async function getUltimoRegistroImpl(exercicioId: string, treinoId?: string): Promise<SetRegistro[]> {
  let q = supabase
    .from("treino_registros")
    .select("data, serie, peso, repeticoes")
    .eq("exercicio_id", exercicioId)
    .order("data", { ascending: false })
    .limit(50);
  if (treinoId) q = q.eq("treino_id", treinoId);

  const { data, error } = await q;
  if (error) throw error;
  if (!data?.length) return [];

  const ultimaData = data[0].data;
  return data
    .filter((r) => r.data === ultimaData)
    .map((r) => ({ serie: r.serie, peso: r.peso, repeticoes: r.repeticoes }))
    .sort((a, b) => a.serie - b.serie);
}

/** Último valor registrado de cada série do exercício (peso e reps), mesmo que tenha sido num treino
 * mais antigo: se no último treino só foram feitas 2 séries, a série 3 traz o que foi registrado nela
 * na última vez em que existiu. Filtrado por rotina se `treinoId` for informado. */
export function getUltimoRegistroPorSerie(exercicioId: string, treinoId?: string): Promise<SetRegistro[]> {
  return compartilharEmAndamento(`treino:rede:ultimoRegistroPorSerie:${exercicioId}:${treinoId ?? ""}`, () => getUltimoRegistroPorSerieImpl(exercicioId, treinoId), TTL_TREINO_MS);
}

async function getUltimoRegistroPorSerieImpl(exercicioId: string, treinoId?: string): Promise<SetRegistro[]> {
  let q = supabase
    .from("treino_registros")
    .select("data, serie, peso, repeticoes")
    .eq("exercicio_id", exercicioId)
    .order("data", { ascending: false })
    .limit(300);
  if (treinoId) q = q.eq("treino_id", treinoId);

  const { data, error } = await q;
  if (error) throw error;
  const porSerie = new Map<number, SetRegistro>();
  // Do mais recente para o mais antigo: a primeira vez que cada série aparece é o último valor dela.
  for (const r of data ?? []) {
    if (porSerie.has(r.serie) || (r.peso == null && r.repeticoes == null)) continue;
    porSerie.set(r.serie, { serie: r.serie, peso: r.peso, repeticoes: r.repeticoes });
  }
  return [...porSerie.values()].sort((a, b) => a.serie - b.serie);
}

/** Monta uma série de "primeiro preenchimento" pra um exercício novo (numa rotina ou numa sessão
 * avulsa) — puxa o último registro real (getUltimoRegistro) pra pré-preencher peso/reps quando
 * existir, senão fica em branco. Mesma lógica que RotinaEditor.svelte já usa há tempo pra
 * adicionar exercício direto na rotina (lá com 3 séries fixas); aqui parametrizada porque a
 * sessão avulsa usa 2. */
export async function construirSeriesPadrao(exercicioId: string, numSeries: number): Promise<ItemSerieRotina[]> {
  const anterior = await getUltimoRegistroPorSerie(exercicioId);
  return Array.from({ length: numSeries }, (_, i) => {
    const ant = anterior.find((a) => a.serie === i + 1);
    return { serie: i + 1, peso_alvo: ant?.peso ?? null, rep_min: ant?.repeticoes ?? null, rep_max: ant?.repeticoes ?? null };
  });
}

// ---------------- Configuração do usuário ----------------

export function getHistoricoFonte(): Promise<HistoricoFonte> {
  return compartilharEmAndamento("treino:rede:historicoFonte", () => getHistoricoFonteImpl(), TTL_TREINO_MS);
}

async function getHistoricoFonteImpl(): Promise<HistoricoFonte> {
  const { data } = await supabase
    .from("usuario_config")
    .select("historico_fonte")
    .eq("user_id", uid())
    .maybeSingle();
  return (data?.historico_fonte as HistoricoFonte) ?? "ultimo_exercicio";
}

export async function setHistoricoFonte(fonte: HistoricoFonte): Promise<void> {
  const { error } = await supabase
    .from("usuario_config")
    .upsert({ user_id: uid(), historico_fonte: fonte, updated_at: new Date().toISOString() });
  if (error) throw error;
}

// ---------------- Distribuição muscular ----------------

export interface VolumeMusculo {
  musculo_id: string;
  series_equivalentes: number;
}

export async function getVolumePlanejado(treinoId: string): Promise<VolumeMusculo[]> {
  const { data, error } = await supabase
    .from("v_musculo_volume_planejado")
    .select("musculo_id, series_equivalentes")
    .eq("treino_id", treinoId);
  if (error) throw error;
  return data ?? [];
}

export async function getVolumeRealizadoBruto(
  dataInicio: string,
  dataFim: string,
): Promise<{ data: string; musculo_id: string; series_equivalentes: number }[]> {
  const { data, error } = await supabase
    .from("v_musculo_volume_realizado")
    .select("data, musculo_id, series_equivalentes")
    .gte("data", dataInicio)
    .lte("data", dataFim);
  if (error) throw error;
  return data ?? [];
}

/** Em qual coluna (Total/Pond./Acum.) a meta foi definida — mesmos valores de
 * CampoOrdenacaoSeries (DistribuicaoMusculos.svelte); união repetida aqui de propósito, é só uma
 * string, não vale a pena importar entre os dois arquivos. */
export type CampoMeta = "total" | "ponderado" | "acumulado";

export interface MetaMusculo {
  treino_id: string;
  musculo_id: string;
  meta_series: number;
  meta_tipo: CampoMeta;
}

/** Todas as metas manuais de séries por músculo (de todas as rotinas do usuário) — usado pra
 * mostrar tanto a meta na grade "Distribuição na Semana" quanto o saldo na edição de rotina.
 * `meta_series` é `numeric` no banco — o PostgREST devolve colunas numeric como STRING (evita
 * perda de precisão), então precisa converter aqui, senão comparações estritas (ex: WheelPicker
 * achando a opção pré-selecionada) falham silenciosamente ("6" !== 6) e o picker abre em "Sem
 * meta" mesmo com uma meta salva. */
export async function listMetasMusculo(): Promise<MetaMusculo[]> {
  const { data, error } = await supabase.from("treino_metas_musculo").select("treino_id, musculo_id, meta_series, meta_tipo");
  if (error) throw error;
  return (data ?? []).map((d) => ({ ...d, meta_series: Number(d.meta_series), meta_tipo: (d.meta_tipo as CampoMeta) ?? "total" }));
}

/** Cria/atualiza a meta de um músculo dentro de uma rotina; `metaSeries` null remove a meta
 * (célula volta a não ter meta definida). `metaTipo` guarda em qual coluna o valor foi definido —
 * a meta só é comparada/exibida quando essa mesma coluna está selecionada. */
export async function salvarMetaMusculo(treinoId: string, musculoId: string, metaSeries: number | null, metaTipo: CampoMeta): Promise<void> {
  if (metaSeries == null) {
    const { error } = await supabase
      .from("treino_metas_musculo")
      .delete()
      .eq("treino_id", treinoId)
      .eq("musculo_id", musculoId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from("treino_metas_musculo")
    .upsert(
      { user_id: uid(), treino_id: treinoId, musculo_id: musculoId, meta_series: metaSeries, meta_tipo: metaTipo },
      { onConflict: "treino_id,musculo_id" },
    );
  if (error) throw error;
}

export interface RegistroPorTreino {
  treino_id: string | null;
  data: string;
}

/** Registros (uma linha por série, repetida por dia) desde uma data — usado pra contar quantas
 * sessões (dias distintos) cada rotina teve DEPOIS do último reset manual da contagem
 * (treinos.registros_zerados_em), sem precisar buscar o histórico inteiro de cada uma. */
export async function getRegistrosPorTreinoDesde(dataMinima: string): Promise<RegistroPorTreino[]> {
  // Paginado (limite de 1000 linhas por consulta do Supabase): contava a menos em quem tem muito registro.
  const todos: RegistroPorTreino[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("treino_registros")
      .select("treino_id, data")
      .gte("data", dataMinima)
      .order("id", { ascending: true })
      .range(de, de + 999);
    if (error) throw error;
    todos.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return todos;
}

/** Zera manualmente a contagem de "registros" no rodapé do card de uma rotina (ou de todas, se
 * `treinoId` for null) — marca `registros_zerados_em` como agora, usado em Parametrização. Só
 * afeta o que é EXIBIDO; não apaga nenhum treino_registros de verdade. */
export async function zerarRegistrosRotina(treinoId: string | null): Promise<void> {
  let query = supabase.from("treinos").update({ registros_zerados_em: new Date().toISOString() }).eq("user_id", uid());
  if (treinoId) query = query.eq("id", treinoId);
  const { error } = await query;
  if (error) throw error;
  await invalidarNamespace("treino");
}

/** Apaga TODAS as metas manuais de séries de uma rotina de uma vez — usado ao salvar o editor
 * completo: a meta é um alvo pra guiar o ajuste, uma vez salvo o resultado ela deixa de fazer
 * sentido e some, até o usuário definir um novo alvo na grade. */
export async function limparMetasMusculoRotina(treinoId: string): Promise<void> {
  const { error } = await supabase.from("treino_metas_musculo").delete().eq("treino_id", treinoId);
  if (error) throw error;
}

/** Uma linha por série registrada (rotina + exercício) no período — base pra contar tanto o total por rotina quanto o detalhamento por músculo de cada rotina. */
export async function getRegistrosPorTreinoPeriodo(
  dataInicio: string,
  dataFim: string,
): Promise<{ treino_id: string | null; exercicio_id: string; data: string }[]> {
  return comCache(`treino:getRegistrosPorTreinoPeriodo:${dataInicio}:${dataFim}`, async () => {
    const { data, error } = await supabase
      .from("treino_registros")
      .select("treino_id, exercicio_id, data")
      .gte("data", dataInicio)
      .lte("data", dataFim);
    if (error) throw error;
    return data ?? [];
  });
}

// ---------------- Parametrização (Distribuição): volume semanal e modo de fadiga por posição ----------------

export type FadigaModo = "fases" | "gradual";

/** Qual campo os gráficos (anéis) usam como tamanho de fatia: "destacada" segue a coluna
 * Total/Pond./Acum. que o usuário tocou por último na grade (comportamento fixo anterior);
 * "total"/"ponderado" ignoram a coluna destacada e usam sempre o mesmo campo. */
export type GraficoCampo = "total" | "ponderado" | "destacada";

/** Modo dos anéis de grupo muscular na tela de Rotinas: "todos" soma o volume planejado de
 * todas as rotinas da semana (comportamento fixo anterior); "proximo" usa só a rotina que já
 * sobe pro topo da lista (mais próxima por dia, ou primeira da ordem manual). */
export type HomeModoGrupos = "todos" | "proximo";

export interface ParametrosDistribuicao {
  seriesManutencaoMin: number;
  seriesManutencaoMax: number;
  seriesFocoMin: number;
  seriesFocoMax: number;
  fadigaModo: FadigaModo;
  /** Desconto de fadiga por posição ligado (padrão). Desligado: todas as séries contam como bloco A. */
  fadigaAtiva: boolean;
  /** Reiniciar a progressão depois de uma pausa de N semanas (0 = desligado). */
  pausaReiniciarSemanas: number;
  /** Janela da progressão: só as últimas N semanas entram na conta (0 = tudo). */
  janelaProgressaoSemanas: number;
  /** Primeiro dia da semana na Distribuição (0 = domingo ... 6 = sábado). */
  diaInicialSemana: number;
  /** % da sessão (não nº de séries) até onde a posição na rotina (modo Fases) conta como
   * bloco de maior prioridade/retorno (faixa A) — depois disso até fadigaFasesCorteB é o
   * bloco intermediário (faixa B), e além dele o bloco final (faixa C). Não modela fadiga
   * física real (isso varia dia a dia e não dá pra medir de forma confiável) — é uma
   * heurística 80/20 de priorização: exercícios foco devem cair no bloco A. */
  fadigaFasesCorteA: number;
  fadigaFasesCorteB: number;
  fadigaGradualC: number;
  fadigaGradualD: number;
  /** Quais colunas de séries aparecem na Distribuição (grade, cards, editor de rotina) — pelo
   * menos uma sempre fica ativa (a tela força isso na hora de alternar). */
  mostrarSeriesTotais: boolean;
  mostrarSeriesPonderadas: boolean;
  mostrarSeriesAcumuladas: boolean;
  /** Campo que classifica/colore as células de dia/rotina E a coluna Total da grade semanal —
   * mesmo padrão de 3 opções do graficoCampo: "destacada" segue a coluna Total/Pond./Acum. que o
   * usuário tocou por último na grade; "total"/"ponderado" ignoram a coluna destacada. */
  campoGrade: GraficoCampo;
  graficoCampo: GraficoCampo;
  homeModoGrupos: HomeModoGrupos;
  /** Na lista de Exercícios, qual grupo fica em destaque (o outro fica apagado): por padrão os
   * que já estão em alguma rotina; marcando, inverte pra destacar os que ainda não estão em
   * nenhuma — útil pra quem usa a tela pra achar o que falta organizar. */
  destacarExerciciosSemRotina: boolean;
  /** Ordem da lista de rotinas na Home do Treino: "dia" (padrão) sempre sobe a rotina do dia da
   * semana mais próximo pro topo, tenha sido feita ou não essa semana. "pendente" pula rotinas já
   * executadas essa semana e sobe a próxima ainda não feita, mesmo que o dia dela não seja o mais
   * próximo. */
  ordenacaoHome: OrdenacaoHome;
}

export type OrdenacaoHome = "dia" | "pendente";

export const PARAMETROS_DISTRIBUICAO_PADRAO: ParametrosDistribuicao = {
  seriesManutencaoMin: 4,
  seriesManutencaoMax: 6,
  seriesFocoMin: 12,
  seriesFocoMax: 20,
  fadigaModo: "fases",
  fadigaAtiva: true,
  pausaReiniciarSemanas: 0,
  janelaProgressaoSemanas: 0,
  diaInicialSemana: 0,
  fadigaFasesCorteA: 20,
  fadigaFasesCorteB: 50,
  fadigaGradualC: 0.12,
  fadigaGradualD: 0.025,
  mostrarSeriesTotais: true,
  mostrarSeriesPonderadas: true,
  mostrarSeriesAcumuladas: true,
  campoGrade: "destacada",
  graficoCampo: "destacada",
  homeModoGrupos: "todos",
  destacarExerciciosSemRotina: false,
  ordenacaoHome: "pendente",
};

/** Janela de séries semanais (ponderadas) de UM músculo: o que ele precisa pra manter/evoluir. Abaixo do
 * mínimo = insuficiente (vermelho), dentro = manutenção (verde), acima do máximo = foco (azul). */
export interface JanelaVolume {
  min: number;
  max: number;
}

/** Janela usada enquanto o músculo não tem a sua própria preenchida (Músculos > Detalhe). */
export const JANELA_VOLUME_PADRAO: JanelaVolume = { min: 6, max: 14 };

export type ClasseVolumeSemanal = "insuficiente" | "manutencao" | "moderado" | "prioridade" | "foco";

/** Janela efetiva do músculo: os campos próprios, e o padrão onde estiverem vazios. */
export function janelaDoMusculo(m: { series_minimas?: number | null; series_maximas?: number | null } | null | undefined): JanelaVolume {
  return { min: m?.series_minimas ?? JANELA_VOLUME_PADRAO.min, max: m?.series_maximas ?? JANELA_VOLUME_PADRAO.max };
}

/** Classifica um total semanal de séries (SEMPRE ponderado) contra a janela do músculo. As séries inteiras da
 * janela (mín a máx, contando as duas pontas) são repartidas entre manutenção, moderado e prioridade; o que
 * sobra da divisão por 3 vai primeiro pra manutenção e depois pra moderado (prioridade fica com menos). Abaixo
 * do mínimo é "insuficiente" e acima do máximo é "foco".
 * Ex.: 8 a 14 (7 séries) → 3/2/2: 8 a 10 manutenção, 11 a 12 moderado, 13 a 14 prioridade.
 * 4 séries → 2/1/1. 5 séries → 2/2/1. 2 séries → 1/1/0 (sem prioridade). Valores quebrados (10,5) ficam na
 * mesma parte da série inteira de baixo. */
export function classificarVolumeSemanal(v: number, janela: JanelaVolume): ClasseVolumeSemanal {
  if (v < janela.min) return "insuficiente";
  if (v > janela.max) return "foco";
  const n = Math.max(1, Math.round(janela.max - janela.min) + 1);
  const base = Math.floor(n / 3);
  const resto = n % 3;
  const manutencao = base + (resto >= 1 ? 1 : 0);
  const moderado = base + (resto >= 2 ? 1 : 0);
  if (v < janela.min + manutencao) return "manutencao";
  if (v < janela.min + manutencao + moderado) return "moderado";
  return "prioridade";
}

export async function getParametrosDistribuicao(): Promise<ParametrosDistribuicao> {
  const p = await getParametrosDistribuicaoBase();
  return {
    ...p,
    fadigaAtiva: lerFadigaAtiva(),
    pausaReiniciarSemanas: lerPausaReiniciarSemanas(),
    janelaProgressaoSemanas: lerJanelaProgressaoSemanas(),
    diaInicialSemana: lerDiaInicialSemana(),
  };
}

async function getParametrosDistribuicaoBase(): Promise<ParametrosDistribuicao> {
  return comCache("treino:getParametrosDistribuicao", async () => {
    const { data, error } = await supabase
      .from("treino_parametros")
      .select(
        "series_manutencao_min, series_manutencao_max, series_foco_min, series_foco_max, fadiga_modo, fadiga_ativa, pausa_reiniciar_semanas, janela_progressao_semanas, dia_inicial_semana, fadiga_fases_corte_a, fadiga_fases_corte_b, fadiga_gradual_c, fadiga_gradual_d, mostrar_series_totais, mostrar_series_ponderadas, mostrar_series_acumuladas, campo_grade, grafico_campo, home_modo_grupos, destacar_exercicios_sem_rotina, ordenacao_home",
      )
      .maybeSingle();
    if (error) throw error;
    if (!data) return PARAMETROS_DISTRIBUICAO_PADRAO;
    // Coluna nula = nunca gravada no banco: vale o que o aparelho já tinha (uma vez, sobe pro banco).
    // Preenchida = vale o banco, e o espelho local passa a seguir ele (vale em todos os aparelhos).
    const pendentes: Record<string, unknown> = {};
    if (data.fadiga_ativa == null) {
      if (!lerFadigaAtiva()) pendentes.fadiga_ativa = false;
    } else gravarFadigaAtiva(data.fadiga_ativa);
    if (data.pausa_reiniciar_semanas == null) {
      const local = lerPausaReiniciarSemanas();
      if (local > 0) pendentes.pausa_reiniciar_semanas = local;
    } else gravarPausaReiniciarSemanas(data.pausa_reiniciar_semanas);
    if (data.janela_progressao_semanas == null) {
      const local = lerJanelaProgressaoSemanas();
      if (local > 0) pendentes.janela_progressao_semanas = local;
    } else gravarJanelaProgressaoSemanas(data.janela_progressao_semanas);
    if (data.dia_inicial_semana != null) gravarDiaInicialSemana(data.dia_inicial_semana);
    if (Object.keys(pendentes).length) {
      void supabase.from("treino_parametros").update(pendentes).eq("user_id", uid());
    }
    return {
      seriesManutencaoMin: data.series_manutencao_min,
      seriesManutencaoMax: data.series_manutencao_max,
      seriesFocoMin: data.series_foco_min,
      seriesFocoMax: data.series_foco_max,
      fadigaModo: "fases",
      fadigaAtiva: data.fadiga_ativa ?? lerFadigaAtiva(),
      pausaReiniciarSemanas: data.pausa_reiniciar_semanas ?? lerPausaReiniciarSemanas(),
      janelaProgressaoSemanas: data.janela_progressao_semanas ?? lerJanelaProgressaoSemanas(),
      diaInicialSemana: data.dia_inicial_semana ?? lerDiaInicialSemana(),
      fadigaFasesCorteA: data.fadiga_fases_corte_a,
      fadigaFasesCorteB: data.fadiga_fases_corte_b,
      fadigaGradualC: data.fadiga_gradual_c,
      fadigaGradualD: data.fadiga_gradual_d,
      mostrarSeriesTotais: data.mostrar_series_totais,
      mostrarSeriesPonderadas: data.mostrar_series_ponderadas,
      mostrarSeriesAcumuladas: data.mostrar_series_acumuladas,
      campoGrade: "destacada",
      graficoCampo: "destacada",
      homeModoGrupos: "todos",
      destacarExerciciosSemRotina: data.destacar_exercicios_sem_rotina ?? false,
      ordenacaoHome: "pendente",
    };
  });
}

export async function salvarParametrosDistribuicao(p: ParametrosDistribuicao): Promise<void> {
  const { error } = await supabase.from("treino_parametros").upsert({
    user_id: uid(),
    series_manutencao_min: p.seriesManutencaoMin,
    series_manutencao_max: p.seriesManutencaoMax,
    series_foco_min: p.seriesFocoMin,
    series_foco_max: p.seriesFocoMax,
    fadiga_modo: "fases",
    fadiga_ativa: p.fadigaAtiva,
    pausa_reiniciar_semanas: Math.max(0, Math.floor(p.pausaReiniciarSemanas) || 0),
    janela_progressao_semanas: Math.max(0, Math.floor(p.janelaProgressaoSemanas) || 0),
    dia_inicial_semana: Math.min(6, Math.max(0, Math.floor(p.diaInicialSemana) || 0)),
    fadiga_fases_corte_a: p.fadigaFasesCorteA,
    fadiga_fases_corte_b: p.fadigaFasesCorteB,
    fadiga_gradual_c: p.fadigaGradualC,
    fadiga_gradual_d: p.fadigaGradualD,
    mostrar_series_totais: p.mostrarSeriesTotais,
    mostrar_series_ponderadas: p.mostrarSeriesPonderadas,
    mostrar_series_acumuladas: p.mostrarSeriesAcumuladas,
    campo_grade: p.campoGrade,
    grafico_campo: p.graficoCampo,
    home_modo_grupos: p.homeModoGrupos,
    destacar_exercicios_sem_rotina: p.destacarExerciciosSemRotina,
    ordenacao_home: p.ordenacaoHome,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  gravarFadigaAtiva(p.fadigaAtiva);
  gravarPausaReiniciarSemanas(p.pausaReiniciarSemanas);
  gravarJanelaProgressaoSemanas(p.janelaProgressaoSemanas);
  gravarDiaInicialSemana(p.diaInicialSemana);
  // Só essa chave muda de verdade aqui -- invalidarNamespace("treino") apagaria também
  // listTreinos/listMusculos/listMetasMusculo etc. (intactos), forçando a Distribuição a
  // rebuscar tudo da rede ao voltar da Parametrização (reflow/"tela em movimento" visível
  // enquanto recarrega do zero). Como já sabemos o valor novo certinho (p), grava direto.
  await atualizarCache("treino:getParametrosDistribuicao", p);
}

/** Fator de performance da série `n` (1-indexada) no modo Gradual — decaimento contínuo em vez
 * da escada de 3 fases fixas (Fases). `F_acumulado = c·ln(n) + (n-1)·d`: `c` é a queda rápida
 * das primeiras séries, `d` é o desgaste residual constante que o descanso não recupera. Nunca
 * negativo: numa rotina muito longa o fator só chega a zero, não vira "fadiga a mais" sem
 * sentido. Pura e sem I/O — reaproveitada tanto pelo motor de cálculo quanto pela pré-
 * visualização da tela de Parametrização. */
export function fatorPerformanceGradual(n: number, c: number, d: number): number {
  const fAcumulado = c * Math.log(n) + (n - 1) * d;
  return Math.max(0, 1 - fAcumulado);
}
