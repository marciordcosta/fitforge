/** Estilos (ritmos) da base do Improviso. Os padrões são em passos de semicolcheia dentro do compasso. */

export type IdEstilo = "balada" | "poprock" | "funk" | "samba" | "swing";
export type Metrica = "4/4" | "3/4" | "6/8";

export const METRICAS: { id: Metrica; num: number; den: number; passos: number; maxAcordes: number }[] = [
  { id: "4/4", num: 4, den: 4, passos: 16, maxAcordes: 4 },
  { id: "3/4", num: 3, den: 4, passos: 12, maxAcordes: 3 },
  { id: "6/8", num: 6, den: 8, passos: 12, maxAcordes: 2 },
];

export type SomBateria = "kick" | "snare" | "hihat-closed" | "hihat-open" | "ride" | "clave" | "cowbell" | "crash";

export interface HitBateria {
  passo: number;
  som: SomBateria;
  vel: number; // 0..1
}
export interface HitComp {
  passo: number;
  dur: number; // em passos
  vel: number;
}
/** R raiz, 5 quinta, 3 terça, 8 raiz uma oitava acima, A nota de aproximação do próximo acorde. */
export type NotaBaixo = "R" | "5" | "3" | "8" | "A";
export interface HitBaixo {
  passo: number;
  nota: NotaBaixo;
  dur: number;
  vel: number;
}

export interface Padrao {
  bateria: HitBateria[];
  comp: HitComp[];
  baixo: HitBaixo[];
}

export interface Estilo {
  id: IdEstilo;
  nome: string;
  /** Instrumento de acompanhamento (SoundFont General MIDI). */
  instrumento: string;
  /** Instrumento do baixo. */
  baixoInstrumento: string;
  /** Intervalo (s) entre as notas do acorde, para dar a pegada de violão. 0 = acorde de uma vez. */
  arpejo: number;
  /** Colcheias com balanço de tercina. */
  swing: boolean;
}

export const ESTILOS: Estilo[] = [
  { id: "balada", nome: "Balada / pop", instrumento: "acoustic_grand_piano", baixoInstrumento: "electric_bass_finger", arpejo: 0, swing: false },
  { id: "poprock", nome: "Pop-rock", instrumento: "electric_guitar_clean", baixoInstrumento: "electric_bass_pick", arpejo: 0.012, swing: false },
  { id: "funk", nome: "Funk", instrumento: "electric_piano_1", baixoInstrumento: "slap_bass_1", arpejo: 0, swing: false },
  { id: "samba", nome: "Samba", instrumento: "acoustic_guitar_nylon", baixoInstrumento: "acoustic_bass", arpejo: 0.014, swing: false },
  { id: "swing", nome: "Swing / jazz", instrumento: "acoustic_grand_piano", baixoInstrumento: "acoustic_bass", arpejo: 0, swing: true },
];

export function estiloPorId(id: IdEstilo): Estilo {
  return ESTILOS.find((e) => e.id === id) ?? ESTILOS[0];
}

/** Passos em que cada acorde do compasso começa (divide o compasso em partes iguais por tempo). */
export function iniciosAcordes(n: number, metrica: Metrica): number[] {
  if (metrica === "4/4") return ([[0], [0, 8], [0, 8, 12], [0, 4, 8, 12]] as number[][])[Math.min(n, 4) - 1] ?? [0];
  if (metrica === "3/4") return ([[0], [0, 6], [0, 4, 8]] as number[][])[Math.min(n, 3) - 1] ?? [0];
  return n >= 2 ? [0, 6] : [0];
}

const passos = (de: number, ate: number, cada: number) => {
  const r: number[] = [];
  for (let p = de; p < ate; p += cada) r.push(p);
  return r;
};
const hats = (lista: number[], vel: number, acento = vel): HitBateria[] =>
  lista.map((p) => ({ passo: p, som: "hihat-closed", vel: p % 4 === 0 ? acento : vel }));

