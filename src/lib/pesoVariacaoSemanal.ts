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

export function calcularBlocosVariacaoSemanal(pontos: PesoRegistro[], historicoCompleto: PesoRegistro[]): BlocoVariacaoSemanal[] {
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
    const k = Math.floor(Math.round((tAncora - parseISODate(p.data).getTime()) / MS_DIA) / 7);
    const b = porBloco.get(k);
    if (b) b.i1 = i;
    else porBloco.set(k, { i0: i, i1: i });
  });

  return [...porBloco.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([k, { i0, i1 }]) => {
      const fim = somarDias(ancora, -7 * k);
      const atual = mediaAte(fim);
      const anterior = mediaAte(somarDias(fim, -7));
      const variacao = atual != null && anterior != null && anterior !== 0 ? ((atual - anterior) / anterior) * 100 : null;
      return { i0, i1, variacao };
    });
}

/** Linhas verticais discretas nos limites de cada semana e, entre elas, no topo, a variação da semana. */
export function desenharVariacaoSemanal(c: Chart, blocos: BlocoVariacaoSemanal[]): void {
  const escalaX = c.scales.x;
  const { chartArea, ctx } = c;
  const total = c.getDatasetMeta(0).data.length;
  if (!escalaX || !blocos.length || !total) return;
  const px = (i: number) => escalaX.getPixelForValue(i);
  const larguraMedia = total > 1 ? (px(total - 1) - px(0)) / (total - 1) : 0;

  ctx.save();
  ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const topo = chartArea.top - 16;
  blocos.forEach((b) => {
    const esquerda = b.i0 > 0 ? px(b.i0 - 0.5) : chartArea.left;
    const direita = b.i1 < total - 1 ? px(b.i1 + 0.5) : chartArea.right;
    const largura = direita - esquerda;
    // Semanas muito apertadas (períodos longos): sem linhas, só o gráfico.
    if (larguraMedia * 7 >= 10) {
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
    const texto = `${b.variacao > 0 ? "+" : b.variacao < 0 ? "−" : ""}${Math.abs(b.variacao).toFixed(1).replace(".", ",")}%`;
    if (largura < ctx.measureText(texto).width + 4) return;
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fillText(texto, (esquerda + direita) / 2, topo + 7);
  });
  ctx.restore();
}
