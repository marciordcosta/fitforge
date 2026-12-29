/** Estilos (ritmos) da base do Improviso. Os padrões são em passos de semicolcheia dentro do compasso. */

export type IdEstilo = "balada" | "poprock" | "funk" | "samba" | "swing" | "worship" | "groove";
export type Metrica = "4/4" | "3/4" | "6/8";

export const METRICAS: { id: Metrica; num: number; den: number; passos: number; maxAcordes: number }[] = [
  { id: "4/4", num: 4, den: 4, passos: 16, maxAcordes: 4 },
  { id: "3/4", num: 3, den: 4, passos: 12, maxAcordes: 4 },
  { id: "6/8", num: 6, den: 8, passos: 12, maxAcordes: 4 },
];

export type SomBateria =
  | "kick" | "snare" | "hihat-closed" | "hihat-open" | "ride" | "clave" | "cowbell" | "crash"
  | "cabasa" | "tambourine" | "conga" | "tom";

/** Nome da amostra no kit de bateria (LM-2, gravações de bateria e percussão). */
export const AMOSTRA_BATERIA: Record<SomBateria, string> = {
  kick: "kick",
  snare: "snare-m",
  "hihat-closed": "hhclosed",
  "hihat-open": "hhopen",
  ride: "ride",
  clave: "stick-m",
  cowbell: "cowbell",
  crash: "crash",
  cabasa: "cabasa",
  tambourine: "tambourine",
  conga: "conga-m",
  tom: "tom-m",
};

/** De onde vem o som de um instrumento da banda (todos são amostras gravadas). */
export type FonteSom =
  | { tipo: "piano" } // piano de cauda
  | { tipo: "ep"; nome: "WurlitzerEP200" | "CP80" | "PianetT" } // piano elétrico
  | { tipo: "contrabaixo" } // contrabaixo acústico (pizzicato)
  | { tipo: "sf"; nome: string } // banco MusyngKite (violão, guitarra, baixo elétrico)
  | { tipo: "gm"; banco: number; programa: number } // banco GeneralUser GS (instrumentos e kits de bateria)
  | { tipo: "lm2" }; // bateria LM-2 (máquina de ritmo com gravações)

/** Notas General MIDI de cada peça da bateria, para os kits do banco GeneralUser GS. */
export const NOTA_GM: Record<SomBateria, number> = {
  kick: 36,
  snare: 38,
  "hihat-closed": 42,
  "hihat-open": 46,
  ride: 51,
  clave: 37, // aro da caixa (cross-stick)
  cowbell: 56,
  crash: 49,
  cabasa: 69,
  tambourine: 54,
  conga: 63,
  tom: 47,
};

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

/** Levada: como cada instrumento toca. O som (biblioteca) de cada instrumento é escolhido à parte. */
export interface Estilo {
  id: IdEstilo;
  nome: string;
  /** Intervalo (s) entre as notas do acorde, para dar a pegada de violão. 0 = acorde de uma vez. */
  arpejo: number;
  /** Colcheias com balanço de tercina. */
  swing: boolean;
}

export const ESTILOS: Estilo[] = [
  { id: "balada", nome: "Balada / pop", arpejo: 0.006, swing: false },
  { id: "poprock", nome: "Pop-rock", arpejo: 0.012, swing: false },
  { id: "funk", nome: "Funk", arpejo: 0, swing: false },
  { id: "samba", nome: "Samba", arpejo: 0.014, swing: false },
  { id: "swing", nome: "Swing / jazz", arpejo: 0.008, swing: true },
  { id: "worship", nome: "Worship", arpejo: 0.022, swing: false },
  { id: "groove", nome: "Groove", arpejo: 0.004, swing: false },
];

export function estiloPorId(id: IdEstilo): Estilo {
  return ESTILOS.find((e) => e.id === id) ?? ESTILOS[0];
}

/** Cada compasso tem 4 caixas de acorde, que o dividem em quatro partes iguais. */
export const CAIXAS_POR_COMPASSO = 4;

/** Passo (semicolcheia) em que começa a caixa `slot` do compasso. */
export function inicioCaixa(slot: number, metrica: Metrica): number {
  const m = METRICAS.find((x) => x.id === metrica)!;
  return (slot * m.passos) / CAIXAS_POR_COMPASSO;
}

const passos = (de: number, ate: number, cada: number) => {
  const r: number[] = [];
  for (let p = de; p < ate; p += cada) r.push(p);
  return r;
};
const hats = (lista: number[], vel: number, acento = vel): HitBateria[] =>
  lista.map((p) => ({ passo: p, som: "hihat-closed", vel: p % 4 === 0 ? acento : vel }));

