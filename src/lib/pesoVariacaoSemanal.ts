import type { Chart } from "chart.js";
import { parseISODate, somarDias } from "./dates";
import type { PesoRegistro } from "./pesoApi";

/** Variação por semana (de 7 em 7 dias) no gráfico de peso. Os blocos de 7 dias partem do último ponto do período
 * pra trás (último bloco = os "últimos 7 dias" da média atual, depois os 7 anteriores, e assim por diante). O valor
 * de cada bloco é a variação % da MÉDIA MÓVEL de 7 dias do último dia dele em relação à média móvel de 7 dias
 * antes (a do bloco anterior), calculada sobre o histórico completo: se o filtro corta o primeiro bloco ao meio,
 * ele ainda usa a semana inteira. */
export interface BlocoVariacaoSemanal {
  /** Primeiro e último ponto (índices em pontosGrafico) que caem no bloco. */
  i0: number;
  i1: number;
  /** % em relação ao bloco anterior; null se faltar peso numa das duas semanas. */
  variacao: number | null;
}

const MS_DIA = 86_400_000;

/** `diasBloco`: 7 (semana) nos filtros até 3 meses; 28 (4 semanas) acima disso, onde as colunas ficam estreitas demais
 * pra uma semana. Em qualquer tamanho, o valor compara a média móvel de 7 dias do fim do bloco com a do bloco anterior. */
export function calcularBlocosVariacaoSemanal(
  pontos: PesoRegistro[],
  historicoCompleto: PesoRegistro[],
  diasBloco = 7,
): BlocoVariacaoSemanal[] {
  if (!pontos.length || !historicoCompleto.length) return [];
  const ancora = pontos[pontos.length - 1].data;
  const tAncora = parseISODate(ancora).getTime();

  const mediaAte = (fim: string): number | null => {
    const ini = somarDias(fim, -6);
    let soma = 0;
    let n = 0;
    for (const p of historicoCompleto) {
      if (p.data >= ini && p.data <= fim) {
        soma += p.peso;
        n++;
      }
    }
    return n ? soma / n : null;
  };

  const porBloco = new Map<number, { i0: number; i1: number }>();
  pontos.forEach((p, i) => {
    const k = Math.floor(Math.round((tAncora - parseISODate(p.data).getTime()) / MS_DIA) / diasBloco);
    const b = porBloco.get(k);
    if (b) b.i1 = i;
    else porBloco.set(k, { i0: i, i1: i });
  });

  return [...porBloco.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([k, { i0, i1 }]) => {
      const fim = somarDias(ancora, -diasBloco * k);
      const atual = mediaAte(fim);
      const anterior = mediaAte(somarDias(fim, -diasBloco));
      const variacao = atual != null && anterior != null && anterior !== 0 ? ((atual - anterior) / anterior) * 100 : null;
      return { i0, i1, variacao };
    });
}

// TESTE VISUAL: negativas em vermelho e positivas em azul; a maior de cada lado ganha fundo cheio com fonte branca.
const COR_NEGATIVA = "#f87171";
const COR_POSITIVA = "#60a5fa";
const FUNDO_NEGATIVA = "#dc2626";
const FUNDO_POSITIVA = "#2563eb";

/** Linhas verticais discretas nos limites de cada semana e, entre elas, no topo, a variação da semana. */
export function desenharVariacaoSemanal(c: Chart, blocos: BlocoVariacaoSemanal[]): void {
  const escalaX = c.scales.x;
  const { chartArea, ctx } = c;
  const total = c.getDatasetMeta(0).data.length;
  if (!escalaX || !blocos.length || !total) return;
  const px = (i: number) => escalaX.getPixelForValue(i);

  const FAMILIA = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Faixa acima do gráfico (a linha e os rótulos de peso ficam abaixo dela): linhas sobem até aqui e o valor fica no meio.
  const topo = chartArea.top - 38;
  const yTexto = chartArea.top - 24;
  // Maior queda (mais negativa) e maior alta entre as semanas visíveis.
  const valores = blocos.map((b) => b.variacao).filter((v): v is number => v != null);
  const maiorQueda = Math.min(0, ...valores);
  const maiorAlta = Math.max(0, ...valores);
  blocos.forEach((b) => {
    const esquerda = b.i0 > 0 ? px(b.i0 - 0.5) : chartArea.left;
    const direita = b.i1 < total - 1 ? px(b.i1 + 0.5) : chartArea.right;
    const largura = direita - esquerda;
    // Blocos muito apertados: sem linhas, só o gráfico.
    if (largura >= 6) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      for (const x of [b.i0 > 0 ? esquerda : null, b.i1 < total - 1 ? direita : null]) {
        if (x == null) continue;
        ctx.beginPath();
        ctx.moveTo(x, topo);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
      }
    }
    if (b.variacao == null) return;
    const numero = `${b.variacao > 0 ? "+" : b.variacao < 0 ? "−" : ""}${Math.abs(b.variacao).toFixed(1).replace(".", ",")}`;
    const destaque = (b.variacao < 0 && b.variacao === maiorQueda) || (b.variacao > 0 && b.variacao === maiorAlta);
    const cor = b.variacao < 0 ? COR_NEGATIVA : b.variacao > 0 ? COR_POSITIVA : "rgba(255, 255, 255, 0.6)";
    const fundo = b.variacao < 0 ? FUNDO_NEGATIVA : FUNDO_POSITIVA;
    const centro = (esquerda + direita) / 2;

    /** Escreve o texto (na horizontal ou girado) com a cor da variação; o destaque ganha um fundo arredondado e fonte branca. */
    const escrever = (texto: string, tamanho: number, girado: boolean) => {
      const w = ctx.measureText(texto).width;
      ctx.save();
      ctx.translate(centro, girado ? yTexto - 1 : yTexto);
      if (girado) ctx.rotate(-Math.PI / 2);
      if (destaque) {
        ctx.fillStyle = fundo;
        ctx.beginPath();
        ctx.roundRect(-w / 2 - 2, -tamanho / 2 - 2, w + 4, tamanho + 4, 3);
        ctx.fill();
      }
      ctx.fillStyle = destaque ? "#ffffff" : cor;
      ctx.fillText(texto, 0, 0);
      ctx.restore();
    };

    // Sempre dá um jeito de caber: fonte menor (9 a 6 px), sem o "%" e, se a coluna for mesmo estreita, o texto
    // gira na vertical (ocupa só a altura da letra) dentro da faixa acima do gráfico.
    for (const tamanho of [9, 8, 7, 6]) {
      ctx.font = `${tamanho}px ${FAMILIA}`;
      for (const texto of [`${numero}%`, numero]) {
        if (largura >= ctx.measureText(texto).width + 3) {
          escrever(texto, tamanho, false);
          return;
        }
      }
    }
    if (largura < 7) return;
    const tamanhoGirado = Math.min(8, largura - 1);
    ctx.font = `${tamanhoGirado}px ${FAMILIA}`;
    escrever(`${numero}%`, tamanhoGirado, true);
  });
  ctx.restore();
}
