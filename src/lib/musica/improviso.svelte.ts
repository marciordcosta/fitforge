import { Soundfont, ElectricPiano, Sampler, SplendidGrandPiano, CacheStorage as CacheSmplr } from "smplr";
import { type Acorde, type Compasso, basePadrao, compassoVazio } from "./harmonia";
import { iniciarRelogio } from "./relogio";
import { iniciarSegundoPlano, pararSegundoPlano } from "./segundoPlano";
import { arranjarPasso, bateriaSemAcorde, intensidade, notasDoAcorde, novaMemoria, type SaidaPasso } from "./arranjo";
import { converterParaMidi, INSTRUMENTOS_MIDI, lerMidi, notaDoBaixo, passosPorBatida, batidasPorCompasso, type CelulaMidi, type InstMidi, type Midi } from "./midi";
import { InstrumentoSf2 } from "./sf2";
import { SOM_PADRAO, SONS, somPorId, type CanalBanda, type Som } from "./sons";
import { ESTILOS, PECAS, VARIACOES_POR_PECA, ABA_FINAL, variacaoVazia, gradesDeTodasMetricas, hitsDaGrade, compDosBumbos, pecaDoSom, type Grades, type HitBateria, type PadraoPeca, type PassoGrade, type Peca, NOTA_GM, CAIXAS_POR_COMPASSO, METRICAS, estiloPorId, inicioCaixa, type FonteSom, type IdEstilo, type Metrica, type SomBateria } from "./estilos";

/** Improviso: toca uma base (acordes em graus + estilo) em loop, no tom escolhido.
 * O estado é um singleton: a base continua tocando ao trocar de aba. */

export const BPM_MIN_IMPROVISO = 40;
export const BPM_MAX_IMPROVISO = 220;
const CHAVE = "fitforge_musica_improviso";

interface Preferencias {
  tom: number;
  bpm: number;
  metrica: Metrica;
  compassos: Compasso[];
  volumes: Volumes;
  levadas: Record<CanalBanda, IdEstilo>;
  sons: Record<CanalBanda, string>;
  geral: Geral;
  /** Cliques do metrônomo por tempo: 1, 2 ou 4. */
  batidasPorTempo: 1 | 2 | 4;
  /** Mix individual de cada instrumento. */
  mix: Record<CanalBanda, MixCanal>;
  /** Instrumentos silenciados. */
  mudos: Record<CanalBanda, boolean>;
  /** Grade da bateria de cada compasso (4/4, 3/4, 6/8): padrão, 5 variações e a finalização de chimbal, caixa e bumbo. */
  grades: Record<Metrica, Grades>;
  /** Variação da bateria (0 = padrão, 1 a 5, 6 = final) que toca e é editada; vale para as três peças juntas. */
  abaBateria: number;
  /** Ligado: a bateria alterna as variações sozinha, compasso a compasso. Desligado: toca só a aba escolhida. */
  bateriaAuto: boolean;
  pecasMix: Record<Peca, MixPeca>;
  /** Baixo e piano editados em grade (null = arranjo automático). */
  midi: Midi;
  /** Camada de pad sob o piano: segura o acorde até a troca. */
  pad: PadCamada;
}

export interface PadCamada {
  /** Id de um som do piano (pad) ou "nenhum". */
  som: string;
  volume: number;
}
const IDS_PAD = ["pad-worship", "pad-atmosfera"];
function lerPad(v: unknown): PadCamada {
  const o = (v ?? {}) as Partial<PadCamada>;
  return { som: IDS_PAD.includes(String(o.som)) ? String(o.som) : "nenhum", volume: limitarVolume(o.volume, 60) };
}

/** Reverb (mistura seco/molhado, 0 = só o som direto, 100 = só reverb) e sustain (release longo + cauda), 0–100. */
export interface MixCanal {
  reverb: number;
  sustain: number;
  /** Equalização do instrumento em dB, de −12 a +12. */
  graves: number;
  medios: number;
  agudos: number;
  /** Quanto o instrumento é comprimido, 0–100 (50 = o ajuste original de cada instrumento). */
  compressor: number;
}
const MIX_PADRAO: Record<CanalBanda, MixCanal> = {
  comp: { reverb: 20, sustain: 65, graves: 0, medios: 0, agudos: 0, compressor: 50 },
  baixo: { reverb: 5, sustain: 30, graves: 0, medios: 0, agudos: 0, compressor: 50 },
  bateria: { reverb: 15, sustain: 15, graves: 0, medios: 0, agudos: 0, compressor: 50 },
};

/** Ajustes que atuam sobre a mistura toda: volume 0–100 e quanto a banda toca "solta". */
export interface Geral {
  volume: number;
  /** Quanto a banda "toca solta": 0 = tudo certinho na grade, 100 = bem solta. */
  humano: number;
  /** Compressor da mistura toda, 0–100 (50 = o ajuste original). */
  compressor: number;
}
/** Mix de cada peça da bateria: nível 0–100 (100 = o som original do kit, só dá para diminuir) e afinação em centésimos de semitom. */
export interface MixPeca {
  nivel: number;
  afinacao: number;
  /** Quanto da peça vai para a sala (0–100; 0 = seca). */
  reverb: number;
  /** Equalização da peça, em dB (−12 a 12). */
  graves: number;
  agudos: number;
}
export const AFINACAO_MAX = 700;
const PECA_MIX_PADRAO: MixPeca = { nivel: 100, afinacao: 0, reverb: 0, graves: 0, agudos: 0 };
const PECAS_MIX_PADRAO: Record<Peca, MixPeca> = {
  chimbal: { ...PECA_MIX_PADRAO },
  caixa: { ...PECA_MIX_PADRAO },
  bumbo: { ...PECA_MIX_PADRAO },
};
const limitarNumero = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : 0;
};
function lerPecasMix(v: unknown): Record<Peca, MixPeca> {
  const o = (v ?? {}) as Record<string, Partial<MixPeca> | undefined>;
  const r = structuredClone(PECAS_MIX_PADRAO);
  for (const k of ["chimbal", "caixa", "bumbo"] as const) {
    r[k].nivel = limitarVolume(o[k]?.nivel, 100);
    r[k].afinacao = limitarNumero(o[k]?.afinacao, -AFINACAO_MAX, AFINACAO_MAX);
    r[k].reverb = limitarNumero(o[k]?.reverb, 0, 100);
    r[k].graves = limitarNumero(o[k]?.graves, -12, 12);
    r[k].agudos = limitarNumero(o[k]?.agudos, -12, 12);
  }
  return r;
}
const GERAL_PADRAO: Geral = { volume: 100, humano: 60, compressor: 50 };

export interface Volumes {
  comp: number;
  baixo: number;
  bateria: number;
  metronomo: number;
}
/** Volume de cada instrumento, 0–100 (100 = o nível original: os volumes só atenuam, nunca somam ganho). O metrônomo começa mudo. */
const VOLUMES_PADRAO: Volumes = { comp: 100, baixo: 100, bateria: 100, metronomo: 0 };

/** Garante 4 caixas por compasso (formatos antigos tinham só os acordes preenchidos, em lista). */
function normalizarCompasso(c: Compasso): Compasso {
  const v = compassoVazio(CAIXAS_POR_COMPASSO);
  const lista = Array.isArray(c?.acordes) ? c.acordes : [];
  const antigo = lista.every((a) => a !== null) && lista.length < CAIXAS_POR_COMPASSO;
  const posicoes = antigo ? ([[0], [0, 2], [0, 2, 3]][lista.length - 1] ?? [0]) : lista.map((_, i) => i);
  lista.slice(0, CAIXAS_POR_COMPASSO).forEach((a, i) => {
    if (a && typeof a.g === "number") v.acordes[posicoes[i] ?? i] = a;
  });
  const va = c?.variacao;
  if (va === "a" || (Number.isInteger(va) && (va as number) >= 0 && (va as number) <= ABA_FINAL)) v.variacao = va;
  if (c?.repetir === true) v.repetir = true;
  return v;
}

function limitarVolume(v: unknown, padrao: number): number {
  const n = Number(v);
  return v !== undefined && v !== null && Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : padrao;
}

function levadaValida(v: unknown): IdEstilo {
  return ESTILOS.some((e) => e.id === v) ? (v as IdEstilo) : "balada";
}