export function padrao(id: IdEstilo, metrica: Metrica): Padrao {
  if (metrica === "3/4") {
    return {
      bateria: [{ passo: 0, som: "kick", vel: 0.85 }, { passo: 4, som: "snare", vel: 0.45 }, { passo: 8, som: "snare", vel: 0.45 }, ...hats(passos(0, 12, 2), 0.3, 0.45)],
      comp: [{ passo: 0, dur: 4, vel: 0.7 }, { passo: 4, dur: 4, vel: 0.5 }, { passo: 8, dur: 4, vel: 0.5 }],
      baixo: [{ passo: 0, nota: "R", dur: 4, vel: 0.85 }, { passo: 6, nota: "5", dur: 4, vel: 0.6 }],
    };
  }
  if (metrica === "6/8") {
    return {
      bateria: [{ passo: 0, som: "kick", vel: 0.85 }, { passo: 6, som: "snare", vel: 0.7 }, ...hats(passos(0, 12, 2), 0.3, 0.5)],
      comp: [{ passo: 0, dur: 6, vel: 0.7 }, { passo: 6, dur: 6, vel: 0.55 }],
      baixo: [{ passo: 0, nota: "R", dur: 6, vel: 0.85 }, { passo: 6, nota: "5", dur: 6, vel: 0.65 }],
    };
  }
  switch (id) {
    case "balada":
      return {
        bateria: [
          { passo: 0, som: "kick", vel: 0.8 }, { passo: 8, som: "kick", vel: 0.7 }, { passo: 10, som: "kick", vel: 0.5 },
          { passo: 4, som: "snare", vel: 0.6 }, { passo: 12, som: "snare", vel: 0.65 },
          ...hats(passos(0, 16, 2), 0.28, 0.42),
        ],
        comp: [{ passo: 0, dur: 8, vel: 0.65 }, { passo: 8, dur: 8, vel: 0.55 }],
        baixo: [{ passo: 0, nota: "R", dur: 8, vel: 0.8 }, { passo: 8, nota: "R", dur: 6, vel: 0.7 }],
      };
    case "poprock":
      return {
        bateria: [
          { passo: 0, som: "kick", vel: 0.95 }, { passo: 8, som: "kick", vel: 0.85 }, { passo: 10, som: "kick", vel: 0.7 },
          { passo: 4, som: "snare", vel: 0.9 }, { passo: 12, som: "snare", vel: 0.95 },
          ...hats(passos(0, 16, 2), 0.4, 0.6),
        ],
        comp: [0, 4, 8, 12].map((p) => ({ passo: p, dur: 3, vel: p % 8 === 0 ? 0.8 : 0.65 })),
        baixo: passos(0, 16, 2).map((p) => ({ passo: p, nota: "R" as NotaBaixo, dur: 2, vel: p % 4 === 0 ? 0.85 : 0.65 })),
      };
    case "funk":
      return {
        bateria: [
          { passo: 0, som: "kick", vel: 0.95 }, { passo: 3, som: "kick", vel: 0.7 }, { passo: 10, som: "kick", vel: 0.8 },
          { passo: 4, som: "snare", vel: 0.95 }, { passo: 12, som: "snare", vel: 0.95 }, { passo: 7, som: "snare", vel: 0.25 }, { passo: 15, som: "snare", vel: 0.25 },
          ...hats(passos(0, 16, 1), 0.25, 0.55),
        ],
        comp: [{ passo: 2, dur: 1, vel: 0.7 }, { passo: 3, dur: 1, vel: 0.6 }, { passo: 6, dur: 1, vel: 0.75 }, { passo: 10, dur: 1, vel: 0.7 }, { passo: 11, dur: 1, vel: 0.6 }, { passo: 14, dur: 1, vel: 0.7 }],
        baixo: [
          { passo: 0, nota: "R", dur: 2, vel: 0.95 }, { passo: 3, nota: "R", dur: 1, vel: 0.7 }, { passo: 6, nota: "8", dur: 1, vel: 0.75 },
          { passo: 8, nota: "R", dur: 2, vel: 0.85 }, { passo: 10, nota: "R", dur: 1, vel: 0.8 }, { passo: 14, nota: "5", dur: 1, vel: 0.7 },
        ],
      };
    case "samba":
      return {
        bateria: [
          { passo: 0, som: "kick", vel: 0.7 }, { passo: 4, som: "kick", vel: 0.85 }, { passo: 8, som: "kick", vel: 0.7 }, { passo: 12, som: "kick", vel: 0.85 },
          { passo: 6, som: "clave", vel: 0.4 }, { passo: 10, som: "clave", vel: 0.4 }, { passo: 14, som: "snare", vel: 0.3 },
          ...hats(passos(0, 16, 1), 0.22, 0.4),
        ],
        comp: [{ passo: 0, dur: 2, vel: 0.65 }, { passo: 3, dur: 2, vel: 0.6 }, { passo: 6, dur: 2, vel: 0.65 }, { passo: 8, dur: 2, vel: 0.6 }, { passo: 11, dur: 2, vel: 0.6 }, { passo: 14, dur: 2, vel: 0.65 }],
        baixo: [{ passo: 0, nota: "R", dur: 6, vel: 0.85 }, { passo: 6, nota: "5", dur: 2, vel: 0.7 }, { passo: 8, nota: "R", dur: 6, vel: 0.8 }, { passo: 14, nota: "5", dur: 2, vel: 0.65 }],
      };
    case "swing":
      return {
        bateria: [
          { passo: 0, som: "ride", vel: 0.6 }, { passo: 4, som: "ride", vel: 0.5 }, { passo: 6, som: "ride", vel: 0.4 },
          { passo: 8, som: "ride", vel: 0.6 }, { passo: 12, som: "ride", vel: 0.5 }, { passo: 14, som: "ride", vel: 0.4 },
          { passo: 4, som: "hihat-closed", vel: 0.45 }, { passo: 12, som: "hihat-closed", vel: 0.45 },
          { passo: 0, som: "kick", vel: 0.2 }, { passo: 8, som: "kick", vel: 0.2 },
        ],
        comp: [{ passo: 0, dur: 5, vel: 0.65 }, { passo: 6, dur: 3, vel: 0.55 }, { passo: 10, dur: 3, vel: 0.5 }],
        baixo: [{ passo: 0, nota: "R", dur: 4, vel: 0.85 }, { passo: 4, nota: "3", dur: 4, vel: 0.7 }, { passo: 8, nota: "5", dur: 4, vel: 0.75 }, { passo: 12, nota: "A", dur: 4, vel: 0.7 }],
      };
  }
}