function padraoBase(id: IdEstilo, metrica: Metrica): Padrao {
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
          ...passos(0, 16, 1).map((p): HitBateria => ({ passo: p, som: "cabasa", vel: p % 4 === 0 ? 0.5 : 0.3 })),
          { passo: 2, som: "tambourine", vel: 0.35 }, { passo: 6, som: "tambourine", vel: 0.4 }, { passo: 10, som: "tambourine", vel: 0.35 }, { passo: 14, som: "tambourine", vel: 0.4 },
          { passo: 3, som: "conga", vel: 0.35 }, { passo: 11, som: "conga", vel: 0.35 },
        ],
        comp: [{ passo: 0, dur: 2, vel: 0.65 }, { passo: 3, dur: 2, vel: 0.6 }, { passo: 6, dur: 2, vel: 0.65 }, { passo: 8, dur: 2, vel: 0.6 }, { passo: 11, dur: 2, vel: 0.6 }, { passo: 14, dur: 2, vel: 0.65 }],
        baixo: [{ passo: 0, nota: "R", dur: 6, vel: 0.85 }, { passo: 6, nota: "5", dur: 2, vel: 0.7 }, { passo: 8, nota: "R", dur: 6, vel: 0.8 }, { passo: 14, nota: "5", dur: 2, vel: 0.65 }],
      };
    case "worship":
      // Meio tempo: bumbo na cabeça, caixa só no tempo 3, chimbal em colcheias macias, acordes longos e baixo sustentado.
      return {
        bateria: [
          { passo: 0, som: "kick", vel: 0.85 }, { passo: 6, som: "kick", vel: 0.5 }, { passo: 10, som: "kick", vel: 0.7 },
          { passo: 8, som: "snare", vel: 0.8 },
          ...hats(passos(0, 16, 2), 0.26, 0.4),
        ],
        comp: [{ passo: 0, dur: 16, vel: 0.62 }],
        baixo: [{ passo: 0, nota: "R", dur: 14, vel: 0.8 }],
      };
    case "groove":
      // Pegada de semicolcheias com a caixa atrasada no tempo, notas fantasma e baixo sincopado.
      return {
        bateria: [
          { passo: 0, som: "kick", vel: 0.9 }, { passo: 7, som: "kick", vel: 0.55 }, { passo: 10, som: "kick", vel: 0.8 },
          { passo: 4, som: "snare", vel: 0.88 }, { passo: 12, som: "snare", vel: 0.9 }, { passo: 15, som: "snare", vel: 0.22 },
          ...hats(passos(0, 16, 1), 0.2, 0.46),
        ],
        comp: [{ passo: 3, dur: 2, vel: 0.62 }, { passo: 6, dur: 1, vel: 0.7 }, { passo: 10, dur: 2, vel: 0.66 }, { passo: 14, dur: 1, vel: 0.6 }],
        baixo: [
          { passo: 0, nota: "R", dur: 3, vel: 0.9 }, { passo: 3, nota: "R", dur: 1, vel: 0.6 }, { passo: 7, nota: "5", dur: 2, vel: 0.65 },
          { passo: 10, nota: "R", dur: 2, vel: 0.8 }, { passo: 14, nota: "3", dur: 1, vel: 0.6 },
        ],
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

/** Variações de bateria de cada estilo (a 0 é a original). */
export const VARIACOES_BATERIA: Record<IdEstilo, string[]> = {
  balada: ["Padrão", "Aro (cross-stick)", "Pulso"],
  poprock: ["Padrão", "Quatro no chão", "Meio tempo"],
  funk: ["Padrão", "Simples", "Pesado"],
  samba: ["Padrão", "Marcação", "Batucada"],
  swing: ["Padrão", "Chimbal", "Shuffle"],
  worship: ["Padrão", "Tons e pratos", "Ride aberto"],
  groove: ["Padrão", "Simples", "Dobrado"],
};

const hit = (passo: number, som: SomBateria, vel: number): HitBateria => ({ passo, som, vel });

function bateria44(id: IdEstilo, v: number): HitBateria[] | null {
  const oitavas = passos(0, 16, 2);
  switch (`${id}:${v}`) {
    case "balada:1":
      return [hit(0, "kick", 0.8), hit(10, "kick", 0.6), hit(4, "clave", 0.75), hit(12, "clave", 0.8), ...hats(oitavas, 0.22, 0.34)];
    case "balada:2":
      return [hit(0, "kick", 0.8), hit(8, "kick", 0.65), hit(12, "snare", 0.35), ...hats([0, 4, 8, 12], 0.4, 0.5), hit(14, "hihat-open", 0.35)];
    case "poprock:1":
      return [...[0, 4, 8, 12].map((p) => hit(p, "kick", 0.9)), hit(4, "snare", 0.9), hit(12, "snare", 0.95), ...[2, 6, 10, 14].map((p) => hit(p, "hihat-open", 0.45))];
    case "poprock:2":
      return [hit(0, "kick", 0.95), hit(10, "kick", 0.75), hit(8, "snare", 0.95), hit(0, "crash", 0.6), ...hats(oitavas, 0.4, 0.55)];
    case "funk:1":
      return [hit(0, "kick", 0.9), hit(10, "kick", 0.8), hit(4, "snare", 0.9), hit(12, "snare", 0.9), ...hats(oitavas, 0.4, 0.55)];
    case "funk:2":
      return [
        hit(0, "kick", 1), hit(3, "kick", 0.75), hit(6, "kick", 0.7), hit(10, "kick", 0.85), hit(13, "kick", 0.6),
        hit(4, "snare", 1), hit(12, "snare", 1), hit(9, "snare", 0.3), hit(14, "snare", 0.3),
        ...hats(passos(0, 14, 1), 0.28, 0.6), hit(14, "hihat-open", 0.5),
      ];
    case "samba:1":
      return [hit(4, "kick", 0.95), hit(12, "kick", 0.95), hit(0, "kick", 0.4), hit(8, "kick", 0.4), ...passos(0, 16, 2).map((p) => hit(p, "cabasa", p % 4 === 0 ? 0.5 : 0.32)), ...[2, 6, 10, 14].map((p) => hit(p, "tambourine", 0.35))];
    case "samba:2":
      return [
        ...[0, 4, 8, 12].map((p) => hit(p, "kick", 0.75)),
        ...passos(0, 16, 1).map((p) => hit(p, "cabasa", p % 4 === 0 ? 0.55 : 0.32)),
        ...[3, 7, 11, 15].map((p) => hit(p, "conga", 0.4)),
        hit(0, "cowbell", 0.35), hit(6, "cowbell", 0.35), hit(10, "cowbell", 0.35),
        ...[2, 6, 10, 14].map((p) => hit(p, "tambourine", 0.4)),
      ];
    case "worship:1":
      return [
        hit(0, "kick", 0.85), hit(10, "kick", 0.7), hit(8, "snare", 0.75), hit(6, "tom", 0.45), hit(14, "tom", 0.5),
        ...hats([0, 4, 8, 12], 0.34, 0.4), hit(0, "crash", 0.35),
      ];
    case "worship:2":
      return [hit(0, "kick", 0.85), hit(10, "kick", 0.65), hit(8, "snare", 0.7), ...oitavas.map((p) => hit(p, "ride", p % 4 === 0 ? 0.5 : 0.34))];
    case "groove:1":
      return [hit(0, "kick", 0.9), hit(10, "kick", 0.75), hit(4, "snare", 0.88), hit(12, "snare", 0.9), ...hats(oitavas, 0.34, 0.5)];
    case "groove:2":
      return [
        hit(0, "kick", 0.9), hit(3, "kick", 0.6), hit(7, "kick", 0.6), hit(10, "kick", 0.8), hit(14, "kick", 0.55),
        hit(4, "snare", 0.9), hit(12, "snare", 0.92), hit(9, "snare", 0.22), hit(15, "snare", 0.24), hit(1, "snare", 0.18),
        ...hats(passos(0, 16, 1), 0.2, 0.46),
      ];
    case "swing:1":
      return [...[0, 4, 8, 12].map((p) => hit(p, "ride", 0.5)), hit(4, "hihat-closed", 0.6), hit(12, "hihat-closed", 0.6), hit(0, "kick", 0.2), hit(8, "kick", 0.2), hit(6, "ride", 0.3), hit(14, "ride", 0.3)];
    case "swing:2":
      return [hit(0, "ride", 0.6), hit(6, "ride", 0.45), hit(8, "ride", 0.6), hit(14, "ride", 0.45), hit(0, "kick", 0.5), hit(8, "kick", 0.45), hit(4, "snare", 0.4), hit(12, "snare", 0.45), hit(4, "hihat-closed", 0.4), hit(12, "hihat-closed", 0.4)];
  }
  return null;
}

/** Padrão do estilo na métrica pedida, com a variação de bateria escolhida (0 = original). */
export function padrao(id: IdEstilo, metrica: Metrica, variacao = 0): Padrao {
  const base = padraoBase(id, metrica);
  if (variacao <= 0) return base;
  if (metrica === "4/4") {
    const b = bateria44(id, variacao);
    return b ? { ...base, bateria: b } : base;
  }
  // 3/4 e 6/8: duas variações simples.
  const pulso = metrica === "3/4" ? [0, 4, 8] : [0, 6];
  if (variacao === 1) {
    return { ...base, bateria: base.bateria.map((h) => (h.som === "snare" ? { ...h, som: "clave" as SomBateria, vel: 0.7 } : h)) };
  }
  return { ...base, bateria: [hit(0, "kick", 0.85), ...pulso.map((p) => hit(p, "hihat-closed", 0.5)), ...(metrica === "6/8" ? [hit(6, "snare", 0.45)] : [])] };
}
