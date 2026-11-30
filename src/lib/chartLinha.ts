import { Chart, LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler } from "chart.js";

/** Chart.js só com o que o app usa (gráficos de linha, eixos categoria/linear, tooltip e legenda): evita o
 * "chart.js/auto", que registra todos os tipos de gráfico e pesa bem mais no pacote. */
Chart.register(LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

export { Chart };
