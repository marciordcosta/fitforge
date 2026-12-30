import { arranjarPasso, novaMemoria } from "./arranjo";
import { compDosBumbos, hitsDaGrade, METRICAS, type Grades, type IdEstilo, type Metrica } from "./estilos";

/** Edição em grade (estilo MIDI) do baixo e do piano. O baixo guarda cada nota como intervalo a partir da fundamental
 * do acorde (por isso acompanha as trocas de acorde e de tom); o piano toca o acorde inteiro. */

export type InstMidi = "baixo" | "comp";
export const INSTRUMENTOS_MIDI: InstMidi[] = ["baixo", "comp"];

export interface CelulaMidi {
  /** Semitons acima da fundamental (0 a 11); no piano não é usado. */
  iv: number;
  /** Oitava em relação à nota-base do baixo (−1, 0 ou +1); no piano não é usado. */
  oit: number;
  /** 0 = curta; 1 em diante = quantas batidas (tempos) segura. Só uma nova batida do mesmo instrumento corta. */
  dur: number;
  vel: number;
}
export type PadraoMidi = (CelulaMidi | null)[];
/** Por métrica, 7 padrões: variações 1 a 6 (0 a 5) e a finalização (6). */
export type GradeMidi = Record<Metrica, PadraoMidi[]>;
export type Midi = Record<InstMidi, GradeMidi | null>;

/** Durações oferecidas, em batidas (4 batidas = 1 compasso em 4/4 e 3/4; 6/8 tem 2 batidas por compasso). */
export const batidasPorCompasso = (m: Metrica) => (m === "4/4" ? 4 : m === "3/4" ? 3 : 2);
/** Durações oferecidas: curta e 1 batida até o compasso inteiro (1/4 … 4/4 no 4/4). */
export const duracoesDe = (m: Metrica) => [0, ...Array.from({ length: batidasPorCompasso(m) }, (_, i) => i + 1)];
export const nomeDuracao = (d: number, m: Metrica) => (d === 0 ? "Curta" : `${d}/${batidasPorCompasso(m) === 4 ? 4 : batidasPorCompasso(m) === 3 ? 4 : 2}`);
/** Passos (semicolcheias) de uma batida. */
export const passosPorBatida = (m: Metrica) => (m === "6/8" ? 6 : 4);
export const NOMES_INTERVALO = ["R", "♭2", "2", "♭3", "3", "4", "♭5", "5", "♭6", "6", "♭7", "7"];

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const RAIZ_BAIXO = 33; // a fundamental cai entre 33 e 44 (A1 a G#2); a oitava −1 chega ao E1 do baixo
const FAIXA_BAIXO: [number, number] = [26, 52];

/** Nota MIDI do baixo para a fundamental `raiz` (classe de altura), o intervalo e a oitava. */
export function notaDoBaixo(raiz: number, iv: number, oit: number): number {
  let n = RAIZ_BAIXO + mod12(raiz - RAIZ_BAIXO) + iv + 12 * oit;
  while (n < FAIXA_BAIXO[0]) n += 12;
  while (n > FAIXA_BAIXO[1]) n -= 12;
  return n;
}

export function padraoMidiVazio(passos: number): PadraoMidi {
  return Array.from({ length: passos }, () => null);
}
function gradeMidiVazia(): GradeMidi {
  const g = {} as GradeMidi;
  for (const m of METRICAS) g[m.id] = Array.from({ length: 7 }, () => padraoMidiVazio(m.passos));
  return g;
}

export function padraoMidiVazioDe(p: PadraoMidi | undefined): boolean {
  return !p || p.every((c) => c === null);
}

/** Converte o que a levada automática toca (grade da bateria atual) numa grade editável, uma por métrica e variação. */
export function converterParaMidi(inst: InstMidi, levada: IdEstilo, grades: Record<Metrica, Grades>): GradeMidi {
  const r = gradeMidiVazia();
  for (const m of METRICAS) {
    for (let v = 0; v < 7; v++) {
      const hits = hitsDaGrade(grades[m.id], { chimbal: v, caixa: v, bumbo: v });
      if (!hits.length) continue;
      const base = compDosBumbos(hits, m.passos);
      const mem = novaMemoria();
      for (let p = 0; p < m.passos; p++) {
        const s = arranjarPasso(
          {
            estiloComp: levada,
            estiloBaixo: levada,
            metrica: m.id,
            tom: 0,
            passo: p,
            passosCompasso: m.passos,
            barra: 3,
            acorde: { g: 0, q: "maj" },
            eInicio: p === 0,
            fimAcorde: m.passos,
            baseComp: base,
            baseBateria: hits,
            mem,
          },
          1,
        );
        if (inst === "baixo" && s.baixo) {
          const oit = Math.max(-1, Math.min(1, Math.round((s.baixo.nota - notaDoBaixo(0, 0, 0)) / 12)));
          r[m.id][v][p] = { iv: 0, oit, dur: s.baixo.dur <= 2 ? 0 : Math.min(batidasPorCompasso(m.id), Math.max(1, Math.round(s.baixo.dur / passosPorBatida(m.id)))), vel: Math.round(s.baixo.vel * 100) / 100 };
        }
        if (inst === "comp" && s.comp) r[m.id][v][p] = { iv: 0, oit: 0, dur: s.comp.dur < 3 ? 0 : Math.min(batidasPorCompasso(m.id), Math.max(1, Math.round(s.comp.dur / passosPorBatida(m.id)))), vel: Math.round(s.comp.vel * 100) / 100 };
      }
    }
  }
  return r;
}

function celulaValida(c: unknown): CelulaMidi | null {
  if (!c || typeof c !== "object") return null;
  const { iv, oit, dur, vel } = c as Record<string, unknown>;
  if (!Number.isInteger(iv) || (iv as number) < 0 || (iv as number) > 11) return null;
  if (!Number.isInteger(oit) || (oit as number) < -1 || (oit as number) > 1) return null;
  if (!Number.isInteger(dur) || (dur as number) < 0 || (dur as number) > 4) return null;
  const v = Number(vel);
  return { iv: iv as number, oit: oit as number, dur: dur as number, vel: Number.isFinite(v) ? Math.min(1, Math.max(0.05, v)) : 0.6 };
}

function lerGradeMidi(v: unknown): GradeMidi | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const r = gradeMidiVazia();
  for (const m of METRICAS) {
    const pads = o[m.id];
    if (!Array.isArray(pads)) continue;
    for (let i = 0; i < 7; i++) {
      const p = pads[i];
      if (!Array.isArray(p) || p.length !== m.passos) continue;
      r[m.id][i] = p.map(celulaValida);
    }
  }
  return r;
}

export function lerMidi(v: unknown): Midi {
  const o = (v ?? {}) as Record<string, unknown>;
  return { baixo: lerGradeMidi(o.baixo), comp: lerGradeMidi(o.comp) };
}
