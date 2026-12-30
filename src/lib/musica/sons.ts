import type { FonteSom, SomBateria } from "./estilos";

/** Catálogo de sons (bibliotecas) de cada instrumento da banda. */
export type CanalBanda = "comp" | "baixo" | "bateria";

export interface Som {
  id: string;
  nome: string;
  fonte: FonteSom;
  /** Passa por um filtro de graves com leve saturação (baixo mais cheio e pesado). */
  pesado?: boolean;
  /** Passa por um tratamento de palco (brilho, médios definidos e compressão leve): piano estilo Nord. */
  palco?: boolean;
  /** Kits: afinação (semitons) de cada peça em relação ao kit original. */
  afina?: Partial<Record<SomBateria, number>>;
}

const gm = (banco: number, programa: number): FonteSom => ({ tipo: "gm", banco, programa });
const sf = (nome: string): FonteSom => ({ tipo: "sf", nome });

export const SONS: Record<CanalBanda, Som[]> = {
  comp: [
    { id: "piano-splendid", nome: "Piano de cauda (Splendid)", fonte: { tipo: "piano" } },
    { id: "piano-salamander", nome: "Piano de cauda (Salamander)", fonte: { tipo: "salamander" } },
    { id: "piano-nord", nome: "Piano de palco (estilo Nord)", fonte: { tipo: "salamander" }, palco: true },
    { id: "piano-gu", nome: "Piano de cauda (GeneralUser)", fonte: gm(0, 0) },
    { id: "rhodes", nome: "Rhodes", fonte: gm(0, 4) },
    { id: "wurlitzer", nome: "Wurlitzer", fonte: { tipo: "ep", nome: "WurlitzerEP200" } },
    { id: "cp80", nome: "Piano elétrico CP80", fonte: { tipo: "ep", nome: "CP80" } },
    { id: "pianet", nome: "Pianet", fonte: { tipo: "ep", nome: "PianetT" } },
    { id: "pad-worship", nome: "Pad Worship (Halo)", fonte: gm(0, 94) },
    { id: "pad-atmosfera", nome: "Pad Atmosfera (Worship)", fonte: gm(0, 99) },
  ],
  baixo: [
    { id: "contrabaixo-gu", nome: "Contrabaixo (GeneralUser)", fonte: gm(0, 32) },
    { id: "baixo-dedo", nome: "Baixo elétrico (dedos)", fonte: sf("electric_bass_finger") },
    { id: "baixo-pesado-dedo", nome: "Baixo pesado (dedos, saturado)", fonte: gm(0, 33), pesado: true },
    { id: "baixo-synth2", nome: "Baixo synth 2", fonte: gm(0, 39), pesado: true },
  ],
  bateria: [
    { id: "kit-room", nome: "Kit sala", fonte: gm(128, 8) },
    { id: "kit-jazz", nome: "Kit jazz", fonte: gm(128, 32) },
    { id: "kit-worship", nome: "Kit worship (caixa e tons graves)", fonte: gm(128, 8), afina: { kick: -2, snare: -4, clave: -3, tom: -5, "tom-agudo": -5, "tom-chao": -5 } },
    { id: "kit-groove", nome: "Kit groove (bumbo e caixa mais gordos)", fonte: gm(128, 8), afina: { kick: -2, snare: -2, tom: -2, "tom-agudo": -2, "tom-chao": -2 } },
    { id: "kit-pop-apertado", nome: "Kit pop apertado (caixa e bumbo secos)", fonte: gm(128, 8), afina: { kick: 2, snare: 2, clave: 2, tom: 3, "tom-agudo": 3, "tom-chao": 3 } },
    { id: "kit-eletronico", nome: "Kit eletrônico", fonte: gm(128, 24) },
    { id: "kit-808", nome: "Kit 808 / 909", fonte: gm(128, 25) },
    { id: "kit-dance", nome: "Kit dance", fonte: gm(128, 26) },
  ],
};

/** Som inicial de cada instrumento. */
export const SOM_PADRAO: Record<CanalBanda, string> = {
  comp: "piano-splendid",
  baixo: "contrabaixo-gu",
  bateria: "kit-room",
};

export function somPorId(canal: CanalBanda, id: string): Som {
  return SONS[canal].find((s) => s.id === id) ?? SONS[canal].find((s) => s.id === SOM_PADRAO[canal])!;
}