function lerMix(p: Partial<Preferencias>): Record<CanalBanda, MixCanal> {
  const antigo = (p as { sustainComp?: number }).sustainComp; // formato anterior: só o sustain dos acordes
  const m = p.mix as Partial<Record<CanalBanda, Partial<MixCanal>>> | undefined;
  const r = structuredClone(MIX_PADRAO);
  for (const k of ["comp", "baixo", "bateria"] as const) {
    r[k].reverb = limitarVolume(m?.[k]?.reverb, MIX_PADRAO[k].reverb);
    r[k].compressor = limitarVolume(m?.[k]?.compressor, MIX_PADRAO[k].compressor);
    r[k].sustain = limitarVolume(m?.[k]?.sustain, k === "comp" && antigo !== undefined ? limitarVolume(antigo, 65) : MIX_PADRAO[k].sustain);
    for (const e of ["graves", "medios", "agudos"] as const) r[k][e] = Math.min(12, Math.max(-12, Math.round(Number(m?.[k]?.[e]) || 0)));
  }
  return r;
}

function passoValido(c: unknown): PassoGrade | null | undefined {
  if (c === null) return null;
  const o = c as { som?: unknown; vel?: unknown } | undefined;
  if (!o || typeof o !== "object" || typeof o.som !== "string" || !(o.som in NOTA_GM) || !Number.isFinite(Number(o.vel))) return undefined;
  return { som: o.som as SomBateria, vel: Math.min(1, Math.max(0, Number(o.vel))) };
}
function padraoPecaValido(v: unknown, n: number): PadraoPeca | null {
  if (!Array.isArray(v) || v.length !== n) return null;
  const r: PadraoPeca = [];
  for (const c of v) {
    const p = passoValido(c);
    if (p === undefined) return null;
    r.push(p);
  }
  return r;
}
/** Lê as grades salvas; o que faltar ou estiver quebrado volta ao modelo da levada da bateria. */
function lerGrades(v: unknown, levada: IdEstilo): Record<Metrica, Grades> {
  const modelo = gradesDeTodasMetricas(levada);
  const o = (v ?? {}) as Record<string, Record<string, { base?: unknown; variacoes?: unknown }> | undefined>;
  for (const m of METRICAS) {
    const n = m.passos;
    const g = o[m.id];
    if (!g) continue;
    const lida = {} as Grades;
    let ok = true;
    for (const peca of PECAS) {
      const base = padraoPecaValido(g[peca.id]?.base, n);
      const vs = g[peca.id]?.variacoes;
      const lidas = Array.isArray(vs) && vs.length >= 3 && vs.length <= VARIACOES_POR_PECA ? vs.map((x) => padraoPecaValido(x, n)) : null;
      if (!base || !lidas || lidas.some((x) => !x)) {
        ok = false;
        break;
      }
      // Grades antigas (3 variações): as variações novas começam como o padrão e a finalização vem do modelo.
      const variacoes = lidas as PadraoPeca[];
      while (variacoes.length < VARIACOES_POR_PECA - 1) variacoes.push(base.map(() => null));
      if (variacoes.length < VARIACOES_POR_PECA) variacoes.push(modelo[m.id][peca.id].variacoes[VARIACOES_POR_PECA - 1]);
      lida[peca.id] = { base, variacoes };
    }
    if (ok) modelo[m.id] = lida;
  }
  return modelo;
}

function lerPreferencias(origem?: unknown): Preferencias {
  const padraoPrefs: Preferencias = { tom: 0, bpm: 100, metrica: "4/4", compassos: basePadrao(), volumes: { ...VOLUMES_PADRAO }, levadas: { comp: "balada", baixo: "balada", bateria: "balada" }, sons: { ...SOM_PADRAO }, geral: { ...GERAL_PADRAO }, batidasPorTempo: 1, mix: structuredClone(MIX_PADRAO), mudos: { comp: false, baixo: false, bateria: false }, grades: gradesDeTodasMetricas("balada"), abaBateria: 0, bateriaAuto: false, pecasMix: structuredClone(PECAS_MIX_PADRAO), midi: { baixo: null, comp: null }, pad: { som: "nenhum", volume: 60 } };
  try {
    const p = (origem ?? JSON.parse(localStorage.getItem(CHAVE) ?? "null")) as Partial<Preferencias> | null;
    if (!p || typeof p !== "object") return padraoPrefs;
    // Antes da versão 3, 80 era o nível original e acima disso somava ganho; agora 100 é o original.
    const antigo = ((p as { versaoMix?: number }).versaoMix ?? 0) < 3;
    const nivelLido = (v: unknown, padrao: number) => (v === undefined || v === null ? padrao : limitarVolume(antigo ? Number(v) * 1.25 : v, padrao));
    const legado = (p as { estilo?: string }).estilo; // formato antigo: um estilo só para a banda toda
    return {
      tom: Number.isInteger(p.tom) ? ((p.tom as number) % 12 + 12) % 12 : 0,
      bpm: Math.min(BPM_MAX_IMPROVISO, Math.max(BPM_MIN_IMPROVISO, Number(p.bpm) || 100)),
      metrica: METRICAS.some((m) => m.id === p.metrica) ? (p.metrica as Metrica) : "4/4",
      compassos: Array.isArray(p.compassos) && p.compassos.length > 0 ? p.compassos.map(normalizarCompasso) : basePadrao(),
      volumes: {
        comp: nivelLido(p.volumes?.comp, 100),
        baixo: nivelLido(p.volumes?.baixo, 100),
        bateria: nivelLido(p.volumes?.bateria, 100),
        metronomo: nivelLido(p.volumes?.metronomo, 0),
      },
      levadas: {
        comp: levadaValida(p.levadas?.comp ?? legado),
        baixo: levadaValida(p.levadas?.baixo ?? legado),
        bateria: levadaValida(p.levadas?.bateria ?? legado),
      },
      sons: {
        comp: somPorId("comp", String(p.sons?.comp ?? "")).id,
        baixo: somPorId("baixo", String(p.sons?.baixo ?? "")).id,
        bateria: somPorId("bateria", String(p.sons?.bateria ?? "")).id,
      },
      mix: lerMix(p),
      mudos: { comp: p.mudos?.comp === true, baixo: p.mudos?.baixo === true, bateria: p.mudos?.bateria === true },
      grades: lerGrades(p.grades, levadaValida(p.levadas?.bateria ?? legado)),
      abaBateria: Number.isInteger(p.abaBateria) && (p.abaBateria as number) >= 0 && (p.abaBateria as number) <= VARIACOES_POR_PECA ? (p.abaBateria as number) : 0,
      bateriaAuto: p.bateriaAuto === true,
      pecasMix: lerPecasMix(p.pecasMix),
      midi: lerMidi((p as { midiBatidas?: unknown }).midiBatidas),
      pad: lerPad((p as { pad?: unknown }).pad),
      batidasPorTempo: [1, 2, 4].includes(Number(p.batidasPorTempo)) ? (Number(p.batidasPorTempo) as 1 | 2 | 4) : 1,
      geral: {
        volume: nivelLido(p.geral?.volume, GERAL_PADRAO.volume),
        humano: limitarVolume(p.geral?.humano, GERAL_PADRAO.humano),
        compressor: limitarVolume(p.geral?.compressor, GERAL_PADRAO.compressor),
      },
    };
  } catch {
    return padraoPrefs;
  }
}

const inicial = lerPreferencias();

export const improviso = $state({
  tom: inicial.tom,
  bpm: inicial.bpm,
  metrica: inicial.metrica as Metrica,
  levadas: inicial.levadas as Record<CanalBanda, IdEstilo>,
  sons: inicial.sons as Record<CanalBanda, string>,
  compassos: inicial.compassos as Compasso[],
  volumes: inicial.volumes as Volumes,
  geral: inicial.geral as Geral,
  batidasPorTempo: inicial.batidasPorTempo as 1 | 2 | 4,
  mix: inicial.mix as Record<CanalBanda, MixCanal>,
  mudos: inicial.mudos as Record<CanalBanda, boolean>,
  grades: inicial.grades as Record<Metrica, Grades>,
  abaBateria: inicial.abaBateria,
  bateriaAuto: inicial.bateriaAuto,
  pecasMix: inicial.pecasMix as Record<Peca, MixPeca>,
  midi: inicial.midi as Midi,
  pad: inicial.pad as PadCamada,
  tocando: false,
  carregando: false,
  erro: null as string | null,
  /** Posição que está soando (para destacar na tela). */
  compassoAtual: -1,
  acordeAtual: -1,
  /** Passo do compasso que está soando e a variação (0 = padrão) que cada peça da bateria toca nele. */
  passoAtual: -1,
  variacaoTocando: 0,
  /** Quantas vezes a base completa já tocou desde o início. */
  volta: 0,
});

