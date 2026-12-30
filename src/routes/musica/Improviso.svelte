<script lang="ts">
  import { voltar } from "../../lib/router.svelte";
  import {
    improviso,
    BPM_MIN_IMPROVISO,
    BPM_MAX_IMPROVISO,
    alternarImproviso,
    pararImproviso,
    iniciarImproviso,
    aoMudarImproviso,
    ajustarTomImproviso,
    definirTomImproviso,
    definirBpmImproviso,
    definirVariacaoCompassoImproviso,
    alternarRepetirCompassoImproviso,
    definirMetricaImproviso,
    definirSomImproviso,
    definirPadImproviso,
    definirVolumePadImproviso,
    carregarModeloImproviso,
    definirPassoGrade,
    copiarPadraoParaVariacao,
    limparVariacaoGrade,
    limparTudoGrade,
    definirPecaMixImproviso,
    definirAbaBateriaImproviso,
    alternarBateriaAutoImproviso,
    definirVolumeImproviso,
    alternarMudoImproviso,
    definirBatidasPorTempoImproviso,
    definirMixImproviso,
    definirGeralImproviso,
    adicionarCompassoImproviso,
    converterMidiImproviso,
    voltarAutomaticoMidiImproviso,
    definirCelulaMidi,
    limparVariacaoMidi,
    copiarMidiParaVariacao,
  novaBaseImproviso,
    removerCompassoImproviso,
    duplicarCompassoImproviso,
    definirAcordeImproviso,
    alternarAnteciparImproviso,
    capturarBaseImproviso,
    aplicarBaseImproviso,
  } from "../../lib/musica/improviso.svelte";
  import { onMount } from "svelte";
  import { listMusicaBasesImproviso, salvarMusicaBaseImproviso, excluirMusicaBaseImproviso, type MusicaBaseImproviso } from "../../lib/musica/musicaApi";
  import { NOMES_TOM, cifra, lerCifra, nomeGrau, type Acorde } from "../../lib/musica/harmonia";
  import { ESTILOS, METRICAS, PECAS, NOMES_ABAS, nomeLongoAba, type IdEstilo, type PassoGrade, type Peca } from "../../lib/musica/estilos";
  import { SONS } from "../../lib/musica/sons";
  import { NOMES_INTERVALO, duracoesDe, nomeDuracao, type CelulaMidi, type InstMidi } from "../../lib/musica/midi";
  import { ideias, carregarIdeias, iniciarIdeia, pararIdeia, tocarIdeia, pararReproducaoIdeia, renomearIdeia, excluirIdeia } from "../../lib/musica/ideias.svelte";
  import { excluirGravacoesDoProjeto } from "../../lib/musica/gravacoesArmazem";
  import Knob from "./Knob.svelte";

  const INSTRUMENTOS = [
    { chave: "bateria", nome: "Bateria" },
    { chave: "baixo", nome: "Baixo" },
    { chave: "comp", nome: "Piano" },
  ] as const;
  // Grade da bateria: a aba escolhida (0 = padrão, 1 a 5 = variações, 6 = final) vale para as três peças.
  const metricaAtual = $derived(METRICAS.find((m) => m.id === improviso.metrica)!);
  const colunas = $derived(metricaAtual.passos / 2);
  const passosPorTempo = $derived(improviso.metrica === "6/8" ? 6 : 4);

  // Sons de cada peça, na ordem em que o toque na casa os percorre (depois do último, a casa esvazia). Também é a legenda.
  interface Pincel {
    simbolo: string;
    nome: string;
    passo: PassoGrade;
  }
  const PINCEIS: Record<Peca, Pincel[]> = {
    chimbal: [
      { simbolo: "x", nome: "fechado", passo: { som: "hihat-closed", vel: 0.5 } },
      { simbolo: "X", nome: "fechado forte", passo: { som: "hihat-closed", vel: 0.95 } },
      { simbolo: "o", nome: "aberto", passo: { som: "hihat-open", vel: 0.6 } },
      { simbolo: "R", nome: "ride", passo: { som: "ride", vel: 0.55 } },
      { simbolo: "C", nome: "prato", passo: { som: "crash", vel: 0.8 } },
    ],
    caixa: [
      { simbolo: "S", nome: "caixa", passo: { som: "snare", vel: 0.6 } },
      { simbolo: "S", nome: "caixa forte", passo: { som: "snare", vel: 0.95 } },
      { simbolo: "·", nome: "fantasma", passo: { som: "snare", vel: 0.2 } },
      { simbolo: "a", nome: "aro", passo: { som: "clave", vel: 0.7 } },
      { simbolo: "k", nome: "baquetas", passo: { som: "stick", vel: 0.7 } },
      { simbolo: "w", nome: "bloco", passo: { som: "woodblock", vel: 0.7 } },
      { simbolo: "T1", nome: "tom agudo", passo: { som: "tom-agudo", vel: 0.6 } },
      { simbolo: "T2", nome: "tom médio", passo: { som: "tom", vel: 0.6 } },
      { simbolo: "T3", nome: "tom de chão", passo: { som: "tom-chao", vel: 0.6 } },
    ],
    bumbo: [
      { simbolo: "B", nome: "bumbo", passo: { som: "kick", vel: 0.6 } },
      { simbolo: "B", nome: "bumbo forte", passo: { som: "kick", vel: 1 } },
    ],
  };
  const forca = (vel: number) => (vel >= 0.8 ? "a" : vel < 0.3 ? "f" : "n");
  function indiceDoSom(peca: Peca, c: PassoGrade | null): number {
    if (!c) return -1;
    const lista = PINCEIS[peca];
    const exato = lista.findIndex((x) => x.passo.som === c.som && forca(x.passo.vel) === forca(c.vel));
    return exato >= 0 ? exato : lista.findIndex((x) => x.passo.som === c.som);
  }
  function tocarCelula(peca: Peca, aba: number, i: number, c: PassoGrade | null) {
    const lista = PINCEIS[peca];
    const proximo = c === null ? 0 : indiceDoSom(peca, c) + 1;
    definirPassoGrade(peca, aba, i, proximo >= 1 && proximo < lista.length ? { ...lista[proximo].passo } : proximo === 0 ? { ...lista[0].passo } : null);
  }
  // Menu de preenchimento: botão direito (ou toque longo) numa casa da grade.
  let menu = $state<{ peca: Peca; aba: number; i: number } | null>(null);
  let confirmaTudo = $state(false);
  /** Grade da bateria recolhida por padrão: fechada não tem botões nem acompanha a música (menos DOM e menos trabalho). */
  let editandoBateria = $state(false);
  /** Knobs travados por padrão (a tela rola por cima sem mexer neles); o cadeado do bloco libera a edição. */
  let knobsLiberados = $state<Record<"comp" | "baixo" | "bateria", boolean>>({ comp: false, baixo: false, bateria: false });
  // Baixo e piano em grade MIDI: recolhidos por padrão, como a bateria.
  let editandoMidi = $state<Record<InstMidi, boolean>>({ baixo: false, comp: false });
  let menuMidi = $state<{ inst: InstMidi; aba: number; i: number } | null>(null);
  let menuMidiAbertoEm = 0;
  let confirmaAuto = $state<InstMidi | null>(null);
  /** Última nota editada de cada instrumento: as próximas casas preenchidas nascem iguais. */
  const ultimaCelula: Record<InstMidi, CelulaMidi> = { baixo: { iv: 0, oit: 0, dur: 1, vel: 0.7 }, comp: { iv: 0, oit: 0, dur: 1, vel: 0.65 } };
  const celulaDoMenu = $derived(menuMidi ? (improviso.midi[menuMidi.inst]?.[improviso.metrica][menuMidi.aba]?.[menuMidi.i] ?? null) : null);
  // Como na bateria: toque curto põe a fundamental e alterna a força (normal → forte → fraca → remove);
  // toque longo (ou botão direito) abre o menu com nota, oitava, duração e força.
  let tempoLongoMidi: ReturnType<typeof setTimeout> | undefined;
  let longoMidi = false;
  function abrirMenuMidi(inst: InstMidi, aba: number, i: number) {
    if (!improviso.midi[inst]?.[improviso.metrica][aba]?.[i]) definirCelulaMidi(inst, aba, i, { ...ultimaCelula[inst], iv: 0, oit: 0 });
    menuMidiAbertoEm = Date.now();
    menuMidi = { inst, aba, i };
  }
  function iniciarToqueMidi(e: PointerEvent, inst: InstMidi, aba: number, i: number) {
    longoMidi = false;
    if (e.pointerType === "mouse") return;
    clearTimeout(tempoLongoMidi);
    tempoLongoMidi = setTimeout(() => {
      longoMidi = true;
      abrirMenuMidi(inst, aba, i);
    }, 450);
  }
  function cancelarToqueMidi() {
    clearTimeout(tempoLongoMidi);
  }
  function aoClicarCelulaMidi(inst: InstMidi, aba: number, i: number, c: CelulaMidi | null) {
    if (longoMidi) {
      longoMidi = false;
      return;
    }
    if (!c) return definirCelulaMidi(inst, aba, i, { ...ultimaCelula[inst], iv: 0, oit: 0, vel: 0.7 });
    if (c.vel < 0.5) return definirCelulaMidi(inst, aba, i, null);
    definirCelulaMidi(inst, aba, i, { ...c, vel: c.vel < 0.85 ? 1 : 0.35 });
  }
  function mudarCelulaMidi(parcial: Partial<CelulaMidi>) {
    if (!menuMidi || !celulaDoMenu) return;
    const nova = { ...celulaDoMenu, ...parcial };
    ultimaCelula[menuMidi.inst] = nova;
    definirCelulaMidi(menuMidi.inst, menuMidi.aba, menuMidi.i, nova);
  }
  function rotuloMidi(inst: InstMidi, c: CelulaMidi): string {
    return inst === "baixo" ? NOMES_INTERVALO[c.iv] + (c.oit > 0 ? "↑" : c.oit < 0 ? "↓" : "") : "♪";
  }
  /** Editor da base (compassos e acordes) aberto; fechado, só um marcador mostra onde a música está. */
  let baseEditavel = $state(true);
  const marcadorBase = $derived.by(() => {
    if (!improviso.tocando || improviso.compassoAtual < 0) return "Parado";
    const a = improviso.compassos[improviso.compassoAtual]?.acordes[improviso.acordeAtual];
    return "Compasso " + (improviso.compassoAtual + 1) + " de " + improviso.compassos.length + (a ? " · " + cifra(a, improviso.tom) : "");
  });
  /** Quantos compassos tem um projeto salvo. */
  function compassosDe(b: MusicaBaseImproviso | null): number {
    const d = b?.dados as { compassos?: unknown[] } | null | undefined;
    return Array.isArray(d?.compassos) ? d.compassos.length : 0;
  }
  /** Progressão de uma base salva, em cifras no tom em que foi salva (ex.: "C Am | F G"). */
  function resumoBase(dados: unknown): string {
    const d = dados as { tom?: number; compassos?: { acordes?: (Acorde | null)[] }[] } | null;
    if (!d || !Array.isArray(d.compassos)) return "";
    const tom = typeof d.tom === "number" ? d.tom : 0;
    return d.compassos
      .map((c) =>
        (c.acordes ?? [])
          .filter((a): a is Acorde => !!a)
          .map((a) => cifra(a, tom))
          .join(" "),
      )
      .join(" | ");
  }
  let tempoLongo: ReturnType<typeof setTimeout> | undefined;
  let longoAberto = false;
  function abrirMenu(peca: Peca, aba: number, i: number) {
    confirmaTudo = false;
    menuAbertoEm = Date.now();
    menu = { peca, aba, i };
  }
  let menuAbertoEm = 0;
  function iniciarToque(e: PointerEvent, peca: Peca, aba: number, i: number) {
    longoAberto = false;
    if (e.pointerType === "mouse") return;
    clearTimeout(tempoLongo);
    tempoLongo = setTimeout(() => {
      longoAberto = true;
      abrirMenu(peca, aba, i);
    }, 450);
  }
  function cancelarToque() {
    clearTimeout(tempoLongo);
  }
  function aoClicarCelula(peca: Peca, aba: number, i: number, c: PassoGrade | null) {
    if (longoAberto) {
      longoAberto = false;
      return;
    }
    tocarCelula(peca, aba, i, c);
  }
  function escolherNoMenu(passo: PassoGrade | null) {
    if (!menu) return;
    definirPassoGrade(menu.peca, menu.aba, menu.i, passo ? { ...passo } : null);
    menu = null;
  }
  const SIMBOLOS: Record<string, string> = { kick: "B", snare: "S", clave: "a", stick: "k", woodblock: "w", tom: "T2", "tom-agudo": "T1", "tom-chao": "T3", "hihat-closed": "x", "hihat-open": "o", ride: "R", crash: "C" };
  function simbolo(c: PassoGrade | null): string {
    if (!c) return "";
    if (c.som === "snare" && c.vel < 0.3) return "·";
    if (c.som === "hihat-closed" && c.vel >= 0.8) return "X";
    return SIMBOLOS[c.som] ?? "•";
  }

  // Projetos (bases salvas no Supabase). O projeto aberto salva sozinho a cada edição; excluir pede um segundo toque.
  let bases = $state<MusicaBaseImproviso[]>([]);
  /** A lista de projetos já chegou (evita piscar um card "Base" sem projeto enquanto carrega). */
  let basesCarregadas = $state(false);
  let nomeBase = $state("");
  let avisoBases = $state<string | null>(null);
  let pendente = $state<string | null>(null);
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const CHAVE_ATIVO = "fitforge_musica_projeto_ativo";
  let projetoAtivo = $state<string | null>(localStorage.getItem(CHAVE_ATIVO));
  function definirAtivo(id: string | null) {
    projetoAtivo = id;
    void carregarIdeias(id);
    if (id) localStorage.setItem(CHAVE_ATIVO, id);
    else localStorage.removeItem(CHAVE_ATIVO);
  }

  async function carregarBases() {
    try {
      bases = await listMusicaBasesImproviso();
      if (projetoAtivo && !bases.some((b) => b.id === projetoAtivo)) definirAtivo(null);
      avisoBases = null;
    } catch {
      avisoBases = "Não foi possível carregar os projetos.";
    } finally {
      basesCarregadas = true;
    }
  }

  // Salvamento automático do projeto aberto (espera 1,2 s sem mexer para gravar).
  let suprimirAuto = false;
  let temporizadorAuto: ReturnType<typeof setTimeout> | null = null;
  async function gravarAtivo() {
    temporizadorAuto = null;
    const id = projetoAtivo;
    const b = bases.find((x) => x.id === id);
    if (!id || !b) return;
    const dados = capturarBaseImproviso();
    try {
      await salvarMusicaBaseImproviso(id, b.nome, dados);
      bases = bases.map((x) => (x.id === id ? { ...x, dados } : x));
    } catch {
      avisoBases = "Não foi possível salvar o projeto.";
    }
  }
  function agendarAuto() {
    if (suprimirAuto || !projetoAtivo) return;
    if (temporizadorAuto) clearTimeout(temporizadorAuto);
    temporizadorAuto = setTimeout(gravarAtivo, 1200);
  }
  async function gravarPendente() {
    if (!temporizadorAuto) return;
    clearTimeout(temporizadorAuto);
    await gravarAtivo();
  }
  onMount(() => {
    void carregarBases();
    void carregarIdeias(projetoAtivo);
    aoMudarImproviso(agendarAuto);
    return () => {
      pararIdeia();
      pararReproducaoIdeia();
      aoMudarImproviso(null);
      void gravarPendente();
    };
  });

  /** Primeiro toque arma a ação (o botão pede confirmação); o segundo, em até 4 s, executa. */
  function confirmarAcao(chave: string, acao: () => Promise<void>) {
    if (pendente !== chave) {
      pendente = chave;
      clearTimeout(temporizador);
      temporizador = setTimeout(() => (pendente = null), 4000);
      return;
    }
    clearTimeout(temporizador);
    pendente = null;
    acao().catch(() => (avisoBases = "Não foi possível concluir a ação."));
  }
  async function abrirProjeto(b: MusicaBaseImproviso) {
    await gravarPendente();
    suprimirAuto = true;
    try {
      await aplicarBaseImproviso(b.dados);
    } finally {
      suprimirAuto = false;
    }
    rascunhos = {};
    definirAtivo(b.id);
    baseEditavel = true;
  }
  async function tocarProjeto(b: MusicaBaseImproviso) {
    if (improviso.tocando && projetoAtivo === b.id) {
      pararImproviso();
      return;
    }
    if (improviso.tocando) pararImproviso();
    await abrirProjeto(b);
    await iniciarImproviso();
  }
  async function excluirProjeto(b: MusicaBaseImproviso) {
    if (projetoAtivo === b.id) {
      if (temporizadorAuto) clearTimeout(temporizadorAuto);
      temporizadorAuto = null;
      definirAtivo(null);
    }
    await excluirMusicaBaseImproviso(b.id);
    await excluirGravacoesDoProjeto(b.id).catch(() => {});
    await carregarBases();
  }
  const mmss = (seg: number) => Math.floor(seg / 60) + ":" + String(Math.floor(seg % 60)).padStart(2, "0");
  let excluindoIdeia = $state<string | null>(null);
  const temAcordes = () => improviso.compassos.some((c) => c.acordes.some(Boolean));
  async function executarCriacao(nome: string) {
    await gravarPendente();
    suprimirAuto = true;
    novaBaseImproviso();
    suprimirAuto = false;
    rascunhos = {};
    const id = await salvarMusicaBaseImproviso(null, nome, capturarBaseImproviso());
    nomeBase = "";
    await carregarBases();
    definirAtivo(id);
    baseEditavel = false;
  }
  /** Projeto novo em branco. Se há uma base ainda sem projeto, pede confirmação antes de descartá-la. */
  function criarProjeto() {
    const nome = nomeBase.trim();
    if (!nome) return;
    if (!projetoAtivo && temAcordes()) confirmarAcao("novo", () => executarCriacao(nome));
    else executarCriacao(nome).catch(() => (avisoBases = "Não foi possível criar o projeto."));
  }

  // Texto em edição de cada caixa ("compasso-caixa"). Só some quando o acorde é aceito ou a caixa fica vazia.
  let rascunhos = $state<Record<string, string>>({});

  function texto(i: number, j: number): string {
    const k = `${i}-${j}`;
    if (k in rascunhos) return rascunhos[k];
    const a = improviso.compassos[i].acordes[j];
    return a ? cifra(a, improviso.tom) : "";
  }
  function invalido(i: number, j: number): boolean {
    const k = `${i}-${j}`;
    return k in rascunhos && rascunhos[k].trim() !== "" && lerCifra(rascunhos[k], improviso.tom) === null;
  }
  function confirmar(i: number, j: number) {
    const k = `${i}-${j}`;
    if (!(k in rascunhos)) return;
    const t = rascunhos[k].trim();
    if (t === "") {
      definirAcordeImproviso(i, j, null);
    } else {
      const a = lerCifra(t, improviso.tom);
      if (!a) return; // continua vermelho até corrigir
      definirAcordeImproviso(i, j, a);
    }
    delete rascunhos[k];
  }
  function aoRemoverCompasso(i: number) {
    removerCompassoImproviso(i);
    rascunhos = {};
  }
  function aoDigitarBpm(e: Event) {
    const alvo = e.currentTarget as HTMLInputElement;
    definirBpmImproviso(Number(alvo.value) || improviso.bpm);
    alvo.value = String(improviso.bpm);
  }
