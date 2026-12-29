import type { FonteSom } from "./estilos";

/** Catálogo de sons (bibliotecas) de cada instrumento da banda. */
export type CanalBanda = "comp" | "baixo" | "bateria";

export interface Som {
  id: string;
  nome: string;
  fonte: FonteSom;
}

const gm = (banco: number, programa: number): FonteSom => ({ tipo: "gm", banco, programa });
const sf = (nome: string): FonteSom => ({ tipo: "sf", nome });

export const SONS: Record<CanalBanda, Som[]> = {
  comp: [
    { id: "piano-splendid", nome: "Piano de cauda (Splendid)", fonte: { tipo: "piano" } },
    { id: "piano-gu", nome: "Piano de cauda (GeneralUser)", fonte: gm(0, 0) },
    { id: "piano-brilhante", nome: "Piano brilhante", fonte: gm(0, 1) },
    { id: "rhodes", nome: "Rhodes", fonte: gm(0, 4) },
    { id: "wurlitzer", nome: "Wurlitzer", fonte: { tipo: "ep", nome: "WurlitzerEP200" } },
    { id: "cp80", nome: "Piano elétrico CP80", fonte: { tipo: "ep", nome: "CP80" } },
    { id: "pianet", nome: "Pianet", fonte: { tipo: "ep", nome: "PianetT" } },
    { id: "pad-warm", nome: "Pad quente (Warm)", fonte: gm(0, 89) },
    { id: "pad-newage", nome: "Pad New Age", fonte: gm(0, 88) },
    { id: "pad-coro", nome: "Pad coro (Choir)", fonte: gm(0, 91) },
    { id: "pad-cordas", nome: "Pad de cordas", fonte: gm(0, 50) },
    { id: "violao-nylon", nome: "Violão nylon", fonte: sf("acoustic_guitar_nylon") },
    { id: "violao-nylon-gu", nome: "Violão nylon (GeneralUser)", fonte: gm(0, 24) },
    { id: "violao-aco", nome: "Violão aço", fonte: sf("acoustic_guitar_steel") },
    { id: "violao-aco-gu", nome: "Violão aço (GeneralUser)", fonte: gm(0, 25) },
    { id: "guitarra-clean", nome: "Guitarra limpa", fonte: sf("electric_guitar_clean") },
    { id: "guitarra-clean-gu", nome: "Guitarra limpa (GeneralUser)", fonte: gm(0, 27) },
    { id: "guitarra-jazz", nome: "Guitarra jazz", fonte: sf("electric_guitar_jazz") },
    { id: "guitarra-jazz-gu", nome: "Guitarra jazz (GeneralUser)", fonte: gm(0, 26) },
  ],
  baixo: [
    { id: "contrabaixo", nome: "Contrabaixo acústico (pizzicato)", fonte: { tipo: "contrabaixo" } },
    { id: "contrabaixo-gu", nome: "Contrabaixo (GeneralUser)", fonte: gm(0, 32) },
    { id: "baixo-dedo", nome: "Baixo elétrico (dedos)", fonte: sf("electric_bass_finger") },
    { id: "baixo-dedo-gu", nome: "Baixo elétrico dedos (GeneralUser)", fonte: gm(0, 33) },
    { id: "baixo-palheta", nome: "Baixo elétrico (palheta)", fonte: sf("electric_bass_pick") },
    { id: "baixo-palheta-gu", nome: "Baixo palheta (GeneralUser)", fonte: gm(0, 34) },
    { id: "fretless", nome: "Baixo fretless", fonte: sf("fretless_bass") },
    { id: "fretless-gu", nome: "Fretless (GeneralUser)", fonte: gm(0, 35) },
    { id: "slap", nome: "Baixo slap", fonte: sf("slap_bass_1") },
    { id: "slap-gu", nome: "Slap (GeneralUser)", fonte: gm(0, 36) },
  ],
  bateria: [
    { id: "kit-standard", nome: "Kit padrão", fonte: gm(128, 0) },
    { id: "kit-room", nome: "Kit sala", fonte: gm(128, 8) },
    { id: "kit-power", nome: "Kit rock (power)", fonte: gm(128, 16) },
    { id: "kit-jazz", nome: "Kit jazz", fonte: gm(128, 32) },
    { id: "kit-brush", nome: "Kit vassourinhas", fonte: gm(128, 40) },
    { id: "lm2", nome: "LM-2 (máquina de ritmo)", fonte: { tipo: "lm2" } },
  ],
};

/** Som inicial de cada instrumento. */
export const SOM_PADRAO: Record<CanalBanda, string> = {
  comp: "piano-splendid",
  baixo: "contrabaixo",
  bateria: "kit-standard",
};

export function somPorId(canal: CanalBanda, id: string): Som {
  return SONS[canal].find((s) => s.id === id) ?? SONS[canal].find((s) => s.id === SOM_PADRAO[canal])!;
}