/** Quem quiser saber quando algo da base muda (o salvamento automático do projeto aberto). */
let aoMudarBase: (() => void) | null = null;
export function aoMudarImproviso(fn: (() => void) | null) {
  aoMudarBase = fn;
}

export function salvarImproviso() {
  aoMudarBase?.();
  const { tom, bpm, metrica, levadas, sons, compassos, volumes, geral, batidasPorTempo, mix, mudos, grades, abaBateria, bateriaAuto, pecasMix, midi, pad } = improviso;
  localStorage.setItem(CHAVE, JSON.stringify({ versaoMix: 3, tom, bpm, metrica, levadas, sons, compassos, volumes, geral, batidasPorTempo, mix, mudos, grades, abaBateria, bateriaAuto, pecasMix, midiBatidas: midi, pad }));
}

/** Tudo o que a tela tem, para guardar numa base salva (o mesmo formato do salvamento no aparelho). */
export function capturarBaseImproviso(): unknown {
  const { tom, bpm, metrica, levadas, sons, compassos, volumes, geral, batidasPorTempo, mix, mudos, grades, abaBateria, bateriaAuto, pecasMix, midi, pad } = improviso;
  return JSON.parse(JSON.stringify({ versaoMix: 3, tom, bpm, metrica, levadas, sons, compassos, volumes, geral, batidasPorTempo, mix, mudos, grades, abaBateria, bateriaAuto, pecasMix, midiBatidas: midi, pad }));
}

/** Abre uma base salva: troca acordes, levada, sons e mix de uma vez (tocando ou não). */
export async function aplicarBaseImproviso(dados: unknown) {
  const p = lerPreferencias(dados);
  Object.assign(improviso, {
    tom: p.tom, bpm: p.bpm, metrica: p.metrica, levadas: p.levadas, sons: p.sons, compassos: p.compassos, volumes: p.volumes,
    geral: p.geral, batidasPorTempo: p.batidasPorTempo, mix: p.mix, mudos: p.mudos,
    grades: p.grades, abaBateria: p.abaBateria, bateriaAuto: p.bateriaAuto, pecasMix: p.pecasMix, midi: p.midi, pad: p.pad,
  });
  improviso.compassoAtual = -1;
  improviso.acordeAtual = -1;
  for (const k of ["comp", "baixo", "bateria", "metronomo"] as const) aplicarVolumeCanal(k);
  aplicarMixCanais();
  aplicarGeral();
  salvarImproviso();
  if (improviso.tocando) {
    try {
      await prepararInstrumentos();
    } catch {
      /* o erro já aparece na tela */
    }
  }
}

export function definirTomImproviso(t: number) {
  improviso.tom = ((Math.round(t) % 12) + 12) % 12;
  salvarImproviso();
}
export function ajustarTomImproviso(delta: number) {
  definirTomImproviso(improviso.tom + delta);
}
export function definirBpmImproviso(b: number) {
  improviso.bpm = Math.min(BPM_MAX_IMPROVISO, Math.max(BPM_MIN_IMPROVISO, Math.round(b)));
  salvarImproviso();
}
/** Reverb ou sustain de um instrumento; vale na hora. */
export function definirMixImproviso(canal: CanalBanda, chave: keyof MixCanal, v: number) {
  improviso.mix[canal][chave] = chave === "graves" || chave === "medios" || chave === "agudos" ? Math.min(12, Math.max(-12, Math.round(v))) : limitarVolume(v, MIX_PADRAO[canal][chave]);
  aplicarMixCanais();
  salvarImproviso();
}
export function definirBatidasPorTempoImproviso(n: 1 | 2 | 4) {
  improviso.batidasPorTempo = n;
  salvarImproviso();
}
export function definirMetricaImproviso(m: Metrica) {
  if (improviso.tocando && m !== improviso.metrica) {
    // Tocando: recomeça no início do próximo compasso da nova métrica, em vez de cair no meio de um compasso de outro tamanho.
    const novo = METRICAS.find((x) => x.id === m)!.passos;
    passoGlobal = Math.ceil(passoGlobal / novo) * novo;
  }
  improviso.metrica = m;
  salvarImproviso();
}
export function definirVolumeImproviso(canal: keyof Volumes, v: number) {
  improviso.volumes[canal] = limitarVolume(v, 0);
  aplicarVolumeCanal(canal);
  salvarImproviso();
}
function aplicarVolumeCanal(canal: keyof Volumes) {
  if (!canais) return;
  const mudo = canal !== "metronomo" && improviso.mudos[canal];
  canais[canal].gain.value = mudo ? 0 : improviso.volumes[canal] / 100;
}
export function alternarMudoImproviso(canal: CanalBanda) {
  improviso.mudos[canal] = !improviso.mudos[canal];
  aplicarVolumeCanal(canal);
  salvarImproviso();
}
/** Ajusta a mistura geral (volume e humanizar); vale na hora, mesmo tocando. */
export function definirGeralImproviso(chave: keyof Geral, v: number) {
  const n = Math.round(v);
  improviso.geral[chave] = limitarVolume(n, GERAL_PADRAO[chave]);
  aplicarGeral();
  salvarImproviso();
}
/** Carrega um modelo: os três instrumentos passam ao estilo e a grade da bateria é preenchida com o padrão e as variações dele. */
export function carregarModeloImproviso(id: IdEstilo) {
  for (const c of ["comp", "baixo", "bateria"] as const) improviso.levadas[c] = id;
  improviso.grades = gradesDeTodasMetricas(id);
  salvarImproviso();
}
/** Corte da última nota de cada instrumento em grade MIDI (só outra batida do mesmo instrumento a interrompe). */
/** Pad sob o piano: corte da última camada e o passo em que ela termina. */
let cortePad: ((quando: number) => void) | null = null;
let padAtePasso = 0;
const cortesMidi: Record<InstMidi, ((quando: number) => void) | null> = { baixo: null, comp: null };

/** Passa o que a levada automática toca para a grade editável (uma vez); depois o instrumento só toca a grade. */
export function converterMidiImproviso(inst: InstMidi) {
  improviso.midi[inst] = converterParaMidi(inst, improviso.levadas[inst], improviso.grades);
  salvarImproviso();
}
/** Descarta a grade do instrumento e volta ao arranjo automático. */
export function voltarAutomaticoMidiImproviso(inst: InstMidi) {
  improviso.midi[inst] = null;
  cortesMidi[inst] = null;
  salvarImproviso();
}
export function definirCelulaMidi(inst: InstMidi, aba: number, passo: number, celula: CelulaMidi | null) {
  const pad = improviso.midi[inst]?.[improviso.metrica][aba];
  if (!pad || passo < 0 || passo >= pad.length) return;
  pad[passo] = celula ? { ...celula } : null;
  salvarImproviso();
}
export function limparVariacaoMidi(inst: InstMidi, aba: number) {
  const pad = improviso.midi[inst]?.[improviso.metrica][aba];
  if (!pad) return;
  pad.fill(null);
  salvarImproviso();
}
export function copiarMidiParaVariacao(inst: InstMidi, aba: number) {
  const g = improviso.midi[inst]?.[improviso.metrica];
  if (!g || aba <= 0) return;
  g[aba] = g[0].map((c) => (c ? { ...c } : null));
  salvarImproviso();
}