</script>

{#if menuMidi && celulaDoMenu}
  <div class="fundo-menu" role="presentation" onclick={() => Date.now() - menuMidiAbertoEm > 300 && (menuMidi = null)}></div>
  <div class="menu-grade menu-midi" role="dialog" aria-label="Editar nota">
    <div class="menu-titulo">{INSTRUMENTOS.find((x) => x.chave === menuMidi!.inst)?.nome} · passo {menuMidi.i + 1} · {nomeLongoAba(menuMidi.aba)}</div>
    {#if menuMidi.inst === "baixo"}
      <div class="rotulo-menu">Nota (a partir da fundamental do acorde)</div>
      <div class="menu-opcoes quatro">
        {#each NOMES_INTERVALO as n, k (k)}
          <button class="menu-opcao" class:marcada={celulaDoMenu.iv === k} onclick={() => mudarCelulaMidi({ iv: k })}>{n}</button>
        {/each}
      </div>
      <div class="rotulo-menu">Oitava</div>
      <div class="menu-opcoes tres">
        {#each [[-1, "Grave ↓"], [0, "Normal"], [1, "Agudo ↑"]] as [o, nome] (o)}
          <button class="menu-opcao" class:marcada={celulaDoMenu.oit === o} onclick={() => mudarCelulaMidi({ oit: o as number })}>{nome}</button>
        {/each}
      </div>
    {/if}
    <div class="rotulo-menu">Duração</div>
    <div class="menu-opcoes tres">
      {#each duracoesDe(improviso.metrica) as d (d)}
        <button class="menu-opcao" class:marcada={celulaDoMenu.dur === d} onclick={() => mudarCelulaMidi({ dur: d })}>{nomeDuracao(d, improviso.metrica)}</button>
      {/each}
    </div>
    <div class="rotulo-menu">Força</div>
    <div class="menu-opcoes tres">
      {#each [[0.35, "Fraca"], [0.7, "Normal"], [1, "Forte"]] as [v, nome] (v)}
        <button class="menu-opcao" class:marcada={Math.abs(celulaDoMenu.vel - (v as number)) < 0.18} onclick={() => mudarCelulaMidi({ vel: v as number })}>{nome}</button>
      {/each}
    </div>
    <div class="limpezas">
      <button
        class="link perigo"
        onclick={() => {
          definirCelulaMidi(menuMidi!.inst, menuMidi!.aba, menuMidi!.i, null);
          menuMidi = null;
        }}>Remover nota</button
      >
      <button class="link" onclick={() => (menuMidi = null)}>Pronto</button>
    </div>
  </div>
{/if}

{#if menu}
  <div class="fundo-menu" role="presentation" onclick={() => Date.now() - menuAbertoEm > 400 && (menu = null)}></div>
  <div class="menu-grade" role="dialog" aria-label="Preencher casa">
    <div class="menu-titulo">{PECAS.find((p) => p.id === menu!.peca)?.nome} · passo {menu.i + 1} · {menu.aba === 0 ? "variação 1 (padrão)" : nomeLongoAba(menu.aba)}</div>
    <div class="menu-opcoes">
      {#each PINCEIS[menu.peca] as pc, k (k)}
        <button class="menu-opcao" class:tom={pc.passo.som.startsWith("tom")} onclick={() => escolherNoMenu(pc.passo)}><b>{pc.simbolo}</b> {pc.nome}</button>
      {/each}
      <button class="menu-opcao" onclick={() => escolherNoMenu(null)}><b>∅</b> vazio</button>
    </div>
    <div class="limpezas">
      <button
        class="link perigo"
        onclick={() => {
          limparVariacaoGrade(menu!.aba);
          menu = null;
        }}>Limpar {nomeLongoAba(menu.aba)}</button
      >
      <button
        class="link perigo"
        onclick={() => {
          if (confirmaTudo) {
            limparTudoGrade();
            confirmaTudo = false;
            menu = null;
          } else {
            confirmaTudo = true;
          }
        }}>{confirmaTudo ? "Limpar tudo mesmo?" : "Limpar tudo"}</button
      >
    </div>
    <button class="link" onclick={() => (menu = null)}>Fechar</button>
  </div>
{/if}

<div class="container has-bottom-nav">
  <div class="header">
    <div class="titulo-linha">
      <button class="voltar" onclick={() => voltar("/musica")} aria-label="Voltar">‹</button>
      <h1>Improviso</h1>
    </div>
  </div>


  <div class="bpm-bloco">
    <input
      class="bpm-valor"
      type="number"
      inputmode="numeric"
      min={BPM_MIN_IMPROVISO}
      max={BPM_MAX_IMPROVISO}
      value={improviso.bpm}
      onchange={aoDigitarBpm}
      aria-label="BPM"
    />
    <span class="bpm-rotulo">BPM</span>
  </div>
  <input
    class="deslizante bpm-deslizante"
    type="range"
    min={BPM_MIN_IMPROVISO}
    max={BPM_MAX_IMPROVISO}
    step="1"
    value={improviso.bpm}
    style={`--p:${((improviso.bpm - BPM_MIN_IMPROVISO) / (BPM_MAX_IMPROVISO - BPM_MIN_IMPROVISO)) * 100}%`}
    oninput={(e) => definirBpmImproviso(Number(e.currentTarget.value))}
    aria-label="BPM"
  />
  <div class="ajustes-bpm">
    <button onclick={() => definirBpmImproviso(improviso.bpm - 5)}>−5</button>
    <button onclick={() => definirBpmImproviso(improviso.bpm - 1)}>−1</button>
    <button onclick={() => definirBpmImproviso(improviso.bpm + 1)}>+1</button>
    <button onclick={() => definirBpmImproviso(improviso.bpm + 5)}>+5</button>
  </div>

  <div class="painel">
    <div class="linha-compasso">
      <div class="bloco">
        <span class="rotulo">Compasso</span>
        <div class="chips">
          {#each METRICAS as m (m.id)}
            <button class="chip" class:ativo={improviso.metrica === m.id} onclick={() => definirMetricaImproviso(m.id)}>{m.id}</button>
          {/each}
        </div>
      </div>
      <div class="bloco bloco-direita">
        <span class="rotulo">Batidas por tempo</span>
        <div class="chips">
          {#each [1, 2, 4] as n (n)}
            <button class="chip" class:ativo={improviso.batidasPorTempo === n} onclick={() => definirBatidasPorTempoImproviso(n as 1 | 2 | 4)}>{n}</button>
          {/each}
        </div>
      </div>
    </div>
    <div class="canal">
      <span class="canal-nome">Metrônomo</span>
      <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.volumes.metronomo} style={`--p:${improviso.volumes.metronomo}%`} oninput={(e) => definirVolumeImproviso("metronomo", Number(e.currentTarget.value))} aria-label="Volume: metrônomo" />
      <span class="canal-valor">{improviso.volumes.metronomo}</span>
    </div>
  </div>

  <div class="painel">
    <span class="rotulo">Modelo de levada</span>
    <select
      class="seletor-levada"
      value=""
      onchange={(e) => {
        const v = e.currentTarget.value;
        if (v) carregarModeloImproviso(v as IdEstilo);
        e.currentTarget.value = "";
      }}
    >
      <option value="" disabled>Carregar modelo…</option>
      {#each ESTILOS as e (e.id)}
        <option value={e.id}>{e.nome}</option>
      {/each}
    </select>
      <div class="canal">
        <span class="canal-nome">Humanizar</span>
        <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.geral.humano} style={`--p:${improviso.geral.humano}%`} oninput={(e) => definirGeralImproviso("humano", Number(e.currentTarget.value))} aria-label="Humanizar: quanto a banda varia tempo, força e duração" />
        <span class="canal-valor">{improviso.geral.humano}</span>
      </div>
    <div class="canal">
      <span class="canal-nome">Volume geral</span>
      <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.geral.volume} style={`--p:${improviso.geral.volume}%`} oninput={(e) => definirGeralImproviso("volume", Number(e.currentTarget.value))} aria-label="Volume geral" />
      <span class="canal-valor">{improviso.geral.volume}</span>
    </div>
    <div class="canal">
      <span class="canal-nome">Compressor</span>
      <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.geral.compressor} style={`--p:${improviso.geral.compressor}%`} oninput={(e) => definirGeralImproviso("compressor", Number(e.currentTarget.value))} aria-label="Compressor geral" />
      <span class="canal-valor">{improviso.geral.compressor}</span>
    </div>
  </div>

  {#each INSTRUMENTOS as inst (inst.chave)}
    <div class="painel instrumento">
      <div class="topo-geral">
        <span class="instr-nome">{inst.nome}</span>
        <div class="acoes-topo">
        <button
          class="mudo cadeado"
          class:ativo={knobsLiberados[inst.chave]}
          aria-pressed={knobsLiberados[inst.chave]}
          aria-label={knobsLiberados[inst.chave] ? "Travar os knobs: " + inst.nome : "Liberar os knobs para editar: " + inst.nome}
          onclick={() => (knobsLiberados[inst.chave] = !knobsLiberados[inst.chave])}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            {#if knobsLiberados[inst.chave]}
              <path d="M8 11V8a4 4 0 0 1 7.5-2" />
            {:else}
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            {/if}
          </svg>
        </button>
        <button class="mudo" class:ativo={improviso.mudos[inst.chave]} aria-pressed={improviso.mudos[inst.chave]} aria-label={improviso.mudos[inst.chave] ? "Ativar " + inst.nome : "Silenciar " + inst.nome} onclick={() => alternarMudoImproviso(inst.chave)}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" stroke="none" />
            {#if improviso.mudos[inst.chave]}
              <path d="M16 9.5l5 5M21 9.5l-5 5" />
            {:else}
              <path d="M15.5 9a4 4 0 0 1 0 6" />
              <path d="M18 6.5a8 8 0 0 1 0 11" />
            {/if}
          </svg>
        </button>
        </div>
      </div>
      <label class="seletor">
        <span>Som</span>
        <select value={improviso.sons[inst.chave]} onchange={(e) => definirSomImproviso(inst.chave, e.currentTarget.value)}>
          {#each SONS[inst.chave] as som (som.id)}
            <option value={som.id}>{som.nome}</option>
          {/each}
        </select>
      </label>
      <div class="canal">
          <span class="canal-nome">Volume</span>
          <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.volumes[inst.chave]} style={`--p:${improviso.volumes[inst.chave]}%`} oninput={(e) => definirVolumeImproviso(inst.chave, Number(e.currentTarget.value))} aria-label={`Volume: ${inst.nome}`} />
          <span class="canal-valor">{improviso.volumes[inst.chave]}</span>
        </div>
      {#if inst.chave === "comp"}
        <label class="seletor">
          <span>Pad</span>
          <select value={improviso.pad.som} onchange={(e) => void definirPadImproviso(e.currentTarget.value)}>
            <option value="nenhum">Nenhum</option>
            <option value="pad-worship">Worship (Halo)</option>
            <option value="pad-atmosfera">Atmosfera</option>
          </select>
        </label>
        {#if improviso.pad.som !== "nenhum"}
          <div class="canal">
            <span class="canal-nome">Volume do pad</span>
            <input class="deslizante" type="range" min="0" max="100" step="1" value={improviso.pad.volume} style={`--p:${improviso.pad.volume}%`} oninput={(e) => definirVolumePadImproviso(Number(e.currentTarget.value))} aria-label="Volume do pad" />
            <span class="canal-valor">{improviso.pad.volume}</span>
          </div>
        {/if}
      {/if}
      {#if inst.chave !== "bateria"}
        {@const ic = inst.chave}
        {@const gm = improviso.midi[ic]}
        {#if !gm}
          <button class="link editar-bateria" onclick={() => { converterMidiImproviso(ic); editandoMidi[ic] = true; }}>Editar em MIDI</button>
        {:else}
          <button class="link editar-bateria" aria-expanded={editandoMidi[ic]} onclick={() => (editandoMidi[ic] = !editandoMidi[ic])}>{editandoMidi[ic] ? "Fechar edição" : "Editar grade MIDI"}</button>
          {#if editandoMidi[ic]}
            {@const aba = improviso.abaBateria}
            {@const pad = gm[improviso.metrica][aba]}
            <div class="abas">
              {#each NOMES_ABAS as nomeAba, a (a)}
                <button class="aba" class:ativa={aba === a} class:tocando={(improviso.bateriaAuto || improviso.compassos.some((x) => x.variacao !== undefined)) && improviso.tocando && improviso.variacaoTocando === a} onclick={() => definirAbaBateriaImproviso(a)}>{nomeAba}</button>
              {/each}
            </div>
            <div class="grade" style={`--cols:${colunas}`}>
              {#each pad as celula, i (i)}
                <button
                  class="celula celula-midi"
                  class:tempo={i % passosPorTempo === 0}
                  class:cheia={celula !== null}
                  class:forte={celula !== null && celula.vel >= 0.85}
                  class:fraca={celula !== null && celula.vel < 0.5}
                  class:atual={improviso.tocando && improviso.passoAtual === i && improviso.variacaoTocando === aba}
                  aria-label={`${inst.nome}, passo ${i + 1}`}
                  onpointerdown={(e) => iniciarToqueMidi(e, ic, aba, i)}
                  onpointerup={cancelarToqueMidi}
                  onpointerleave={cancelarToqueMidi}
                  onpointercancel={cancelarToqueMidi}
                  oncontextmenu={(e) => {
                    e.preventDefault();
                    abrirMenuMidi(ic, aba, i);
                  }}
                  onclick={() => aoClicarCelulaMidi(ic, aba, i, celula)}>{celula ? rotuloMidi(ic, celula) : ""}{#if celula && celula.dur > 0}<i class="dur-midi">{nomeDuracao(celula.dur, improviso.metrica)}</i>{/if}</button
                >
              {/each}
            </div>
            <div class="limpezas">
              {#if aba > 0}
                <button class="link" onclick={() => copiarMidiParaVariacao(ic, aba)}>Copiar a variação 1 para esta</button>
              {/if}
              <button class="link perigo" onclick={() => limparVariacaoMidi(ic, aba)}>Limpar {nomeLongoAba(aba)}</button>
              <button
                class="link perigo"
                onclick={() => {
                  if (confirmaAuto === ic) {
                    voltarAutomaticoMidiImproviso(ic);
                    confirmaAuto = null;
                    editandoMidi[ic] = false;
                  } else {
                    confirmaAuto = ic;
                    setTimeout(() => (confirmaAuto = null), 4000);
                  }
                }}>{confirmaAuto === ic ? "Descartar a grade?" : "Voltar ao automático"}</button
              >
            </div>
          {/if}
        {/if}
      {/if}
      {#if inst.chave === "bateria"}
        <button class="link editar-bateria" aria-expanded={editandoBateria} onclick={() => (editandoBateria = !editandoBateria)}>{editandoBateria ? "Fechar edição" : "Editar bateria"}</button>
        {#if editandoBateria}
        <div class="abas-linha">
          <div class="abas">
            {#each NOMES_ABAS as nomeAba, a (a)}
              <button class="aba" class:ativa={improviso.abaBateria === a} class:tocando={(improviso.bateriaAuto || improviso.compassos.some((x) => x.variacao !== undefined)) && improviso.tocando && improviso.variacaoTocando === a} onclick={() => definirAbaBateriaImproviso(a)}>{nomeAba}</button>
            {/each}
          </div>
          <button
            class="auto-icone"
            class:ativo={improviso.bateriaAuto}
            aria-pressed={improviso.bateriaAuto}
            aria-label={improviso.bateriaAuto ? "Alternar variações sozinho: ligado" : "Alternar variações sozinho: desligado"}
            title="Alternar variações sozinho"
            onclick={alternarBateriaAutoImproviso}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" />
            </svg>
          </button>
        </div>
        {#each PECAS as peca (peca.id)}
          {@const gp = improviso.grades[improviso.metrica][peca.id]}
          {@const aba = improviso.abaBateria}
          {@const pad = aba === 0 ? gp.base : gp.variacoes[aba - 1]}
          <div class="peca">
            <div class="peca-topo">
              <span class="peca-nome">{peca.nome}</span>
            </div>
            <div class="grade" style={`--cols:${colunas}`}>
              {#each pad as celula, i (i)}
                <button
                  class="celula"
                  class:tempo={i % passosPorTempo === 0}
                  class:cheia={celula !== null}
                  class:tom={celula !== null && celula.som.startsWith("tom")}
                  class:forte={celula !== null && celula.vel >= 0.8}
                  class:fraca={celula !== null && celula.vel < 0.3}
                  class:atual={improviso.tocando && improviso.passoAtual === i && improviso.variacaoTocando === aba}
                  aria-label={`${peca.nome}, passo ${i + 1}`}
                  onpointerdown={(e) => iniciarToque(e, peca.id, aba, i)}
                  onpointerup={cancelarToque}
                  onpointerleave={cancelarToque}
                  onpointercancel={cancelarToque}
                  oncontextmenu={(e) => {
                    e.preventDefault();
                    abrirMenu(peca.id, aba, i);
                  }}
                  onclick={() => aoClicarCelula(peca.id, aba, i, celula)}>{simbolo(celula)}</button
                >
              {/each}
            </div>
            <div class="pinceis" aria-label={`Legenda: ${peca.nome}`}>
              {#each PINCEIS[peca.id] as pc, k (k)}
                <span class="pincel"><b>{pc.simbolo}</b> {pc.nome}</span>
              {/each}
            </div>
            <div class="knobs">
              <Knob travado={!knobsLiberados.bateria} rotulo="Volume" valor={improviso.pecasMix[peca.id].nivel} min={0} max={100} padrao={100} aoMudar={(v) => definirPecaMixImproviso(peca.id, "nivel", v)} />
              <Knob travado={!knobsLiberados.bateria} rotulo="Afinação" valor={improviso.pecasMix[peca.id].afinacao / 10} min={-70} max={70} padrao={0} formato={(v: number) => (v > 0 ? "+" : "") + (v / 10).toFixed(1).replace(".", ",")} aoMudar={(v) => definirPecaMixImproviso(peca.id, "afinacao", v * 10)} />
              <Knob travado={!knobsLiberados.bateria} rotulo="Reverb" valor={improviso.pecasMix[peca.id].reverb} aoMudar={(v) => definirPecaMixImproviso(peca.id, "reverb", v)} />
              <Knob travado={!knobsLiberados.bateria} rotulo="Agudo" valor={improviso.pecasMix[peca.id].agudos} min={-12} max={12} padrao={0} formato={(v: number) => (v > 0 ? "+" : "") + v} aoMudar={(v) => definirPecaMixImproviso(peca.id, "agudos", v)} />
              <Knob travado={!knobsLiberados.bateria} rotulo="Grave" valor={improviso.pecasMix[peca.id].graves} min={-12} max={12} padrao={0} formato={(v: number) => (v > 0 ? "+" : "") + v} aoMudar={(v) => definirPecaMixImproviso(peca.id, "graves", v)} />
            </div>
          </div>
        {/each}
        {#if improviso.abaBateria > 0}
          <button class="link" onclick={() => copiarPadraoParaVariacao(improviso.abaBateria)}>Copiar a variação 1 para esta</button>
        {/if}
        <div class="limpezas">
          <button class="link perigo" onclick={() => limparVariacaoGrade(improviso.abaBateria)}>Limpar {nomeLongoAba(improviso.abaBateria)}</button>
          <button
            class="link perigo"
            onclick={() => {
              if (confirmaTudo) {
                limparTudoGrade();
                confirmaTudo = false;
              } else {
                confirmaTudo = true;
                setTimeout(() => (confirmaTudo = false), 4000);
              }
            }}>{confirmaTudo ? "Limpar tudo mesmo?" : "Limpar tudo"}</button
          >
        </div>
        {/if}
      {/if}
      <div class="knobs">
        <Knob travado={!knobsLiberados[inst.chave]} rotulo="Sustain" valor={improviso.mix[inst.chave].sustain} aoMudar={(v) => definirMixImproviso(inst.chave, "sustain", v)} />
        <Knob travado={!knobsLiberados[inst.chave]} rotulo="Reverb" valor={improviso.mix[inst.chave].reverb} aoMudar={(v) => definirMixImproviso(inst.chave, "reverb", v)} />
        <Knob travado={!knobsLiberados[inst.chave]} rotulo="Comp" valor={improviso.mix[inst.chave].compressor} padrao={50} aoMudar={(v) => definirMixImproviso(inst.chave, "compressor", v)} />
        <Knob travado={!knobsLiberados[inst.chave]} rotulo="Agudo" valor={improviso.mix[inst.chave].agudos} min={-12} max={12} padrao={0} formato={(v: number) => (v > 0 ? "+" : "") + v} aoMudar={(v) => definirMixImproviso(inst.chave, "agudos", v)} />
        <Knob travado={!knobsLiberados[inst.chave]} rotulo="Médio" valor={improviso.mix[inst.chave].medios} min={-12} max={12} padrao={0} formato={(v: number) => (v > 0 ? "+" : "") + v} aoMudar={(v) => definirMixImproviso(inst.chave, "medios", v)} />
        <Knob travado={!knobsLiberados[inst.chave]} rotulo="Grave" valor={improviso.mix[inst.chave].graves} min={-12} max={12} padrao={0} formato={(v: number) => (v > 0 ? "+" : "") + v} aoMudar={(v) => definirMixImproviso(inst.chave, "graves", v)} />
      </div>
    </div>
  {/each}

  <div class="painel">
    <div class="tom-linha">
      <div class="passos-grupo">
        <button class="passo grau" onclick={() => ajustarTomImproviso(-5)} aria-label="Ir para o quinto grau da progressão (descer uma quarta)">V</button>
        <button class="passo" onclick={() => ajustarTomImproviso(-1)} aria-label="Descer um semitom">−</button>
      </div>
      <div class="tom-valor">
        <span class="rotulo">Tom</span>
        <span class="tom">{nomeGrau(improviso.tom)}</span>
      </div>
      <div class="passos-grupo">
        <button class="passo" onclick={() => ajustarTomImproviso(1)} aria-label="Subir um semitom">+</button>
        <button class="passo grau" onclick={() => ajustarTomImproviso(5)} aria-label="Ir para o quarto grau da progressão (subir uma quarta)">IV</button>
      </div>
    </div>
    <div class="grade-tons">
      {#each NOMES_TOM as _, t (t)}
        <button class="chip" class:ativo={improviso.tom === t} onclick={() => definirTomImproviso(t)}>{nomeGrau(t)}</button>
      {/each}
    </div>
  </div>

  {#snippet editorBase()}
    {#each improviso.compassos as c, i (i)}
      <div class="compasso" class:soando={improviso.tocando && improviso.compassoAtual === i}>
        <div class="topo-compasso">
          <span class="num">Compasso {i + 1}</span>
          <span class="acoes-compasso">
            <select class="variacao-compasso" class:presa={c.variacao !== undefined} value={c.variacao === undefined ? "g" : String(c.variacao)} onchange={(e) => { const x = e.currentTarget.value; definirVariacaoCompassoImproviso(i, x === "g" ? null : x === "a" ? "a" : Number(x)); }} aria-label={`Variação da bateria no compasso ${i + 1}`}>
            <option value="g">Geral</option>
            {#each NOMES_ABAS as nomeAba, a (a)}
              <option value={String(a)}>{a === NOMES_ABAS.length - 1 ? "Final" : "Var " + nomeAba}</option>
            {/each}
            <option value="a">Aleat.</option>
          </select>
          <button class="icone-compasso" class:ligado={c.repetir} aria-pressed={!!c.repetir} onclick={() => alternarRepetirCompassoImproviso(i)} aria-label={c.repetir ? `Tirar o compasso ${i + 1} da repetição` : `Repetir o compasso ${i + 1}`} title="Repetir só os compassos marcados">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></svg>
          </button>
          <button class="icone-compasso" onclick={() => duplicarCompassoImproviso(i)} aria-label={`Duplicar o compasso ${i + 1}`}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
          </button>
            <button class="icone-compasso perigo" disabled={improviso.compassos.length <= 1} onclick={() => aoRemoverCompasso(i)} aria-label={`Remover o compasso ${i + 1}`}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
          </button>
          </span>
        </div>
        <div class="caixas">
          {#each c.acordes as a, j (j)}
            <div class="caixa">
              <input
                class="campo"
                class:invalido={invalido(i, j)}
                class:agora={improviso.tocando && improviso.compassoAtual === i && improviso.acordeAtual === j}
                type="text"
                autocapitalize="off"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
                enterkeyhint="done"
                placeholder={String(j + 1)}
                aria-label={`Acorde do tempo ${j + 1}, compasso ${i + 1}`}
                value={texto(i, j)}
                oninput={(e) => (rascunhos[`${i}-${j}`] = e.currentTarget.value)}
                onchange={() => confirmar(i, j)}
                onblur={() => confirmar(i, j)}
                onkeydown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              />
              <button
                class="ant"
                class:ligado={a?.ant}
                disabled={!a}
                aria-label={a?.ant === "s" ? "Acorde uma semicolcheia antes do tempo" : a?.ant ? "Acorde uma colcheia antes do tempo" : "Acorde no tempo"}
                aria-pressed={!!a?.ant}
                onclick={() => alternarAnteciparImproviso(i, j)}>{a?.ant === "s" ? "♬" : "♪"}</button
              >
            </div>
          {/each}
        </div>
      </div>
    {/each}
    <button class="novo" onclick={adicionarCompassoImproviso}>+ Compasso</button>
    {#if projetoAtivo}
      <div class="ideias">
        <p class="ideias-titulo">Gravações</p>
        <button class="gravar-ideia" class:gravando={ideias.gravando} onclick={() => (ideias.gravando ? pararIdeia() : void iniciarIdeia())}>
          <span class="ponto-grav"></span>
          {ideias.gravando ? "Parar gravação · " + mmss(ideias.tempoS) : "Gravar uma ideia"}
        </button>
        {#if ideias.erro}<p class="erro">{ideias.erro}</p>{/if}
        {#each ideias.lista as g (g.id)}
          <div class="ideia">
            <button class="ideia-tocar" class:ativo={ideias.tocandoId === g.id} aria-label={ideias.tocandoId === g.id ? "Parar" : "Tocar"} onclick={() => (ideias.tocandoId === g.id ? pararReproducaoIdeia() : void tocarIdeia(g.id))}>{ideias.tocandoId === g.id ? "■" : "▶"}</button>
            <div class="ideia-info">
              <input class="ideia-nome" type="text" maxlength="40" value={g.nome} onchange={(e) => void renomearIdeia(g.id, e.currentTarget.value)} aria-label="Nome da gravação" />
              <span class="ideia-meta">{mmss(g.duracaoS)} · {g.bpm} BPM</span>
            </div>
            <button
              class="ideia-excluir"
              class:ativo={excluindoIdeia === g.id}
              onclick={() => {
                if (excluindoIdeia === g.id) {
                  excluindoIdeia = null;
                  void excluirIdeia(g.id);
                } else {
                  excluindoIdeia = g.id;
                  setTimeout(() => (excluindoIdeia = null), 4000);
                }
              }}>{excluindoIdeia === g.id ? "Excluir?" : "Excluir"}</button
            >
          </div>
        {/each}
      </div>
    {/if}
  {/snippet}

  {#snippet cartao(b: MusicaBaseImproviso | null)}
    {@const ativo = b ? projetoAtivo === b.id : !projetoAtivo}
    {@const aberto = ativo && baseEditavel}
    {@const n = ativo ? improviso.compassos.length : compassosDe(b)}
    {@const tocandoEste = ativo && improviso.tocando}
    <div class="projeto-bloco" class:ativo={tocandoEste && !!b}>
      <div class="projeto-card">
      <button class="cabeca-base" aria-expanded={aberto} onclick={() => (b && !ativo ? void abrirProjeto(b) : (baseEditavel = !baseEditavel))}>
        <h2>{b ? b.nome : "Base"} <span class="muted">({n} {n === 1 ? "compasso" : "compassos"})</span></h2>
        <span class="seta" class:aberta={aberto} aria-hidden="true">›</span>
      </button>
      <div class="marcador-base">
        <button class="tocar-base" class:tocando={tocandoEste} disabled={improviso.carregando} onclick={() => (b ? void tocarProjeto(b) : alternarImproviso())} aria-label={tocandoEste ? "Parar a base" : "Tocar a base"}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
            {#if tocandoEste}<rect x="6" y="6" width="12" height="12" rx="2" />{:else}<path d="M8 5.5v13l11-6.5z" />{/if}
          </svg>
        </button>
        {#if ativo}
          <div class="pontos">
            {#each improviso.compassos as _, i (i)}
              <span class="ponto" class:soando={improviso.tocando && improviso.compassoAtual === i}></span>
            {/each}
          </div>
          <span class="marcador-texto">{marcadorBase}</span>
        {:else if b}
          <span class="marcador-resumo">{resumoBase(b.dados)}</span>
        {/if}
        {#if b}
          <button class="excluir-projeto" class:ativo={pendente === "excluir:" + b.id} onclick={() => confirmarAcao("excluir:" + b.id, () => excluirProjeto(b))} aria-label={"Excluir " + b.nome}>
            {#if pendente === "excluir:" + b.id}Excluir?{:else}
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            {/if}
          </button>
        {/if}
      </div>
      </div>
      {#if ativo && improviso.erro}<p class="erro">{improviso.erro}</p>{/if}
      {#if aberto}{@render editorBase()}{/if}
    </div>
  {/snippet}

  <div class="projetos">
    {#if basesCarregadas && !projetoAtivo && !bases.length}{@render cartao(null)}{/if}
    {#each bases as b (b.id)}
      {@render cartao(b)}
    {/each}
    <div class="nova-base">
      <input type="text" placeholder="Nome do projeto" maxlength="60" bind:value={nomeBase} onkeydown={(e) => e.key === "Enter" && criarProjeto()} aria-label="Nome do projeto" />
      <button class="chip" disabled={!nomeBase.trim()} onclick={criarProjeto}>{pendente === "novo" ? "Descartar a base atual?" : "Adicionar"}</button>
    </div>
    {#if avisoBases}<p class="dica">{avisoBases}</p>{/if}
  </div>
</div>

<style>
  .container {
    max-width: 480px;
    margin: 0 auto;
    padding: calc(var(--space-6) + env(safe-area-inset-top, 0px)) var(--space-4) calc(var(--bottom-nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-5));
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    margin-bottom: var(--space-4);
  }
  .titulo-linha {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  h1 {
    font-size: var(--font-size-lg);
    margin: 0;
  }
  h2 {
    font-size: var(--font-size-base);
    margin: var(--space-5) 0 var(--space-3);
  }
  .voltar {
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 50%;
    background: var(--surface-card);
    color: var(--surface-fg);
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }
  .painel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .rotulo {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .muted {
    color: var(--surface-muted);
    font-weight: 400;
  }
  .tom-linha {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .tom-valor {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .tom {
    font-size: 40px;
    font-weight: 800;
    line-height: 1.1;
  }
  .passo {
    width: 56px;
    height: 56px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: 26px;
    cursor: pointer;
  }
  .passos-grupo {
    display: flex;
    gap: var(--space-2);
  }
  .passo.grau {
    width: 48px;
    font-size: var(--font-size-sm);
    font-weight: 800;
  }
  .grade-tons {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: var(--space-2);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .chip {
    min-width: 0;
    height: 40px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .grade-tons .chip {
    padding: 0;
  }
  .chip.ativo {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .bloco {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .bpm-bloco {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 112px;
  }
  .bpm-valor {
    width: 100%;
    border: none;
    background: none;
    color: var(--surface-fg);
    font-family: inherit;
    font-size: 72px;
    font-weight: 800;
    line-height: 1.1;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .bpm-valor::-webkit-outer-spin-button,
  .bpm-valor::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  .bpm-valor:focus {
    outline: none;
  }
  .bpm-rotulo {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
    letter-spacing: 0.12em;
  }
  .deslizante.bpm-deslizante {
    margin-bottom: var(--space-3);
  }
  .ajustes-bpm {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .ajustes-bpm button {
    height: 44px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    cursor: pointer;
  }
  .instrumento {
    gap: var(--space-3);
  }
  .knobs {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-2);
    padding-top: var(--space-1);
  }
  .canal {
    display: grid;
    grid-template-columns: 84px 1fr 34px;
    align-items: center;
    gap: var(--space-3);
  }
  .canal-nome {
    font-size: var(--font-size-sm);
    font-weight: 700;
  }
  .canal-valor {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
    text-align: right;
  }
  /* Mesmo deslizante do metrônomo: trilha cinza sem contorno, parte percorrida na cor do app. */
  /* Deslizantes: linha fina e cinza, bolinha pequena, para não chamar atenção. */
  .deslizante {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 20px;
    margin: 0;
    background: transparent;
    touch-action: pan-y;
  }
  .deslizante:focus {
    outline: none;
  }
  .deslizante::-webkit-slider-runnable-track {
    height: 3px;
    border: none;
    border-radius: 2px;
    background: linear-gradient(to right, var(--surface-muted) var(--p), var(--surface-border) var(--p));
  }
  .deslizante::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 12px;
    height: 12px;
    margin-top: -4.5px;
    border: none;
    border-radius: 50%;
    background: var(--surface-muted);
  }
  .deslizante::-moz-range-track {
    height: 3px;
    border: none;
    border-radius: 2px;
    background: var(--surface-border);
  }
  .deslizante::-moz-range-progress {
    height: 3px;
    border-radius: 2px;
    background: var(--surface-muted);
  }
  .deslizante::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border: none;
    border-radius: 50%;
    background: var(--surface-muted);
  }
  .linha-compasso {
    flex-wrap: wrap;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-4);
  }
  .nova-base {
    display: flex;
    gap: var(--space-3);
  }
  .nova-base input {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
  }
  .seta {
    font-size: 1.4rem;
    line-height: 1;
    color: var(--surface-muted);
    transition: transform 0.15s;
  }
  .seta.aberta {
    transform: rotate(90deg);
  }
  .projetos {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .projeto-bloco {
    margin-bottom: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-card);
  }
  .projeto-bloco.ativo {
    border-color: var(--color-primary);
  }
  .projeto-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  /* Respiro entre o marcador do projeto e o primeiro compasso. */
  .projeto-card + .compasso,
  .erro + .compasso {
    margin-top: var(--space-5);
  }
  .projeto-card h2 {
    margin: 0;
  }
  .marcador-resumo {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .excluir-projeto {
    flex: none;
    display: grid;
    place-items: center;
    min-width: 44px;
    height: 44px;
    padding: 0 var(--space-2);
    border: 1px solid var(--surface-border);
    border-radius: 22px;
    background: transparent;
    color: var(--color-danger);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .excluir-projeto.ativo {
    background: var(--color-negative-bg);
    border-color: var(--color-danger);
  }
  .tocar-base {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--color-primary);
    color: var(--color-primary-fg);
    cursor: pointer;
  }
  .tocar-base.tocando {
    background: var(--color-negative-bg);
    color: var(--color-danger);
  }
  .tocar-base:disabled {
    opacity: 0.5;
  }
  .cabeca-base {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .marcador-base {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 44px;
  }
  .pontos {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .ponto {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: var(--surface-border);
  }
  .ponto.soando {
    background: var(--color-primary);
  }
  .marcador-texto {
    flex: none;
    font-weight: 700;
    font-size: var(--font-size-sm);
    white-space: nowrap;
  }
  .bloco-direita {
    align-items: flex-end;
  }
  .bloco-direita .rotulo {
    text-align: right;
  }
  .topo-geral {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .instr-nome {
    font-weight: 800;
  }
  .mudo {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 1px solid var(--surface-border, rgba(255, 255, 255, 0.15));
    background: transparent;
    display: grid;
    place-items: center;
    padding: 0;
    color: inherit;
    cursor: pointer;
  }
  .acoes-topo {
    display: flex;
    gap: var(--space-2);
  }
  .mudo.cadeado.ativo {
    background: color-mix(in srgb, var(--color-primary) 22%, transparent);
    border-color: var(--color-primary);
    color: var(--color-primary);
  }
  .mudo.ativo {
    background: rgba(255, 80, 80, 0.2);
    border-color: rgba(255, 80, 80, 0.6);
    color: #ff6b6b;
  }
  .seletor {
    display: grid;
    grid-template-columns: 64px 1fr;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .seletor-levada {
    width: 100%;
    min-width: 0;
    height: 44px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
  }
  .seletor select {
    min-width: 0;
    height: 44px;
    padding: 0 var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
  }
  .peca {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .peca-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .peca-nome {
    font-weight: 700;
    font-size: var(--font-size-sm);
  }
  .abas {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .abas-linha {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }
  .auto-icone {
    flex: none;
    width: 36px;
    height: 32px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    cursor: pointer;
    touch-action: manipulation;
  }
  .auto-icone.ativo {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: #0b1c18;
  }
  .aba {
    height: 32px;
    padding: 0 var(--space-2);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .aba.ativa {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: #0b1c18;
    font-weight: 800;
  }
  .grade {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: 4px;
  }
  .celula {
    height: 38px;
    padding: 0;
    border: 1px solid var(--surface-border);
    border-radius: 8px;
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  }
  .pinceis {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--space-3);
  }
  .pincel {
    color: var(--surface-muted);
    font-size: 0.78rem;
  }
  .pincel b {
    color: var(--surface-muted);
  }
  .celula.cheia.tom {
    background: color-mix(in srgb, #f5a524 45%, transparent);
    border-color: #f5a524;
  }
  .celula.cheia.tom.forte {
    background: #f5a524;
    color: #1d1300;
  }
  .celula.atual {
    outline: 2px solid #fff;
    outline-offset: -2px;
    background: color-mix(in srgb, #fff 28%, var(--surface-bg));
  }
  .celula.atual.cheia {
    background: #fff;
    color: #0b1c18;
  }
  .aba.tocando {
    box-shadow: inset 0 -3px 0 #fff;
  }
  .celula.tempo {
    border-left: 3px solid var(--surface-muted);
  }
  .celula.cheia {
    background: color-mix(in srgb, var(--color-primary) 45%, transparent);
    border-color: var(--color-primary);
  }
  .celula.cheia.forte {
    background: var(--color-primary);
    color: #0b1c18;
  }
  .celula.cheia.fraca {
    background: color-mix(in srgb, var(--color-primary) 18%, transparent);
  }
  .dica {
    margin: 0 0 var(--space-3);
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
  }
  .variacao-compasso {
    width: 72px;
    height: 34px;
    padding: 0 var(--space-2);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-muted);
    font-family: inherit;
    font-size: var(--font-size-sm);
  }
  .variacao-compasso.presa {
    border-color: var(--color-primary);
    color: var(--color-primary);
  }
  .compasso {
    margin-bottom: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
  }
  .compasso.soando {
    background: var(--color-success-bg);
  }
  .topo-compasso {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-2);
  }
  .num {
    font-size: var(--font-size-sm);
    color: var(--surface-muted);
    white-space: nowrap;
  }
  .icone-compasso {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--surface-border);
    border-radius: 50%;
    background: transparent;
    color: var(--color-primary);
    cursor: pointer;
  }
  .icone-compasso.ligado {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .icone-compasso.perigo {
    color: var(--color-danger);
  }
  .icone-compasso:disabled {
    opacity: 0.35;
  }
  .acoes-compasso {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .fundo-menu {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    z-index: 200;
  }
  .menu-grade {
    position: fixed;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(92vw, 360px);
    background: var(--color-surface, #1c1c22);
    border-radius: 14px;
    padding: 14px;
    z-index: 201;
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: stretch;
  }
  .menu-titulo {
    font-size: var(--font-size-sm);
    font-weight: 700;
    text-align: center;
  }
  .menu-opcoes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .menu-opcao {
    border: 1px solid var(--color-border, #333);
    background: none;
    color: inherit;
    font-family: inherit;
    font-size: var(--font-size-sm);
    padding: 10px 6px;
    border-radius: 8px;
    cursor: pointer;
    text-align: left;
    touch-action: manipulation;
  }
  .ideias {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-top: var(--space-4);
    padding-top: var(--space-3);
    border-top: 1px solid var(--surface-border);
  }
  .ideias-titulo {
    margin: 0;
    font-weight: 800;
    font-size: var(--font-size-sm);
  }
  .gravar-ideia {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    height: 44px;
    border: 1px solid var(--surface-border);
    border-radius: 10px;
    background: var(--surface-card);
    color: var(--surface-fg);
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .gravar-ideia.gravando {
    border-color: var(--color-danger);
    color: var(--color-danger);
  }
  .ponto-grav {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--color-danger);
  }
  .ideia {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--surface-border);
  }
  .ideia-tocar {
    flex: none;
    width: 40px;
    height: 40px;
    border: 1px solid var(--surface-border);
    border-radius: 50%;
    background: var(--surface-card);
    color: var(--surface-fg);
    cursor: pointer;
  }
  .ideia-tocar.ativo {
    background: var(--color-primary);
    border-color: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .ideia-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .ideia-nome {
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--surface-fg);
    font-family: inherit;
    font-weight: 700;
  }
  .ideia-meta {
    color: var(--surface-muted);
    font-size: var(--font-size-sm);
  }
  .ideia-excluir {
    flex: none;
    height: 36px;
    padding: 0 var(--space-2);
    border: none;
    background: transparent;
    color: var(--color-danger);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .ideia-excluir.ativo {
    text-decoration: underline;
  }
  .menu-midi {
    max-height: 90vh;
    overflow-y: auto;
  }
  .menu-opcoes.tres {
    grid-template-columns: repeat(3, 1fr);
  }
  .menu-opcoes.quatro {
    grid-template-columns: repeat(4, 1fr);
  }
  .menu-opcao.marcada {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 22%, transparent);
    font-weight: 800;
  }
  .rotulo-menu {
    font-size: var(--font-size-xs, 12px);
    opacity: 0.7;
  }
  .celula-midi {
    position: relative;
  }
  .dur-midi {
    position: absolute;
    right: 3px;
    bottom: 1px;
    font-size: 9px;
    font-style: normal;
    opacity: 0.85;
  }
  .menu-opcao.tom {
    border-color: #d9a441;
  }
  .limpezas {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 6px;
  }
  .menu-grade .limpezas {
    margin-top: 0;
  }
  .link {
    border: none;
    background: none;
    color: var(--color-primary);
    font-family: inherit;
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .link.perigo {
    color: var(--color-negative);
  }
  .link:disabled {
    opacity: 0.4;
  }
  .caixas {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
  }
  .caixa {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .campo {
    width: 100%;
    min-width: 0;
    height: 48px;
    padding: 0 4px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: var(--surface-bg);
    color: var(--surface-fg);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 700;
    text-align: center;
  }
  .campo::placeholder {
    color: var(--surface-muted);
    font-weight: 400;
  }
  .campo:focus {
    outline: none;
    border-color: var(--color-primary);
  }
  .campo.invalido,
  .campo.invalido:focus {
    border-color: var(--color-negative);
  }
  .campo.agora {
    border-color: var(--color-success);
    color: var(--color-success);
  }
  .ant {
    height: 26px;
    border: 1px solid var(--surface-border);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--surface-muted);
    font-size: 14px;
    cursor: pointer;
  }
  .ant.ligado {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: var(--color-primary-fg);
  }
  .ant:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .novo {
    width: 100%;
    height: 48px;
    margin-top: var(--space-2);
    border: 1px dashed var(--surface-border);
    border-radius: var(--radius-lg);
    background: none;
    color: var(--color-primary);
    font-family: inherit;
    font-size: var(--font-size-base);
    font-weight: 800;
    cursor: pointer;
  }
  .erro {
    margin: 0 0 var(--space-3);
    text-align: center;
    color: var(--color-negative, #e5484d);
    font-size: var(--font-size-sm);
  }
</style>
