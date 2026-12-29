/** Estilos (ritmos) da base do Improviso. Os padrões são em passos de semicolcheia dentro do compasso. */

export type IdEstilo =
  | "balada" | "baladamod" | "baladalenta" | "poprock" | "popmoderno" | "jotaquest" | "paralamas"
  | "animado" | "soul" | "mj" | "dembow" | "asato" | "pretonobranco" | "gabriela" | "funk" | "swing" | "worship";
export type Metrica = "4/4" | "3/4" | "6/8";

export const METRICAS: { id: Metrica; num: number; den: number; passos: number; maxAcordes: number }[] = [
  { id: "4/4", num: 4, den: 4, passos: 16, maxAcordes: 4 },
  { id: "3/4", num: 3, den: 4, passos: 12, maxAcordes: 4 },
  { id: "6/8", num: 6, den: 8, passos: 12, maxAcordes: 4 },
];

export type SomBateria =
  | "kick" | "snare" | "hihat-closed" | "hihat-open" | "ride" | "clave" | "cowbell" | "crash"
  | "cabasa" | "tambourine" | "conga" | "tom" | "tom-agudo" | "tom-chao" | "stick" | "woodblock";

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
  "tom-agudo": "tom-h",
  "tom-chao": "tom-l",
  stick: "stick-m",
  woodblock: "stick-m",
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
  tom: 47, // tom médio
  "tom-agudo": 50,
  "tom-chao": 41, // tom de chão, o mais grave
  stick: 31, // baquetas estalando
  woodblock: 76, // bloco de madeira agudo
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