/** Muda um passo da grade (aba 0 = padrão, 1 a 5 = variações, 6 = final) na métrica atual. */
export function definirPassoGrade(peca: Peca, aba: number, passo: number, valor: PassoGrade | null) {
  const gp = improviso.grades[improviso.metrica][peca];
  const pad = aba === 0 ? gp.base : gp.variacoes[aba - 1];
  if (!pad || passo < 0 || passo >= pad.length) return;
  pad[passo] = valor;
  salvarImproviso();
}
/** Esvazia a aba (padrão ou variação) nas três peças. */
export function limparVariacaoGrade(aba: number) {
  for (const peca of PECAS) {
    const gp = improviso.grades[improviso.metrica][peca.id];
    const pad = aba === 0 ? gp.base : gp.variacoes[aba - 1];
    if (pad) pad.fill(null);
  }
  salvarImproviso();
}
/** Esvazia o padrão e todas as variações (inclusive o Final) nas três peças, nesta métrica. */
export function limparTudoGrade() {
  for (let aba = 0; aba <= VARIACOES_POR_PECA; aba++) limparVariacaoGrade(aba);
}
/** Começa a variação a partir do padrão, nas três peças. */
export function copiarPadraoParaVariacao(aba: number) {
  if (aba < 1 || aba > VARIACOES_POR_PECA) return;
  for (const peca of PECAS) {
    const gp = improviso.grades[improviso.metrica][peca.id];
    gp.variacoes[aba - 1] = gp.base.map((c) => (c ? { ...c } : null));
  }
  salvarImproviso();
}
export function definirAbaBateriaImproviso(aba: number) {
  improviso.abaBateria = Math.min(VARIACOES_POR_PECA, Math.max(0, Math.round(aba)));
  salvarImproviso();
}
/** Nível e afinação de uma peça da bateria; valem no próximo toque. */
export function definirPecaMixImproviso(peca: Peca, chave: keyof MixPeca, v: number) {
  improviso.pecasMix[peca][chave] =
    chave === "nivel" ? limitarVolume(v, 100) : chave === "afinacao" ? limitarNumero(v, -AFINACAO_MAX, AFINACAO_MAX) : chave === "reverb" ? limitarNumero(v, 0, 100) : limitarNumero(v, -12, 12);
  aplicarMixPecas();
  salvarImproviso();
}
export function alternarBateriaAutoImproviso() {
  improviso.bateriaAuto = !improviso.bateriaAuto;
  salvarImproviso();
}
export async function definirPadImproviso(som: string) {
  improviso.pad.som = IDS_PAD.includes(som) ? som : "nenhum";
  cortePad = null;
  salvarImproviso();
  if (improviso.tocando && improviso.pad.som !== "nenhum") {
    try {
      await prepararInstrumentos();
    } catch {
      /* o erro já aparece na tela */
    }
  }
}
export function definirVolumePadImproviso(v: number) {
  improviso.pad.volume = limitarVolume(v, 60);
  salvarImproviso();
}

export async function definirSomImproviso(canal: CanalBanda, id: string) {
  improviso.sons[canal] = id;
  salvarImproviso();
  if (improviso.tocando) {
    try {
      await prepararInstrumentos();
    } catch {
      /* o erro já aparece na tela */
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Instrumentos gravados (amostras), com cópia local para funcionar offline depois do primeiro download.

interface Instrumento {
  start(e: { note: string | number; velocity?: number; time?: number; duration?: number }): unknown;
  stop(): void;
  ready: Promise<void>;
}

let ctx: AudioContext | null = null;
let armazenamento: InstanceType<typeof CacheSmplr> | null = null;
const instrumentos = new Map<string, Instrumento>();

function contexto(): AudioContext {
  // "playback": buffer de saída maior, mais folga para a CPU (reverbs e compressores) sem falhas de áudio. A latência
  // não importa aqui porque tudo é agendado com antecedência.
  if (!ctx) ctx = new AudioContext({ latencyHint: "playback" });
  return ctx;
}

// Mixer: cada grupo tem seu canal, com um pouco de reverb ("sala") e um compressor geral para colar tudo.
interface Canais {
  comp: GainNode;
  baixo: GainNode;
  bateria: GainNode;
  metronomo: GainNode;
}
let canais: Canais | null = null;
interface NosCanal {
  graves: BiquadFilterNode;
  medios: BiquadFilterNode;
  agudos: BiquadFilterNode;
  seco: GainNode;
  envio: GainNode;
  pedalEnvio: GainNode;
  compressor: DynamicsCompressorNode;
  makeup: GainNode;
}
/** Compressor de cada instrumento no ponto 50 do botão (o ajuste original). */
const COMPRESSOR_BASE: Record<CanalBanda, { limiar: number; razao: number; ganho: number }> = {
  comp: { limiar: -28, razao: 5, ganho: 0.8 },
  baixo: { limiar: -22, razao: 4, ganho: 0.75 },
  bateria: { limiar: -20, razao: 3, ganho: 1.8 },
};
/** Botão de 0 a 100: 0 quase não comprime, 50 é o ajuste original, 100 comprime bem forte (com ganho compensado). */
function parametrosCompressor(canal: CanalBanda, valor: number) {
  const b = COMPRESSOR_BASE[canal];
  const x = (valor - 50) / 50; // −1..1
  const limiar = b.limiar + (x < 0 ? -x * 18 : -x * 14);
  const razao = x < 0 ? 1 + (b.razao - 1) * (1 + x) : b.razao + x * 4;
  // O ganho compensado nunca passa do original: comprimir mais só atenua.
  const ganho = Math.min(b.ganho, b.ganho * Math.pow(10, ((b.limiar - limiar) * (x > 0 ? 0.3 : 0.12)) / 20));
  return { limiar, razao, ganho };
}
let nosGerais: { saida: GainNode; compressor: DynamicsCompressorNode; makeup: GainNode } | null = null;
const nosCanais: Partial<Record<CanalBanda, NosCanal>> = {};

/** Reverb (mistura seco/molhado em potência igual) e cauda de pedal de cada instrumento. */
function aplicarMixCanais() {
  for (const k of ["comp", "baixo", "bateria"] as const) {
    const n = nosCanais[k];
    if (!n) continue;
    n.graves.gain.value = improviso.mix[k].graves;
    n.medios.gain.value = improviso.mix[k].medios;
    n.agudos.gain.value = improviso.mix[k].agudos;
    const m = (improviso.mix[k].reverb / 100) * (Math.PI / 2);
    n.seco.gain.value = Math.cos(m);
    n.envio.gain.value = Math.sin(m) * 1.6;
    n.pedalEnvio.gain.value = (improviso.mix[k].sustain / 100) * 0.55;
    const pc = parametrosCompressor(k, improviso.mix[k].compressor);
    n.compressor.threshold.value = pc.limiar;
    n.compressor.ratio.value = pc.razao;
    n.makeup.gain.value = pc.ganho;
  }
  aplicarMixPecas();
}

interface NosPeca {
  entrada: GainNode;
  graves: BiquadFilterNode;
  agudos: BiquadFilterNode;
  seco: GainNode;
  envio: GainNode;
}
const nosPecas: Partial<Record<Peca, NosPeca>> = {};

/** Graves, agudos e reverb de cada peça da bateria (mesma mistura seco/molhado em potência igual dos instrumentos). */
function aplicarMixPecas() {
  for (const peca of PECAS) {
    const n = nosPecas[peca.id];
    if (!n) continue;
    const m = improviso.pecasMix[peca.id];
    n.graves.gain.value = m.graves;
    n.agudos.gain.value = m.agudos;
    const a = (m.reverb / 100) * (Math.PI / 2);
    n.seco.gain.value = Math.cos(a);
    n.envio.gain.value = Math.sin(a) * 1.6;
  }
}

function aplicarGeral() {
  if (!nosGerais) return;
  const g = improviso.geral;
  nosGerais.saida.gain.value = 0.9 * (g.volume / 100);
  // Compressor mestre: 0 quase não comprime, 50 é o ajuste original, 100 cola bem forte (com ganho compensado).
  const x = (g.compressor - 50) / 50;
  const limiar = -16 + (x < 0 ? -x * 14 : -x * 10);
  nosGerais.compressor.threshold.value = limiar;
  nosGerais.compressor.ratio.value = x < 0 ? 1 + 2 * (1 + x) : 3 + x * 3;
  nosGerais.makeup.gain.value = Math.min(1, Math.pow(10, ((-16 - limiar) * (x > 0 ? 0.3 : 0.12)) / 20));
}

function respostaSala(c: AudioContext, segundos: number, curva: number): AudioBuffer {
  const n = Math.floor(c.sampleRate * segundos);
  const b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, curva);
  }
  return b;
}

function mixer(): Canais {
  if (canais) return canais;
  const c = contexto();
  const geral = c.createGain();
  geral.gain.value = 0.9;
  const compressor = c.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 20;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.01;
  compressor.release.value = 0.2;
  const mestre = c.createGain();
  geral.connect(compressor).connect(mestre).connect(c.destination);
  const sala = c.createConvolver();
  sala.buffer = respostaSala(c, 2.3, 2.3);
  const salaSaida = c.createGain();
  sala.connect(salaSaida).connect(geral);
  // Só os médios e agudos vão para a sala (o grave não embola).
  const entradaSala = c.createBiquadFilter();
  entradaSala.type = "highpass";
  entradaSala.frequency.value = 180;
  entradaSala.connect(sala);
  // Cauda de pedal: uma sala longa e escura que prolonga o som, com envio próprio em cada instrumento.
  const pedalSala = c.createConvolver();
  pedalSala.buffer = respostaSala(c, 4.5, 1.5);
  const pedalFiltro = c.createBiquadFilter();
  pedalFiltro.type = "lowpass";
  pedalFiltro.frequency.value = 3200;
  const pedalSaida = c.createGain();
  pedalFiltro.connect(pedalSala).connect(pedalSaida).connect(geral);
  nosGerais = { saida: geral, compressor, makeup: mestre };
  aplicarGeral();
  // Piano, baixo e bateria passam por um compressor próprio: nivela as notas e alonga a cauda.
  const compressorCanal = (limiar: number, razao: number, ganhoFinal: number) => {
    const k = c.createDynamicsCompressor();
    k.threshold.value = limiar;
    k.knee.value = 18;
    k.ratio.value = razao;
    k.attack.value = 0.006;
    k.release.value = 0.35;
    const g = c.createGain();
    g.gain.value = ganhoFinal;
    k.connect(g);
    return { entrada: k, saida: g };
  };
  const canal = (nome: CanalBanda | null) => {
    const g = c.createGain();
    let saida: AudioNode = g;
    let k: ReturnType<typeof compressorCanal> | null = null;
    if (nome) {
      const b = COMPRESSOR_BASE[nome];
      k = compressorCanal(b.limiar, b.razao, b.ganho);
      g.connect(k.entrada);
      saida = k.saida;
    }
    if (nome) {
      // Equalização do instrumento (graves, médios, agudos) antes da mistura seco/molhado.
      const graves = c.createBiquadFilter();
      graves.type = "lowshelf";
      graves.frequency.value = 120;
      const medios = c.createBiquadFilter();
      medios.type = "peaking";
      medios.frequency.value = 1000;
      medios.Q.value = 0.7;
      const agudos = c.createBiquadFilter();
      agudos.type = "highshelf";
      agudos.frequency.value = 6000;
      saida.connect(graves).connect(medios).connect(agudos);
      const seco = c.createGain();
      const envio = c.createGain();
      const pedalEnvio = c.createGain();
      agudos.connect(seco).connect(geral);
      agudos.connect(envio).connect(entradaSala);
      agudos.connect(pedalEnvio).connect(pedalFiltro);
      nosCanais[nome] = { graves, medios, agudos, seco, envio, pedalEnvio, compressor: k!.entrada, makeup: k!.saida };
    } else {
      // O metrônomo fica seco, fora do volume geral e do compressor mestre: tem só o próprio volume.
      const fixo = c.createGain();
      fixo.gain.value = 0.9;
      saida.connect(fixo).connect(c.destination);
    }
    return g;
  };
  canais = {
    comp: canal("comp"),
    baixo: canal("baixo"),
    bateria: canal("bateria"),
    metronomo: canal(null),
  };
  // Cada peça da bateria tem uma mesinha própria (graves, agudos e envio de reverb) antes de entrar no canal da bateria.
  for (const peca of PECAS) {
    const entrada = c.createGain();
    const graves = c.createBiquadFilter();
    graves.type = "lowshelf";
    graves.frequency.value = 120;
    const agudos = c.createBiquadFilter();
    agudos.type = "highshelf";
    agudos.frequency.value = 6000;
    const seco = c.createGain();
    const envio = c.createGain();
    entrada.connect(graves).connect(agudos);
    agudos.connect(seco).connect(canais.bateria);
    agudos.connect(envio).connect(entradaSala);
    nosPecas[peca.id] = { entrada, graves, agudos, seco, envio };
  }
  aplicarMixCanais();
  for (const k of ["comp", "baixo", "bateria", "metronomo"] as const) aplicarVolumeCanal(k);
  return canais;
}

/** Afinação por nota MIDI a partir do ajuste por peça de bateria do som escolhido. */
function afinacaoPorNota(afina?: Partial<Record<SomBateria, number>>): Record<number, number> | undefined {
  if (!afina) return undefined;
  const r: Record<number, number> = {};
  for (const [peca, st] of Object.entries(afina)) r[NOTA_GM[peca as SomBateria]] = st as number;
  return r;
}

const intervalo = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);

