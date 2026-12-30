import { SoundFont2 } from "soundfont2";

/** Tocador de bancos SF2 (GeneralUser GS). Monta um instrumento a partir de um preset (bank/programa):
 * kits de bateria têm uma peça por instrumento, e por isso não bastam os carregadores prontos. */

export const URL_BANCO = "/bancos/GeneralUser-GS.sf2";
const CACHE = "fitforge-bancos";

let bancoPromise: Promise<SoundFont2> | null = null;

/** Baixa o banco uma vez e guarda no aparelho (Cache API) para funcionar offline. */
export function carregarBanco(): Promise<SoundFont2> {
  bancoPromise ??= (async () => {
    let resposta: Response | undefined;
    try {
      const cache = await caches.open(CACHE);
      resposta = await cache.match(URL_BANCO);
      if (!resposta) {
        const nova = await fetch(URL_BANCO);
        if (!nova.ok) throw new Error("banco indisponível");
        await cache.put(URL_BANCO, nova.clone());
        resposta = nova;
      }
    } catch {
      resposta = await fetch(URL_BANCO);
      if (!resposta.ok) throw new Error("banco indisponível");
    }
    return SoundFont2.from(new Uint8Array(await resposta.arrayBuffer()));
  })().catch((e) => {
    bancoPromise = null;
    throw e;
  });
  return bancoPromise;
}

interface Zona {
  lo: number;
  hi: number;
  velLo: number;
  velHi: number;
  amostra: { header: { name: string; sampleRate: number; originalPitch: number; pitchCorrection: number; startLoop: number; endLoop: number }; data: Int16Array };
  raiz: number;
  afinacao: number; // centésimos
  escala: number; // centésimos por semitom (0 nos kits de bateria)
  ganho: number;
  pan: number;
  laco: boolean;
  release: number; // s
  classe: number;
}

// Números dos geradores do formato SF2.
const G = { pan: 17, release: 38, chave: 43, vel: 44, atenuacao: 48, afinaGrossa: 51, afinaFina: 52, escala: 56, classe: 57, modo: 54, raiz: 58 } as const;

type Gens = Record<number, { value?: number; range?: { lo: number; hi: number } } | undefined>;
const valor = (g: Gens, id: number): number | undefined => g[id]?.value;

export function zonasDoPreset(sf: SoundFont2, banco: number, programa: number): Zona[] {
  const preset = sf.presets.find((p) => p.header.bank === banco && p.header.preset === programa);
  if (!preset) throw new Error(`Preset ${banco}:${programa} não encontrado`);
  const zonas: Zona[] = [];
  for (const pz of preset.zones) {
    const pg = pz.generators as Gens;
    const instr = pz.instrument;
    if (!instr) continue;
    const pLo = pg[G.chave]?.range?.lo ?? 0;
    const pHi = pg[G.chave]?.range?.hi ?? 127;
    const pvLo = pg[G.vel]?.range?.lo ?? 0;
    const pvHi = pg[G.vel]?.range?.hi ?? 127;
    for (const iz of instr.zones) {
      if (!iz.sample) continue;
      const ig = iz.generators as Gens;
      const lo = Math.max(pLo, ig[G.chave]?.range?.lo ?? 0);
      const hi = Math.min(pHi, ig[G.chave]?.range?.hi ?? 127);
      const velLo = Math.max(pvLo, ig[G.vel]?.range?.lo ?? 0);
      const velHi = Math.min(pvHi, ig[G.vel]?.range?.hi ?? 127);
      if (lo > hi || velLo > velHi) continue;
      const h = iz.sample.header;
      const raiz = valor(ig, G.raiz);
      const modo = valor(ig, G.modo) ?? 0; // 1 e 3 = com laço
      const release = valor(ig, G.release);
      zonas.push({
        lo,
        hi,
        velLo,
        velHi,
        amostra: iz.sample as Zona["amostra"],
        raiz: raiz !== undefined && raiz >= 0 && raiz <= 127 ? raiz : h.originalPitch,
        afinacao: (valor(ig, G.afinaGrossa) ?? 0) * 100 + (valor(ig, G.afinaFina) ?? 0) + h.pitchCorrection,
        escala: valor(ig, G.escala) ?? 100,
        // Convenção dos players de SF2: a atenuação em centibels vale 40%.
        ganho: Math.pow(10, -(0.4 * ((valor(ig, G.atenuacao) ?? 0) + (valor(pg, G.atenuacao) ?? 0))) / 200),
        pan: Math.max(-1, Math.min(1, ((valor(ig, G.pan) ?? 0) + (valor(pg, G.pan) ?? 0)) / 500)),
        // O modo de laço costuma estar na zona global do instrumento (que não lemos): nos melódicos vale o laço da amostra.
        laco: banco !== 128 && (valor(ig, G.modo) === undefined || modo === 1 || modo === 3) && h.endLoop > h.startLoop + 8 && h.startLoop >= 0,
        release: release !== undefined ? Math.min(0.6, Math.max(0.08, Math.pow(2, release / 1200))) : 0.25,
        classe: valor(ig, G.classe) ?? 0,
      });
    }
  }
  return zonas;
}

const buffers = new WeakMap<object, AudioBuffer>();
function bufferDe(c: BaseAudioContext, a: Zona["amostra"]): AudioBuffer {
  let b = buffers.get(a);
  if (!b) {
    const f = new Float32Array(a.data.length);
    for (let i = 0; i < f.length; i++) f[i] = a.data[i] / 32768;
    b = c.createBuffer(1, Math.max(1, f.length), a.header.sampleRate);
    b.getChannelData(0).set(f);
    buffers.set(a, b);
  }
  return b;
}