/** Modelos de levada (preenchem a grade da bateria). Só as bases, sem parecidos. */
export const ESTILOS: Estilo[] = [
  { id: "balada", nome: "Balada / pop", arpejo: 0.006, swing: false },
  { id: "poprock", nome: "Pop-rock", arpejo: 0.012, swing: false },
  { id: "animado", nome: "Pop animado", arpejo: 0.01, swing: false },
  { id: "popmoderno", nome: "Pop moderno", arpejo: 0.004, swing: false },
  { id: "funk", nome: "Funk", arpejo: 0, swing: false },
  { id: "paralamas", nome: "Pop reggae", arpejo: 0, swing: false },
  { id: "dembow", nome: "Reggaeton", arpejo: 0, swing: false },
  { id: "worship", nome: "Worship", arpejo: 0.022, swing: false },
  { id: "swing", nome: "Swing / jazz", arpejo: 0.008, swing: true },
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

/** Famílias suaves (baladas e worship) tocam mais leve em 3/4 e 6/8. */
const SUAVES: IdEstilo[] = ["balada", "baladamod", "baladalenta", "worship", "gabriela", "asato"];

/** Acordes e baixo seguindo o bumbo, para os compassos 3/4 e 6/8 (a bateria é a mão do estilo). */
function seguindoBumbos(bateria: HitBateria[], total: number): Padrao {
  const ks = [...new Set(bateria.filter((h) => h.som === "kick").map((h) => h.passo))].sort((x, y) => x - y);
  return {
    bateria,
    comp: ks.map((p, i) => ({ passo: p, dur: (ks[i + 1] ?? total) - p, vel: i === 0 ? 0.68 : 0.54 })),
    baixo: ks.map((p, i) => ({ passo: p, nota: "R" as NotaBaixo, dur: Math.max(2, (ks[i + 1] ?? total) - p - 1), vel: i === 0 ? 0.85 : 0.65 })),
  };
}

/** 3/4 e 6/8 de cada família (o swing mantém o padrão genérico). */
function padraoSimples(id: IdEstilo, metrica: Metrica): Padrao | null {
  if (id === "swing") return null;
  const suave = SUAVES.includes(id);
  if (metrica === "3/4") {
    return seguindoBumbos(
      suave
        ? [hit(0, "kick", 0.8), hit(6, "kick", 0.4), hit(4, "snare", 0.4), hit(8, "snare", 0.55), ...hats(passos(0, 12, 2), 0.24, 0.4)]
        : [hit(0, "kick", 0.9), hit(6, "kick", 0.55), hit(4, "snare", 0.75), hit(8, "snare", 0.8), ...oito12(0.4, 0.55, [10])],
      12,
    );
  }
  return seguindoBumbos(
    suave
      ? [hit(0, "kick", 0.85), hit(8, "kick", 0.5), hit(6, "snare", 0.65), ...hats(passos(0, 12, 2), 0.24, 0.38)]
      : [hit(0, "kick", 0.9), hit(8, "kick", 0.7), hit(6, "snare", 0.85), ...oito12(0.4, 0.6, [10])],
    12,
  );
}

const oito12 = (v: number, a: number, abertos: number[] = []): HitBateria[] =>
  passos(0, 12, 2).map((p) => (abertos.includes(p) ? hit(p, "hihat-open", 0.45) : hit(p, "hihat-closed", p % 6 === 0 ? a : v)));

function padraoBase(id: IdEstilo, metrica: Metrica): Padrao {
  if (metrica !== "4/4") {
    const s = padraoSimples(id, metrica);
    if (s) return s;
  }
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
    default: {
      // Levadas novas: a mão do estilo é a bateria; acordes e baixo seguem o que ela toca (ver arranjo.ts).
      const b = NOVOS[id]?.[0] ?? [];
      return {
        bateria: b,
        comp: b.filter((h) => h.som === "kick").map((h) => ({ passo: h.passo, dur: 4, vel: 0.6 })),
        baixo: b.filter((h) => h.som === "kick").map((h): HitBaixo => ({ passo: h.passo, nota: "R", dur: 3, vel: 0.8 })),
      };
    }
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
const VARIACOES_BASE: Record<IdEstilo, string[]> = {
  balada: ["Padrão", "Aro (cross-stick)", "Pulso", "Chimbal aberto", "Dois bumbos"],
  poprock: ["Padrão", "Quatro no chão", "Meio tempo", "Chimbal aberto", "Dois bumbos"],
  funk: ["Padrão", "Simples", "Pesado"],
  baladamod: ["Padrão", "Chimbal aberto", "Dois bumbos"],
  baladalenta: ["Padrão", "Aro no tempo 3", "Toms"],
  popmoderno: ["Padrão", "Four on the floor", "Trap suave"],
  jotaquest: ["Padrão", "Bumbo nos 4 tempos", "Dois bumbos"],
  paralamas: ["Rock reggae", "One-drop", "Ska"],
  asato: ["Padrão", "Chimbal aberto", "Dois bumbos"],
  mj: ["Padrão", "Disco", "Groove"],
  animado: ["Padrão", "Quatro no chão", "Chimbal aberto marcado"],
  soul: ["Padrão", "Motown (pandeiro)", "Neo-soul"],
  dembow: ["Padrão", "Hat aberto", "Dois bumbos"],
  pretonobranco: ["Padrão", "Quatro no chão", "Dois bumbos"],
  gabriela: ["Padrão", "Meio tempo", "Toms marcados"],
  swing: ["Padrão", "Chimbal", "Shuffle"],
  worship: ["Padrão", "Tons e pratos", "Ride aberto"],
};

/** Última opção de cada estilo: troca de variação sozinha, sorteando a cada frase de 4 compassos. */
export const NOME_VARIACAO_GERAL = "Geral (aleatório)";
export const VARIACOES_BATERIA: Record<IdEstilo, string[]> = Object.fromEntries(
  (Object.entries(VARIACOES_BASE) as [IdEstilo, string[]][]).map(([id, nomes]) => [id, [...nomes, NOME_VARIACAO_GERAL]]),
) as Record<IdEstilo, string[]>;

const hit = (passo: number, som: SomBateria, vel: number): HitBateria => ({ passo, som, vel });

const oito = (v: number, a: number, abertos: number[] = []): HitBateria[] =>
  passos(0, 16, 2).map((p) => (abertos.includes(p) ? hit(p, "hihat-open", Math.max(v + 0.12, 0.38)) : hit(p, "hihat-closed", p % 4 === 0 ? a : v)));
const dezesseis = (v: number, a: number, abertos: number[] = [], pular: number[] = []): HitBateria[] =>
  passos(0, 16, 1)
    .filter((p) => !pular.includes(p))
    .map((p) => (abertos.includes(p) ? hit(p, "hihat-open", 0.42) : hit(p, "hihat-closed", p % 4 === 0 ? a : p % 2 === 0 ? v + 0.05 : v)));
const bumbos = (...l: [number, number][]): HitBateria[] => l.map(([p, v]) => hit(p, "kick", v));
const contra = [2, 6, 10, 14];
const tempos = [0, 4, 8, 12];

/** Levadas novas (4/4): índice 0 = padrão, 1 e 2 = variações. A bateria define o estilo; acordes e baixo a seguem. */
const NOVOS: Partial<Record<IdEstilo, HitBateria[][]>> = {
  baladamod: [
    [...bumbos([0, 0.8], [7, 0.45], [10, 0.7]), hit(4, "snare", 0.55), hit(12, "snare", 0.62), ...oito(0.25, 0.4, [14])],
    [...bumbos([0, 0.8], [10, 0.65]), hit(4, "snare", 0.55), hit(12, "snare", 0.62), ...dezesseis(0.2, 0.32, [6, 14])],
    [...bumbos([0, 0.8], [2, 0.5], [10, 0.7], [11, 0.5]), hit(4, "snare", 0.55), hit(12, "snare", 0.62), ...oito(0.25, 0.4, [14])],
  ],
  baladalenta: [
    [...bumbos([0, 0.85], [7, 0.5]), hit(8, "snare", 0.7), ...oito(0.24, 0.38)],
    [...bumbos([0, 0.8], [10, 0.55]), hit(8, "clave", 0.75), ...oito(0.24, 0.38, [14])],
    [...bumbos([0, 0.85], [7, 0.5]), hit(8, "snare", 0.7), hit(12, "tom", 0.4), hit(14, "tom", 0.45), ...oito(0.24, 0.38)],
  ],
  popmoderno: [
    [...bumbos([0, 0.9], [6, 0.6], [10, 0.8]), hit(4, "snare", 0.85), hit(12, "snare", 0.9), ...oito(0.3, 0.45, [14])],
    [...tempos.map((p) => hit(p, "kick", 0.85)), hit(4, "snare", 0.8), hit(12, "snare", 0.85), ...dezesseis(0.2, 0.4, contra)],
    [...bumbos([0, 0.9], [3, 0.6], [10, 0.85], [11, 0.5]), hit(8, "snare", 0.9), ...dezesseis(0.2, 0.4, [14], [3, 7, 11])],
  ],
  jotaquest: [
    [...bumbos([0, 0.9], [3, 0.55], [8, 0.8], [11, 0.55]), hit(4, "snare", 0.9), hit(12, "snare", 0.9), ...dezesseis(0.22, 0.5, [14])],
    [...tempos.map((p) => hit(p, "kick", 0.85)), hit(4, "snare", 0.85), hit(12, "snare", 0.85), ...contra.map((p) => hit(p, "hihat-open", 0.5)), ...tempos.map((p) => hit(p, "hihat-closed", 0.3))],
    [...bumbos([0, 0.9], [2, 0.65], [8, 0.8], [10, 0.7]), hit(4, "snare", 0.9), hit(12, "snare", 0.9), ...oito(0.35, 0.55, [6, 14])],
  ],
  paralamas: [
    [...bumbos([0, 0.85], [8, 0.85]), hit(4, "snare", 0.8), hit(12, "snare", 0.85), ...contra.map((p) => hit(p, "hihat-closed", 0.5)), ...tempos.map((p) => hit(p, "hihat-closed", 0.28))],
    [hit(8, "kick", 0.85), hit(8, "clave", 0.75), ...oito(0.3, 0.45, [14])],
    [...tempos.map((p) => hit(p, "kick", 0.8)), hit(4, "snare", 0.8), hit(12, "snare", 0.85), ...contra.map((p) => hit(p, "hihat-open", 0.45)), ...tempos.map((p) => hit(p, "hihat-closed", 0.25))],
  ],
  animado: [
    [...bumbos([0, 0.9], [6, 0.6], [8, 0.9], [10, 0.7]), hit(4, "snare", 0.95), hit(12, "snare", 0.98), ...oito(0.5, 0.7, [14])],
    [...tempos.map((p) => hit(p, "kick", 0.9)), hit(4, "snare", 0.95), hit(12, "snare", 0.98), ...oito(0.5, 0.7)],
    [...bumbos([0, 0.9], [8, 0.9], [10, 0.7]), hit(4, "snare", 0.95), hit(12, "snare", 0.98), ...oito(0.45, 0.65, [2, 6, 10, 14])],
  ],
  soul: [
    [...bumbos([0, 0.8], [7, 0.45], [10, 0.7]), hit(4, "snare", 0.8), hit(12, "snare", 0.82), hit(9, "snare", 0.16), hit(15, "snare", 0.18), ...oito(0.26, 0.38), ...passos(1, 16, 2).map((p) => hit(p, "tambourine", 0.2))],
    [...bumbos([0, 0.8], [6, 0.5], [8, 0.8], [10, 0.5]), hit(4, "snare", 0.85), hit(12, "snare", 0.88), ...passos(0, 16, 2).map((p) => hit(p, "tambourine", p % 4 === 0 ? 0.5 : 0.36)), ...tempos.map((p) => hit(p, "hihat-closed", 0.3))],
    [...bumbos([0, 0.8], [3, 0.45], [7, 0.5], [10, 0.7]), hit(4, "snare", 0.75), hit(12, "snare", 0.78), hit(2, "snare", 0.14), hit(9, "snare", 0.16), hit(14, "snare", 0.16), ...dezesseis(0.16, 0.3, [14])],
  ],
  mj: [
    [...tempos.map((p) => hit(p, "kick", 0.85)), hit(4, "snare", 0.9), hit(12, "snare", 0.92), ...oito(0.33, 0.5, [14])],
    [...tempos.map((p) => hit(p, "kick", 0.8)), hit(4, "snare", 0.85), hit(12, "snare", 0.88), ...contra.map((p) => hit(p, "hihat-open", 0.5)), ...tempos.map((p) => hit(p, "hihat-closed", 0.28))],
    [...bumbos([0, 0.9], [3, 0.55], [8, 0.85], [10, 0.6], [14, 0.5]), hit(4, "snare", 0.9), hit(12, "snare", 0.92), ...dezesseis(0.2, 0.42, [14])],
  ],
  dembow: [
    [...tempos.map((p) => hit(p, "kick", 0.85)), ...[3, 6, 11, 14].map((p) => hit(p, "snare", 0.75)), ...oito(0.28, 0.4)],
    [...tempos.map((p) => hit(p, "kick", 0.85)), ...[3, 6, 11, 14].map((p) => hit(p, "snare", 0.75)), ...oito(0.28, 0.4, [6, 14])],
    [...bumbos([0, 0.85], [2, 0.5], [4, 0.8], [8, 0.85], [10, 0.5], [12, 0.8]), ...[3, 6, 11, 14].map((p) => hit(p, "snare", 0.75)), ...oito(0.28, 0.4)],
  ],
  asato: [
    [...bumbos([0, 0.8], [7, 0.45], [10, 0.7], [13, 0.4]), hit(4, "snare", 0.7), hit(12, "snare", 0.72), hit(3, "snare", 0.18), hit(9, "snare", 0.18), hit(15, "snare", 0.2), ...dezesseis(0.18, 0.34)],
    [...bumbos([0, 0.8], [10, 0.7]), hit(4, "snare", 0.7), hit(12, "snare", 0.72), hit(15, "snare", 0.2), ...oito(0.28, 0.4, [6, 14])],
    [...bumbos([0, 0.8], [2, 0.5], [7, 0.45], [10, 0.7]), hit(4, "snare", 0.7), hit(12, "snare", 0.72), hit(9, "snare", 0.18), ...dezesseis(0.18, 0.34)],
  ],
  pretonobranco: [
    [...bumbos([0, 0.9], [8, 0.85], [10, 0.7]), hit(4, "snare", 0.88), hit(12, "snare", 0.92), ...oito(0.38, 0.55, [6, 14])],
    [...tempos.map((p) => hit(p, "kick", 0.85)), hit(4, "snare", 0.85), hit(12, "snare", 0.9), ...oito(0.38, 0.55)],
    [...bumbos([0, 0.9], [2, 0.65], [8, 0.85], [10, 0.7]), hit(4, "snare", 0.88), hit(12, "snare", 0.92), ...oito(0.38, 0.55, [14])],
  ],
  gabriela: [
    [...bumbos([0, 0.85], [6, 0.55], [10, 0.75]), hit(4, "snare", 0.8), hit(12, "snare", 0.85), ...oito(0.3, 0.45, [14])],
    [...bumbos([0, 0.85], [10, 0.7]), hit(8, "snare", 0.8), ...dezesseis(0.2, 0.34, [6, 14])],
    [...bumbos([0, 0.85], [6, 0.55], [10, 0.75]), hit(8, "snare", 0.8), hit(12, "tom", 0.5), hit(14, "tom", 0.55), ...oito(0.3, 0.42)],
  ],
};

function bateria44(id: IdEstilo, v: number): HitBateria[] | null {
  const novo = NOVOS[id];
  if (novo) return novo[v] ?? null;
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
    case "balada:3":
      return [hit(0, "kick", 0.8), hit(8, "kick", 0.7), hit(10, "kick", 0.5), hit(4, "snare", 0.6), hit(12, "snare", 0.65), ...oito(0.28, 0.42, [6, 14])];
    case "balada:4":
      return [hit(0, "kick", 0.8), hit(2, "kick", 0.55), hit(8, "kick", 0.7), hit(10, "kick", 0.55), hit(4, "snare", 0.6), hit(12, "snare", 0.65), ...hats(oitavas, 0.28, 0.42)];
    case "poprock:3":
      return [hit(0, "kick", 0.95), hit(8, "kick", 0.85), hit(10, "kick", 0.7), hit(4, "snare", 0.9), hit(12, "snare", 0.95), ...oito(0.4, 0.6, [6, 14])];
    case "poprock:4":
      return [hit(0, "kick", 0.95), hit(2, "kick", 0.7), hit(8, "kick", 0.85), hit(10, "kick", 0.7), hit(4, "snare", 0.9), hit(12, "snare", 0.95), ...hats(oitavas, 0.4, 0.6)];
    case "worship:1":
      return [
        hit(0, "kick", 0.85), hit(10, "kick", 0.7), hit(8, "snare", 0.75), hit(6, "tom", 0.45), hit(14, "tom", 0.5),
        ...hats([0, 4, 8, 12], 0.34, 0.4), hit(0, "crash", 0.35),
      ];
    case "worship:2":
      return [hit(0, "kick", 0.85), hit(10, "kick", 0.65), hit(8, "snare", 0.7), ...oitavas.map((p) => hit(p, "ride", p % 4 === 0 ? 0.5 : 0.34))];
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

// ---------------------------------------------------------------------------------------------
// Grade da bateria: cada peça (chimbal, caixa, bumbo) tem um padrão e 3 variações, desenhados passo a passo.
// A cada compasso o sistema escolhe, para cada peça, o padrão ou uma das variações.

export type Peca = "chimbal" | "caixa" | "bumbo";
export const PECAS: { id: Peca; nome: string }[] = [
  { id: "chimbal", nome: "Chimbal" },
  { id: "caixa", nome: "Caixa" },
  { id: "bumbo", nome: "Bumbo" },
];
/** Abas da grade: 0 = padrão, 1 a 5 = variações, 6 = finalização (toca no último compasso da base, no modo automático). */
export const VARIACOES_POR_PECA = 6;
export const ABA_FINAL = 6;
export const NOMES_ABAS = ["Padrão", "Var 1", "Var 2", "Var 3", "Var 4", "Var 5", "Final"];

export interface PassoGrade {
  som: SomBateria;
  vel: number;
}
export type PadraoPeca = (PassoGrade | null)[];
export interface GradePeca {
  base: PadraoPeca;
  variacoes: PadraoPeca[];
}
export type Grades = Record<Peca, GradePeca>;

/** Em qual peça da grade cada som da bateria fica (percussões e pratos vão para o chimbal, toms para a caixa). */
export function pecaDoSom(som: SomBateria): Peca {
  if (som === "kick") return "bumbo";
  if (som === "snare" || som === "clave" || som === "tom" || som === "tom-agudo" || som === "tom-chao" || som === "stick" || som === "woodblock") return "caixa";
  return "chimbal";
}

function hitsParaPadrao(hits: HitBateria[], peca: Peca, n: number): PadraoPeca {
  const r: PadraoPeca = Array.from({ length: n }, () => null);
  for (const h of hits) {
    if (pecaDoSom(h.som) !== peca || h.passo < 0 || h.passo >= n) continue;
    const a = r[h.passo];
    if (!a || h.vel > a.vel) r[h.passo] = { som: h.som, vel: Math.round(Math.min(1, h.vel) * 100) / 100 };
  }
  return r;
}

type FamiliaFinal = "suave" | "worship" | "pop" | "funk" | "seco";
const FAMILIA_FINAL: Partial<Record<IdEstilo, FamiliaFinal>> = {
  balada: "suave", swing: "suave", worship: "worship", poprock: "pop", animado: "pop", popmoderno: "pop", funk: "funk", paralamas: "seco", dembow: "seco",
};
const FINAIS: Record<FamiliaFinal, HitBateria[]> = {
  suave: [hit(12, "snare", 0.5), hit(13, "snare", 0.55), hit(14, "tom", 0.65), hit(15, "tom", 0.75)],
  worship: [hit(10, "tom", 0.45), hit(12, "tom", 0.55), hit(13, "tom", 0.6), hit(14, "tom", 0.7), hit(15, "tom", 0.8)],
  pop: [hit(8, "snare", 0.5), hit(10, "snare", 0.6), hit(12, "snare", 0.75), hit(13, "snare", 0.75), hit(14, "tom", 0.85), hit(15, "tom", 0.95)],
  funk: [hit(12, "snare", 0.8), hit(13, "snare", 0.4), hit(14, "snare", 0.6), hit(15, "snare", 0.9)],
  seco: [hit(12, "snare", 0.6), hit(13, "snare", 0.65), hit(14, "snare", 0.75), hit(15, "snare", 0.9)],
};

/** Finalização inicial de um modelo (só no 4/4; nos outros compassos começa igual ao padrão): o groove cede aos últimos tempos a um rufo. */
function finalDoModelo(id: IdEstilo, base: HitBateria[], metrica: Metrica): HitBateria[] {
  const familia = FAMILIA_FINAL[id];
  if (metrica !== "4/4" || !familia) return []; // sem finalização pronta: a aba começa vazia e o modo automático a ignora
  const fill = FINAIS[familia];
  const inicio = Math.min(...fill.map((h) => h.passo));
  const mantidos = base.filter((h) => h.passo < inicio || (h.som === "kick" && h.passo < 12 && !fill.some((x) => x.passo === h.passo)));
  return [...mantidos, ...fill];
}

/** Grade de um modelo: o padrão é a levada original; as variações vêm das variações antigas, sem repetir; a última aba é a finalização. */
export function gradesDoModelo(id: IdEstilo, metrica: Metrica): Grades {
  const n = METRICAS.find((m) => m.id === metrica)!.passos;
  const base = padrao(id, metrica, 0).bateria;
  const outras: HitBateria[][] = [];
  for (let k = 1; k < VARIACOES_BASE[id].length; k++) outras.push(padrao(id, metrica, k).bateria);
  const final = finalDoModelo(id, base, metrica);
  const grades = {} as Grades;
  for (const peca of PECAS) {
    const b = hitsParaPadrao(base, peca.id, n);
    const vistos = new Set([JSON.stringify(b)]);
    const variacoes: PadraoPeca[] = [];
    for (const hits of outras) {
      const p = hitsParaPadrao(hits, peca.id, n);
      const chave = JSON.stringify(p);
      if (!vistos.has(chave) && variacoes.length < VARIACOES_POR_PECA - 1) {
        vistos.add(chave);
        variacoes.push(p);
      }
    }
    // Variações sem desenho começam vazias: o modo automático as ignora até você desenhar.
    while (variacoes.length < VARIACOES_POR_PECA - 1) variacoes.push(Array.from({ length: n }, () => null));
    variacoes.push(hitsParaPadrao(final, peca.id, n));
    grades[peca.id] = { base: b, variacoes };
  }
  return grades;
}

export function gradesDeTodasMetricas(id: IdEstilo): Record<Metrica, Grades> {
  return { "4/4": gradesDoModelo(id, "4/4"), "3/4": gradesDoModelo(id, "3/4"), "6/8": gradesDoModelo(id, "6/8") };
}

/** Variação (1 a 6) sem nenhuma nota nas três peças: o modo automático a desconsidera. */
export function variacaoVazia(g: Grades, e: number): boolean {
  return PECAS.every((p) => (g[p.id].variacoes[e - 1] ?? []).every((c) => c === null));
}

/** Bateria do compasso: de cada peça, o padrão (0) ou a variação escolhida (1 a 3). */
export function hitsDaGrade(g: Grades, escolha: Record<Peca, number>): HitBateria[] {
  const hits: HitBateria[] = [];
  for (const peca of PECAS) {
    const gp = g[peca.id];
    const e = escolha[peca.id];
    const pad = e === 0 ? gp.base : gp.variacoes[e - 1] ?? gp.base;
    pad.forEach((c, passo) => {
      if (c) hits.push({ passo, som: c.som, vel: c.vel });
    });
  }
  return hits;
}

/** Acordes dos compassos 3/4 e 6/8: um por bumbo, durando até o próximo. */
export function compDosBumbos(bateria: HitBateria[], total: number): HitComp[] {
  const ks = [...new Set(bateria.filter((h) => h.som === "kick").map((h) => h.passo))].sort((x, y) => x - y);
  return ks.map((p, i) => ({ passo: p, dur: (ks[i + 1] ?? total) - p, vel: i === 0 ? 0.68 : 0.54 }));
}