function criarFonte(f: FonteSom, destino: GainNode, faixa: CanalBanda, afina?: Partial<Record<SomBateria, number>>): Instrumento {
  armazenamento ??= new CacheSmplr("fitforge-smplr");
  const c = contexto();
  const notas = faixa === "comp" ? intervalo(46, 78) : faixa === "baixo" ? intervalo(26, 52) : Object.values(NOTA_GM);
  switch (f.tipo) {
    case "piano":
      return new SplendidGrandPiano(c, {
        storage: armazenamento,
        destination: destino,
        volume: 105,
        notesToLoad: { notes: notas, velocityRange: [30, 110], fallback: "nearest" },
      }) as unknown as Instrumento;
    case "salamander": {
      const base = "https://tonejs.github.io/audio/salamander/";
      const buffers: Record<string, string> = {};
      for (const n of ["A", "C", "D#", "F#"]) for (let o = 0; o <= 8; o++) {
        const nota = n + o;
        if ((n === "A" && o > 7) || (n !== "A" && o < 1) || (o === 8 && n !== "C")) continue;
        buffers[nota] = base + n.replace("#", "s") + o + ".mp3";
      }
      return new Sampler(c, { buffers, storage: armazenamento, destination: destino, volume: 100 }) as unknown as Instrumento;
    }
    case "ep":
      return new ElectricPiano(c, { instrument: f.nome, storage: armazenamento, destination: destino, volume: 105 }) as unknown as Instrumento;
    case "gm":
      return new InstrumentoSf2(c, destino, { banco: f.banco, programa: f.programa, notas, volume: faixa === "bateria" ? 120 : faixa === "baixo" ? 125 : 105, afinacao: afinacaoPorNota(afina), releaseMin: faixa === "comp" ? () => 0.35 + (improviso.mix.comp.sustain / 100) * 2.2 : faixa === "baixo" ? () => 0.1 + (improviso.mix.baixo.sustain / 100) * 1.1 : undefined }) as unknown as Instrumento;
    case "sf":
      return new Soundfont(c, {
        kit: "MusyngKite",
        instrument: f.nome,
        storage: armazenamento,
        destination: destino,
        volume: faixa === "comp" ? 100 : 112,
        notesToLoad: { notes: notas, fallback: "nearest" },
      }) as unknown as Instrumento;
  }
}

let entradaPeso: GainNode | null = null;
/** Cadeia do baixo "pesado": realce de graves + saturação suave, depois o canal normal do baixo. */
function cadeiaPeso(): GainNode {
  if (entradaPeso) return entradaPeso;
  const c = contexto();
  const entrada = c.createGain();
  const grave = c.createBiquadFilter();
  grave.type = "lowshelf";
  grave.frequency.value = 120;
  grave.gain.value = 7;
  const forma = c.createWaveShaper();
  const curva = new Float32Array(1024);
  for (let i = 0; i < curva.length; i++) {
    const x = (i / (curva.length - 1)) * 2 - 1;
    curva[i] = Math.tanh(x * 2.2) / Math.tanh(2.2);
  }
  forma.curve = curva;
  const corte = c.createBiquadFilter();
  corte.type = "lowpass";
  corte.frequency.value = 3500;
  const saida = c.createGain();
  saida.gain.value = 0.85;
  entrada.connect(grave).connect(forma).connect(corte).connect(saida).connect(mixer().baixo);
  entradaPeso = entrada;
  return entrada;
}

let entradaPalco: GainNode | null = null;
/** Cadeia do piano "de palco": menos barro nos graves, médios definidos, brilho e compressão leve, depois o canal do piano. */
function cadeiaPalco(): GainNode {
  if (entradaPalco) return entradaPalco;
  const c = contexto();
  const entrada = c.createGain();
  const grave = c.createBiquadFilter();
  grave.type = "lowshelf";
  grave.frequency.value = 180;
  grave.gain.value = -3;
  const medio = c.createBiquadFilter();
  medio.type = "peaking";
  medio.frequency.value = 2800;
  medio.Q.value = 0.8;
  medio.gain.value = 3.5;
  const agudo = c.createBiquadFilter();
  agudo.type = "highshelf";
  agudo.frequency.value = 7500;
  agudo.gain.value = 3;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.ratio.value = 3;
  comp.attack.value = 0.008;
  comp.release.value = 0.2;
  entrada.connect(grave).connect(medio).connect(agudo).connect(comp).connect(mixer().comp);
  entradaPalco = entrada;
  return entrada;
}

