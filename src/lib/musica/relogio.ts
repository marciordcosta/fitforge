/**
 * Relógio de agendamento que não depende da tela: roda num Web Worker, cujos temporizadores o navegador não reduz
 * quando o app vai para o segundo plano (o setInterval da página cai para ~1 vez por segundo) e que não esperam a
 * fila do restante do app (outras telas abertas, rolagem, gráficos). Cada pulso só chama `fn`; o trabalho de áudio
 * continua na página. Sem suporte a Worker, volta ao setInterval comum.
 */
export function iniciarRelogio(ms: number, fn: () => void): () => void {
  try {
    const codigo = `let t=null;onmessage=(e)=>{if(t!==null){clearInterval(t);t=null}if(e.data!=="parar")t=setInterval(()=>postMessage(0),e.data)}`;
    const url = URL.createObjectURL(new Blob([codigo], { type: "text/javascript" }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = () => fn();
    w.postMessage(ms);
    return () => {
      w.postMessage("parar");
      w.terminate();
    };
  } catch {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }
}