export interface OpcoesSf2 {
  banco: number;
  programa: number;
  /** Notas que serão tocadas; só as amostras dessas notas são decodificadas (poupa memória). */
  notas: number[];
  volume: number; // 0..127, como nas outras fontes
  /** Ajuste de afinação por nota MIDI, em semitons (kits: caixa e tons mais graves). */
  afinacao?: Record<number, number>;
  /** Release mínimo (s): notas de piano e baixo soltam devagar, como com o pedal. */
  releaseMin?: number | (() => number);
}

/** Instrumento de um preset do banco, com a mesma interface dos outros (start/stop/ready). */
export class InstrumentoSf2 {
  readonly ready: Promise<void>;
  private zonas: Zona[] = [];
  private ativos = new Set<AudioBufferSourceNode>();
  private porClasse = new Map<number, GainNode>();
  /** Última voz de cada nota (melódicos): quando a mesma nota volta, a anterior é abafada para não acumular. */
  private porNota = new Map<number, GainNode>();

  constructor(
    private ctx: AudioContext,
    private destino: AudioNode,
    private opcoes: OpcoesSf2,
  ) {
    this.ready = carregarBanco().then((sf) => {
      const todas = zonasDoPreset(sf, opcoes.banco, opcoes.programa);
      this.zonas = todas.filter((z) => opcoes.notas.some((n) => n >= z.lo && n <= z.hi));
      for (const z of this.zonas) bufferDe(ctx, z.amostra);
    });
  }

  start(e: { note: string | number; velocity?: number; time?: number; duration?: number; detune?: number; destino?: AudioNode }) {
    const nota = Number(e.note);
    const vel = Math.max(1, Math.min(127, Math.round(e.velocity ?? 90)));
    const t = Math.max(e.time ?? 0, this.ctx.currentTime);
    const escolhidas = this.zonas.filter((z) => nota >= z.lo && nota <= z.hi && vel >= z.velLo && vel <= z.velHi);
    if (this.opcoes.banco !== 128) {
      const anterior = this.porNota.get(nota);
      if (anterior) {
        anterior.gain.cancelScheduledValues(t);
        anterior.gain.setTargetAtTime(0, t, 0.06);
      }
    }
    const vozes: { g: GainNode; rel: number; solta: number }[] = [];
    for (const z of escolhidas) vozes.push(this.tocar(z, nota, vel, t, e.duration, e.detune ?? 0, e.destino));
    // Devolve um corte: solta a nota no instante dado (se ela ainda estiver soando), com o release do som.
    return (quando?: number) => {
      const q = Math.max(quando ?? 0, this.ctx.currentTime);
      for (const v of vozes) {
        if (q >= v.solta) continue;
        v.g.gain.cancelScheduledValues(q);
        v.g.gain.setTargetAtTime(0, q, Math.max(0.03, v.rel / 4));
      }
    };
  }

  private tocar(z: Zona, nota: number, vel: number, t: number, duracao?: number, detune = 0, destino?: AudioNode): { g: GainNode; rel: number; solta: number } {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = bufferDe(c, z.amostra);
    src.playbackRate.value = Math.pow(2, ((nota - z.raiz) * (z.escala / 100)) / 12 + z.afinacao / 1200 + (this.opcoes.afinacao?.[nota] ?? 0) / 12 + detune / 1200);
    if (z.laco) {
      src.loop = true;
      src.loopStart = z.amostra.header.startLoop / z.amostra.header.sampleRate;
      src.loopEnd = z.amostra.header.endLoop / z.amostra.header.sampleRate;
    }
    const g = c.createGain();
    const alvo = z.ganho * Math.pow(vel / 127, 0.9) * (this.opcoes.volume / 100);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(alvo, t + 0.003);
    // Peças do mesmo grupo se cortam (chimbal fechado corta o aberto).
    if (z.classe) {
      const anterior = this.porClasse.get(z.classe);
      if (anterior) {
        anterior.gain.cancelScheduledValues(t);
        anterior.gain.setTargetAtTime(0, t, 0.01);
      }
      this.porClasse.set(z.classe, g);
    }
    let fim: number | undefined;
    let relFim = 0.1;
    let soltaEm = Infinity;
    if (duracao !== undefined) {
      // Nota com duração: solta com um release curto. Peças de bateria são tocadas sem duração e vão até o fim.
      const solta = t + duracao;
      g.gain.setValueAtTime(alvo, solta);
      const minimo = typeof this.opcoes.releaseMin === "function" ? this.opcoes.releaseMin() : (this.opcoes.releaseMin ?? 0);
      const rel = Math.max(z.release, minimo);
      relFim = rel;
      soltaEm = solta;
      g.gain.setTargetAtTime(0, solta, rel / 4);
      fim = solta + rel * 1.6 + 0.05;
    }
    const pan = c.createStereoPanner();
    pan.pan.value = z.pan;
    if (this.opcoes.banco !== 128) this.porNota.set(nota, g);
    src.connect(g).connect(pan).connect(destino ?? this.destino);
    src.start(t);
    if (fim !== undefined) src.stop(fim);
    this.ativos.add(src);
    src.onended = () => {
      this.ativos.delete(src);
      src.disconnect();
      g.disconnect();
      pan.disconnect();
    };
    return { g, rel: relFim, solta: soltaEm };
  }

  stop() {
    for (const s of this.ativos) {
      try {
        s.stop();
      } catch {
        /* já parada */
      }
    }
    this.ativos.clear();
  }
}