function fonte(som: Som, faixa: CanalBanda): Instrumento {
  const chave = `${faixa}:${som.id}`;
  let i = instrumentos.get(chave);
  if (!i) {
    i = criarFonte(som.fonte, som.pesado ? cadeiaPeso() : som.palco ? cadeiaPalco() : mixer()[faixa], faixa, som.afina);
    instrumentos.set(chave, i);
  }
  return i;
}

function trio() {
  const f = (canal: CanalBanda) => {
    const som = somPorId(canal, improviso.sons[canal]);
    return fonte(som, canal);
  };
  const pad = improviso.pad.som !== "nenhum" ? fonte(somPorId("comp", improviso.pad.som), "comp") : null;
  return { comp: f("comp"), baixo: f("baixo"), bateria: f("bateria"), pad };
}

async function prepararInstrumentos(): Promise<void> {
  improviso.carregando = true;
  improviso.erro = null;
  try {
    const t = trio();
    await Promise.all([t.comp.ready, t.baixo.ready, t.bateria.ready, t.pad?.ready]);
  } catch {
    improviso.erro = "Não deu para carregar os instrumentos. Conecte à internet na primeira vez para baixá-los.";
    throw new Error("instrumentos");
  } finally {
    improviso.carregando = false;
  }
}

/** Clique do metrônomo (oscilador curto), pelo canal próprio do mixer. */
function clique(tempo: number, acento: boolean, suave = false) {
  const c = contexto();
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.frequency.value = acento ? 1600 : suave ? 800 : 1000;
  env.gain.setValueAtTime(suave ? 0.45 : 0.9, tempo);
  env.gain.exponentialRampToValueAtTime(0.001, tempo + 0.04);
  osc.connect(env).connect(mixer().metronomo);
  osc.start(tempo);
  osc.stop(tempo + 0.05);
}

/** Humanização: o quanto a banda toca solta (0 a 1). Mexe em tempo de cada nota, força, duração, afinação e andamento. */
const hum = () => improviso.geral.humano / 100;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** Cada músico "puxa" ou "arrasta" um pouco, e isso muda devagar (passeio aleatório, em segundos). */
const deriva = { comp: 0, baixo: 0, bateria: 0 };
/** Posição típica em relação à bateria: baixo um pouco depois, acordes ainda mais atrás. */
const FOLGA = { comp: 0.011, baixo: 0.006, bateria: 0 };
function atualizarDeriva() {
  for (const k of ["comp", "baixo", "bateria"] as const) deriva[k] = Math.max(-0.012, Math.min(0.014, deriva[k] * 0.82 + gauss() * 0.003 * hum()));
}
/** Momento de uma nota em relação à grade (s). */
const momento = (canal: "comp" | "baixo" | "bateria") => gauss() * 0.0045 * hum() + deriva[canal] + FOLGA[canal] * hum();
/** Força (1–127) com variação de nota para nota e uma energia que oscila devagar. */
let energia = 1;
const forca = (v: number, escala: number) =>
  Math.min(127, Math.max(1, Math.round(v * escala * energia * (1 + (Math.random() - 0.5) * 0.5 * hum()))));
/** Pequena variação de afinação (centésimos) para as notas repetidas não soarem idênticas. */
const afinar = (cents: number) => gauss() * cents * hum();

// ---------------------------------------------------------------------------------------------
// Agendador: usa o relógio do AudioContext com antecedência, como no metrônomo.

/** Com o app na frente agenda 0,25 s adiante (edições na grade soam logo); no segundo plano, 2 s, para o som não
 *  falhar se o sistema atrasar o relógio. */
const ANTECEDENCIA_S = 0.25;
const ANTECEDENCIA_FUNDO_S = 2;
const PASSO_TIMER_MS = 25;

let pararRelogio: (() => void) | null = null;
let passoGlobal = 0;
let memoria = novaMemoria();
let proximoTempo = 0;
let travaTela: WakeLockSentinel | null = null;
const avisos = new Set<ReturnType<typeof setTimeout>>();

function agendarEm(tempo: number, fn: () => void) {
  const c = contexto();
  const t = setTimeout(
    () => {
      avisos.delete(t);
      fn();
    },
    Math.max(0, (tempo - c.currentTime) * 1000),
  );
  avisos.add(t);
}

/** Último acorde preenchido antes deste compasso (circular). */
function acordeAnterior(indice: number): Acorde | null {
  const n = improviso.compassos.length;
  for (let k = 1; k <= n; k++) {
    const c = improviso.compassos[(((indice - k) % n) + n) % n];
    for (let s = CAIXAS_POR_COMPASSO - 1; s >= 0; s--) if (c.acordes[s]) return c.acordes[s];
  }
  return null;
}

/** Variação de cada peça da bateria no compasso que está tocando (0 = padrão, 1 a 5 = variações, 6 = final). */
let barraEscolhida = -1;
let metricaEscolhida: Metrica = "4/4";
let hitsDoCompasso: HitBateria[] = [];
let escolhaDoCompasso: Record<Peca, number> = { chimbal: 0, caixa: 0, bumbo: 0 };
/** Onde a base está na barra tocada: com compassos marcados para repetir, só eles rodam, em ordem. */
function posicaoNaBase(marcaBarra: number) {
  const n = improviso.compassos.length;
  const marcados: number[] = [];
  improviso.compassos.forEach((c, i) => c.repetir && marcados.push(i));
  if (!marcados.length) return { indice: marcaBarra % n, proximo: (marcaBarra + 1) % n, tamanho: n, volta: Math.floor(marcaBarra / n), posicao: marcaBarra % n };
  const k = marcados.length;
  return { indice: marcados[marcaBarra % k], proximo: marcados[(marcaBarra + 1) % k], tamanho: k, volta: Math.floor(marcaBarra / k), posicao: marcaBarra % k };
}

function sortearBateria(marcaBarra: number) {
  // As três peças andam juntas na mesma variação. Manual: a aba escolhida. Automático: o último compasso da base toca a
  // finalização; nos demais, metade das vezes o padrão e no resto uma das variações (o primeiro compasso é sempre o padrão).
  // Variações sem nenhuma nota (nem na finalização) são desconsideradas no automático.
  const pos = posicaoNaBase(marcaBarra);
  const total = pos.tamanho;
  const grades = improviso.grades[improviso.metrica];
  const ultimo = total >= 2 && pos.posicao === total - 1 && !variacaoVazia(grades, ABA_FINAL);
  const candidatas: number[] = [];
  for (let e = 1; e < ABA_FINAL; e++) if (!variacaoVazia(grades, e)) candidatas.push(e);
  // Variação presa ao compasso: manda sobre o ajuste geral.
  const presa = improviso.compassos[pos.indice]?.variacao;
  const todas: number[] = [];
  for (let e = 0; e < ABA_FINAL; e++) if (!variacaoVazia(grades, e)) todas.push(e);
  const v = typeof presa === "number"
    ? presa
    : presa === "a"
      ? todas.length
        ? todas[Math.floor(Math.random() * todas.length)]
        : 0
      : !improviso.bateriaAuto
    ? improviso.abaBateria
    : ultimo
      ? ABA_FINAL
      : marcaBarra === 0 || !candidatas.length || Math.random() < 0.5
        ? 0
        : candidatas[Math.floor(Math.random() * candidatas.length)];
  const escolha: Record<Peca, number> = { chimbal: v, caixa: v, bumbo: v };
  escolhaDoCompasso = escolha;
  hitsDoCompasso = hitsDaGrade(improviso.grades[improviso.metrica], escolha);
}

/** Quantos passos (semicolcheias) o acorde entra antes do tempo da caixa: colcheia = 2, semicolcheia = 1. */
function passosAntes(a: Acorde): number {
  return a.ant === "s" ? 1 : a.ant ? 2 : 0;
}

