import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * Ponte com o app Android (plugin nativo "SegundoPlano"): mantém o som tocando com a tela bloqueada ou com outro app
 * na frente, por meio de um serviço em primeiro plano (notificação "tocando") e de um bloqueio que mantém a CPU
 * acordada. Só existe no APK (depois de gerar uma versão nova); no navegador e no APK antigo não faz nada.
 */
interface SegundoPlanoNativo {
  iniciar(o: { titulo: string; texto: string }): Promise<void>;
  parar(): Promise<void>;
}

const nativo = Capacitor.isNativePlatform() ? registerPlugin<SegundoPlanoNativo>("SegundoPlano") : null;

export function iniciarSegundoPlano(titulo: string, texto: string): void {
  if (!nativo || !Capacitor.isPluginAvailable("SegundoPlano")) return;
  nativo.iniciar({ titulo, texto }).catch(() => {
    /* sem o plugin (APK antigo) ou sem permissão: o som segue só enquanto o app está na frente */
  });
}

export function pararSegundoPlano(): void {
  if (!nativo || !Capacitor.isPluginAvailable("SegundoPlano")) return;
  nativo.parar().catch(() => {});
}
