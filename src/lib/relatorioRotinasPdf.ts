import type { jsPDF } from "jspdf";

/** PDF para compartilhar o plano de treino (A4 retrato): as rotinas com a lista de exercícios e séries e,
 * embaixo, a distribuição semanal (séries ponderadas por músculo). jsPDF entra por import dinâmico. */

export interface ModeloRotinasPdf {
  geradoEm: string;
  rotinas: { nome: string; dia: string | null; exercicios: { nome: string; series: number }[] }[];
  musculos: { nome: string; series: number }[];
}

const COR = {
  texto: [30, 34, 42] as [number, number, number],
  suave: [110, 117, 128] as [number, number, number],
  linha: [226, 229, 234] as [number, number, number],
  cabecalho: [31, 41, 55] as [number, number, number],
  zebra: [247, 248, 250] as [number, number, number],
};

const M = 14;

function fmtData(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function fmtSeries(v: number): string {
  return (Math.round(v * 10) / 10).toString().replace(".", ",");
}

type DocComTabela = jsPDF & { lastAutoTable?: { finalY: number } };

export async function gerarRotinasPdf(modelo: ModeloRotinasPdf): Promise<Blob> {
  const [{ jsPDF: JsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new JsPDF({ unit: "mm", format: "a4", orientation: "portrait" }) as DocComTabela;
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  const util = largura - 2 * M;
  let y = M;

  const garantir = (preciso: number) => {
    if (y + preciso > altura - M) {
      doc.addPage();
      y = M;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...COR.texto);
  doc.text("Plano de treino", M, y + 5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COR.suave);
  doc.text(`Gerado em ${fmtData(modelo.geradoEm)}`, M, y + 11);
  y += 17;

  const tabela = (opts: Parameters<typeof autoTable>[1]) => {
    autoTable(doc, {
      margin: { left: M, right: M },
      tableWidth: util,
      styles: { fontSize: 9, cellPadding: 1.8, textColor: COR.texto, lineColor: COR.linha, lineWidth: 0.1 },
      headStyles: { fillColor: COR.cabecalho, textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: COR.zebra, textColor: COR.texto, fontStyle: "bold" },
      alternateRowStyles: { fillColor: COR.zebra },
      showFoot: "lastPage",
      ...opts,
      startY: y,
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 6;
  };

  for (const r of modelo.rotinas) {
    const total = r.exercicios.reduce((acc, e) => acc + e.series, 0);
    garantir(30);
    tabela({
      head: [[r.dia ? `${r.nome} (${r.dia})` : r.nome, "Séries"]],
      body: r.exercicios.length ? r.exercicios.map((e, i) => [`${i + 1}. ${e.nome}`, String(e.series)]) : [["Sem exercícios", ""]],
      foot: [[`${r.exercicios.length} ${r.exercicios.length === 1 ? "exercício" : "exercícios"}`, { content: String(total), styles: { halign: "right" } }]],
      columnStyles: { 1: { halign: "right", cellWidth: 22 } },
    });
  }

  garantir(30);
  tabela({
    head: [["Distribuição semanal", "Séries ponderadas"]],
    body: modelo.musculos.map((m) => [m.nome, fmtSeries(m.series)]),
    columnStyles: { 1: { halign: "right", cellWidth: 40 } },
  });

  return doc.output("blob");
}