function agendarPasso(tempo: number, duracaoPasso: number) {
  const m = METRICAS.find((x) => x.id === improviso.metrica)!;
  const estComp = estiloPorId(improviso.levadas.comp);
  const estBateria = estiloPorId(improviso.levadas.bateria);
  const marcaBarra = Math.floor(passoGlobal / m.passos);
  // No modo manual a bateria é refeita a cada passo, para a edição e a troca de aba valerem na hora.
  // O compasso com variação aleatória sorteia uma vez só, quando começa (senão trocaria a cada passo).
  const sorteiaSempre = !improviso.bateriaAuto && improviso.compassos[posicaoNaBase(marcaBarra).indice]?.variacao !== "a";
  if (marcaBarra !== barraEscolhida || metricaEscolhida !== improviso.metrica || sorteiaSempre) {
    barraEscolhida = marcaBarra;
    metricaEscolhida = improviso.metrica;
    sortearBateria(marcaBarra);
  }
  const pad = { bateria: hitsDoCompasso, comp: compDosBumbos(hitsDoCompasso, m.passos) };
  const total = improviso.compassos.length;
  const posBase = posicaoNaBase(marcaBarra);
  const volta = posBase.volta;
  const indiceCompasso = posBase.indice;
  const p = passoGlobal % m.passos;
  // Marcador que anda pela grade da bateria, na hora em que o passo soa.
  const escolhaAgora = escolhaDoCompasso.chimbal;
  agendarEm(tempo, () => {
    improviso.passoAtual = p;
    improviso.variacaoTocando = escolhaAgora;
  });
  const compasso = improviso.compassos[indiceCompasso];
  const proxCompasso = improviso.compassos[posBase.proximo];

  // Mudanças de acorde que valem neste compasso, ordenadas pelo passo em que realmente entram.
  // Acorde antecipado entra 2 passos (uma colcheia) antes; na caixa 1 isso cai no fim do compasso anterior.
  interface Mudanca {
    eff: number;
    acorde: Acorde;
    barra: number;
    slot: number;
    inicia: boolean;
  }
  const mudancas: Mudanca[] = [];
  compasso.acordes.forEach((a, s) => {
    if (!a) return;
    const base = inicioCaixa(s, improviso.metrica);
    if (a.ant && s === 0) mudancas.push({ eff: 0, acorde: a, barra: indiceCompasso, slot: s, inicia: false });
    else mudancas.push({ eff: Math.max(0, base - passosAntes(a)), acorde: a, barra: indiceCompasso, slot: s, inicia: true });
  });
  const cabeca = proxCompasso.acordes[0];
  if (cabeca?.ant) mudancas.push({ eff: m.passos - passosAntes(cabeca), acorde: cabeca, barra: posBase.proximo, slot: 0, inicia: true });
  mudancas.sort((x, y) => x.eff - y.eff);

  let vigente: Mudanca | null = null;
  for (const x of mudancas) if (x.eff <= p) vigente = x;
  const acorde: Acorde | null = vigente?.acorde ?? acordeAnterior(indiceCompasso);
  // Sem nenhum acorde preenchido a bateria toca do mesmo jeito (baixo e piano esperam o primeiro acorde).
  const eInicio = !!acorde && !!vigente && vigente.inicia && vigente.eff === p;
  const seguinte = mudancas.find((x) => x.eff > p);
  const fimAcorde = seguinte ? seguinte.eff : m.passos;
  const ativo = vigente && vigente.barra === indiceCompasso ? vigente.slot : -1;

  if (p % 4 === 0) {
    atualizarDeriva();
    energia = Math.max(0.88, Math.min(1.1, energia + gauss() * 0.03 * hum() + (1 - energia) * 0.2));
  }
  const balanco = estBateria.swing && improviso.metrica === "4/4" && p % 4 === 2 ? duracaoPasso * 0.67 : 0;
  const t = tempo + balanco;
  const { comp, baixo, bateria, pad: padInst } = trio();

  if (eInicio || p === 0) {
    const barraAtual = eInicio && vigente ? vigente.barra : indiceCompasso;
    const slotAtual = eInicio && vigente ? vigente.slot : ativo;
    agendarEm(tempo, () => {
      improviso.compassoAtual = barraAtual;
      improviso.acordeAtual = slotAtual;
      improviso.volta = volta;
    });
  }

  // Metrônomo: um clique por pulso (6/8 sente em 2), mais agudo no início do compasso. Mudo por padrão.
  const pulsos = improviso.metrica === "6/8" ? [0, 6] : improviso.metrica === "3/4" ? [0, 4, 8] : [0, 4, 8, 12];
  if (improviso.volumes.metronomo > 0 && pulsos.includes(p)) {
    // Batidas por tempo: o primeiro clique é o do pulso; os demais dividem o pulso em partes iguais, mais suaves.
    const tamanhoPulso = improviso.metrica === "6/8" ? 6 : 4;
    const n = improviso.batidasPorTempo;
    for (let j = 0; j < n; j++) clique(tempo + (j * tamanhoPulso * duracaoPasso) / n, j === 0 && p === 0, j > 0);
  }

  const saida: SaidaPasso = acorde
    ? arranjarPasso(
        {
          estiloComp: improviso.levadas.comp,
          estiloBaixo: improviso.levadas.baixo,
          metrica: improviso.metrica,
          tom: improviso.tom,
          passo: p,
          passosCompasso: m.passos,
          barra: indiceCompasso,
          acorde,
          eInicio,
          fimAcorde,
          baseComp: pad.comp,
          baseBateria: pad.bateria,
          mem: memoria,
        },
        volta,
      )
    : { bateria: bateriaSemAcorde(pad.bateria, p, indiceCompasso, volta), comp: null, baixo: null };

  for (const h of saida.bateria) {
    // A bateria toca exatamente o que está desenhado na grade: nada some nem é acrescentado.
    const atrasoPeca = h.som === "snare" ? 0.008 * hum() : h.som === "hihat-closed" && p % 4 === 2 ? -0.003 * hum() : 0;
    bateria.start({
      note: NOTA_GM[h.som],
      time: t + Math.max(-0.01, momento("bateria") + atrasoPeca),
      velocity: forca(h.vel * (improviso.pecasMix[pecaDoSom(h.som)].nivel / 100), 110),
      detune: improviso.pecasMix[pecaDoSom(h.som)].afinacao + afinar(h.som === "kick" ? 5 : 11),
      destino: nosPecas[pecaDoSom(h.som)]?.entrada,
    } as Parameters<typeof bateria.start>[0]);
  }

  // Camada de pad: entra a cada troca de acorde (ou quando a anterior acabou), segura o acorde sem a fundamental
  // e é cortada pela troca seguinte (o release do piano deixa as duas se misturarem).
  if (padInst && acorde && improviso.pad.volume > 0 && (eInicio || passoGlobal >= padAtePasso)) {
    const raiz = (((improviso.tom + acorde.g) % 12) + 12) % 12;
    const todas = notasDoAcorde(improviso.levadas.comp, improviso.tom, acorde, memoria);
    const sem = todas.filter((n) => n % 12 !== raiz);
    const notas = sem.length >= 2 ? sem : todas;
    const passos = eInicio ? Math.max(1, fimAcorde - p) + 1 : m.passos - p + 1;
    padAtePasso = passoGlobal + passos - 1;
    const inicioPad = t + momento("comp");
    cortePad?.(inicioPad);
    const cortes: ((q: number) => void)[] = [];
    for (const nota of notas) {
      const r = padInst.start({
        note: nota,
        time: inicioPad,
        duration: passos * duracaoPasso,
        velocity: forca(0.8 * (improviso.pad.volume / 100), 110),
      } as Parameters<typeof padInst.start>[0]);
      if (typeof r === "function") cortes.push(r as (q: number) => void);
    }
    cortePad = (q) => cortes.forEach((f) => f(q));
  }

  // Baixo e piano em grade MIDI: tocam só o que está na grade da variação deste compasso (variação vazia = instrumento mudo)
  // e uma nota segura até outra batida do mesmo instrumento cortá-la (ou até acabar a duração escolhida).
  for (const inst of INSTRUMENTOS_MIDI) {
    const grade = improviso.midi[inst];
    if (!grade) continue;
    if (inst === "baixo") saida.baixo = null;
    else saida.comp = null;
    const cel = acorde ? grade[improviso.metrica][escolhaDoCompasso.chimbal]?.[p] : null;
    if (!acorde || !cel) continue;
    const passosNota = Math.min(cel.dur, batidasPorCompasso(improviso.metrica)) * passosPorBatida(improviso.metrica);
    const segundos = passosNota * duracaoPasso * 0.985;
    const vel = Math.min(1, cel.vel * intensidade(indiceCompasso, volta));
    const inicio = t + momento(inst);
    cortesMidi[inst]?.(inicio);
    if (inst === "baixo") {
      const r = baixo.start({
        note: notaDoBaixo((((improviso.tom + acorde.g) % 12) + 12) % 12, cel.iv, cel.oit),
        time: inicio,
        duration: segundos,
        velocity: forca(vel, 110),
        detune: afinar(3),
      } as Parameters<typeof baixo.start>[0]);
      cortesMidi.baixo = typeof r === "function" ? (r as (q: number) => void) : null;
    } else {
      const notas = notasDoAcorde(improviso.levadas.comp, improviso.tom, acorde, memoria);
      const ordem = p % 4 === 0 ? notas : [...notas].reverse();
      const fim: ((q: number) => void)[] = [];
      ordem.forEach((nota, i) => {
        const topo = nota === Math.max(...notas) ? 1.06 : 0.96;
        const r = comp.start({
          note: nota,
          time: inicio + i * estComp.arpejo * (1 + gauss() * 0.25 * hum()),
          duration: segundos,
          velocity: forca(vel * topo, 125),
          detune: afinar(4),
        } as Parameters<typeof comp.start>[0]);
        if (typeof r === "function") fim.push(r as (q: number) => void);
      });
      cortesMidi.comp = (q) => fim.forEach((f) => f(q));
    }
  }

  if (saida.comp) {
    const { notas, dur, vel, dir } = saida.comp;
    const ordem = dir === "u" ? [...notas].reverse() : notas;
    // Sustain de pedal: a nota segura além do valor escrito, até perto do próximo acorde.
    // Ligado: segura até o fim do acorde e entra um passo no seguinte, para o som não morrer entre uma batida e outra.
    // Funk e reggae são percussivos e ficam curtos.
    const percussivo = ["funk", "paralamas"].includes(improviso.levadas.comp);
    const sustentado = percussivo ? Math.min(dur * 1.8, Math.max(dur, fimAcorde - p + 0.5)) : Math.max(dur, fimAcorde - p + 1);
    const segundos = sustentado * duracaoPasso * (0.98 - Math.random() * 0.06 * hum());
    const base = momento("comp");
    ordem.forEach((nota, i) => {
      // A voz mais aguda soa um pouco mais forte (é a melodia do acorde) e o espaço entre as notas varia.
      const topo = i === ordem.length - 1 ? 1.06 : 0.96;
      comp.start({
        note: nota,
        time: t + base + i * estComp.arpejo * (1 + gauss() * 0.25 * hum()),
        duration: segundos,
        velocity: forca(vel * topo, 125),
        detune: afinar(4),
      } as Parameters<typeof comp.start>[0]);
    });
  }

  if (saida.baixo) {
    baixo.start({
      note: saida.baixo.nota,
      time: t + momento("baixo"),
      duration: saida.baixo.dur * duracaoPasso * (0.95 - Math.random() * 0.08 * hum()),
      velocity: forca(saida.baixo.vel, 110),
      detune: afinar(3),
    } as Parameters<typeof baixo.start>[0]);
  }
}

function tique() {
  const c = contexto();
  // O andamento "respira": oscila de leve ao longo da música, como quem toca junto e não como relógio.
  const respiro = 1 + hum() * (0.008 * Math.sin(passoGlobal / 41) + 0.004 * Math.sin(passoGlobal / 17));
  const duracaoPasso = (60 / improviso.bpm / 4) * respiro; // semicolcheia; o BPM é de semínima
  const antecedencia = document.visibilityState === "hidden" ? ANTECEDENCIA_FUNDO_S : ANTECEDENCIA_S;
  while (proximoTempo < c.currentTime + antecedencia) {
    agendarPasso(proximoTempo, duracaoPasso);
    proximoTempo += duracaoPasso;
    passoGlobal++;
  }
}

async function pedirTravaTela() {
  try {
    if ("wakeLock" in navigator) travaTela = await navigator.wakeLock.request("screen");
  } catch {
    /* sem suporte ou negado: segue sem */
  }
}

export async function iniciarImproviso() {
  if (improviso.tocando || improviso.carregando) return;
  try {
    const c = contexto();
    if (c.state === "suspended") await c.resume();
    await prepararInstrumentos();
  } catch {
    return;
  }
  passoGlobal = 0;
  barraEscolhida = -1;
  memoria = novaMemoria();
  cortesMidi.baixo = null;
  cortesMidi.comp = null;
  cortePad = null;
  padAtePasso = 0;
  improviso.volta = 0;
  improviso.compassoAtual = -1;
  improviso.acordeAtual = -1;
  proximoTempo = contexto().currentTime + 0.12;
  improviso.tocando = true;
  tique();
  pararRelogio = iniciarRelogio(PASSO_TIMER_MS, tique);
  void pedirTravaTela();
  iniciarSegundoPlano("Improviso", "Tocando a base");
}

// Ao voltar para o app (ou ao sair dele), garante que o áudio não ficou suspenso e a trava de tela volta.
document.addEventListener("visibilitychange", () => {
  if (!improviso.tocando) return;
  const c = contexto();
  if (c.state === "suspended") void c.resume();
  // O sistema solta a trava de tela ao ir para o segundo plano: ao voltar, pede de novo.
  if (document.visibilityState === "visible" && (!travaTela || travaTela.released)) void pedirTravaTela();
});

export function pararImproviso() {
  pararRelogio?.();
  pararRelogio = null;
  pararSegundoPlano();
  for (const t of avisos) clearTimeout(t);
  avisos.clear();
  for (const i of instrumentos.values()) i.stop();
  cortesMidi.baixo = null;
  cortesMidi.comp = null;
  cortePad = null;
  improviso.tocando = false;
  improviso.compassoAtual = -1;
  improviso.acordeAtual = -1;
  improviso.passoAtual = -1;
  void travaTela?.release().catch(() => {});
  travaTela = null;
}

export function alternarImproviso() {
  if (improviso.tocando) pararImproviso();
  else void iniciarImproviso();
}

// ---------------------------------------------------------------------------------------------
// Edição da base

/** Projeto novo: quatro compassos em branco (o tom, o andamento e a bateria ficam como estão). */
export function novaBaseImproviso() {
  improviso.compassos = Array.from({ length: 4 }, () => compassoVazio(CAIXAS_POR_COMPASSO));
  salvarImproviso();
}
export function adicionarCompassoImproviso() {
  improviso.compassos.push(compassoVazio(CAIXAS_POR_COMPASSO));
  salvarImproviso();
}
export function removerCompassoImproviso(i: number) {
  if (improviso.compassos.length <= 1) return;
  improviso.compassos.splice(i, 1);
  salvarImproviso();
}
export function duplicarCompassoImproviso(i: number) {
  const c = improviso.compassos[i];
  if (!c) return;
  improviso.compassos.splice(i + 1, 0, { acordes: c.acordes.map((a) => (a ? { ...a } : null)), ...(c.variacao !== undefined ? { variacao: c.variacao } : {}) });
  salvarImproviso();
}
/** Marca ou desmarca o compasso para a base ficar repetindo só os marcados. */
export function alternarRepetirCompassoImproviso(i: number) {
  const c = improviso.compassos[i];
  if (!c) return;
  if (c.repetir) delete c.repetir;
  else c.repetir = true;
  salvarImproviso();
}
/** Prende uma variação da bateria a um compasso (null volta a seguir o ajuste geral). */
export function definirVariacaoCompassoImproviso(i: number, v: number | "a" | null) {
  const c = improviso.compassos[i];
  if (!c) return;
  if (v === null) delete c.variacao;
  else c.variacao = v;
  salvarImproviso();
}
export function definirAcordeImproviso(i: number, j: number, a: Acorde | null) {
  const c = improviso.compassos[i];
  if (!c) return;
  const antes = c.acordes[j];
  c.acordes[j] = a ? { ...a, ...(antes?.ant ? { ant: antes.ant } : {}) } : null;
  salvarImproviso();
}
export function alternarAnteciparImproviso(i: number, j: number) {
  const a = improviso.compassos[i]?.acordes[j];
  if (!a) return;
  // Cada toque passa ao próximo: no tempo, uma colcheia antes, uma semicolcheia antes.
  if (!a.ant) a.ant = true;
  else if (a.ant === true) a.ant = "s";
  else delete a.ant;
  salvarImproviso();
}
