'use client';
// Localização com a MELHOR precisão possível. A primeira posição que o celular devolve
// costuma vir da antena/wi-fi (centenas de metros); o GPS de verdade leva alguns segundos.
// Então acompanhamos por um tempo curto e ficamos com a leitura mais precisa.

export type Posicao = { lat: number; lng: number; precisao: number };
export type FalhaLocal = 'bloqueada' | 'indisponivel' | 'sem-suporte' | 'cancelada';
export type ResultadoLocal = { ok: true; posicao: Posicao } | { ok: false; motivo: FalhaLocal };

type Opcoes = {
  /** Para assim que chegar nesta precisão (metros). */
  alvoM?: number;
  /** Quanto tempo melhorar DEPOIS da primeira leitura. */
  melhorarPorMs?: number;
  /** Chamado a cada leitura melhor que a anterior (para já mostrar na tela). */
  aoMelhorar?: (p: Posicao) => void;
  signal?: AbortSignal;
};

const ler = (p: GeolocationPosition): Posicao => ({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) });

export function obterLocalizacao({ alvoM = 15, melhorarPorMs = 12000, aoMelhorar, signal }: Opcoes = {}): Promise<ResultadoLocal> {
  if (!('geolocation' in navigator) || !window.isSecureContext) return Promise.resolve({ ok: false, motivo: 'sem-suporte' });
  const geo = navigator.geolocation;

  return new Promise((resolver) => {
    let melhor: Posicao | null = null;
    let fim: ReturnType<typeof setTimeout> | undefined;
    let vigia: number | undefined;
    let acabou = false;

    const terminar = (r: ResultadoLocal) => {
      if (acabou) return;
      acabou = true;
      clearTimeout(fim);
      if (vigia !== undefined) geo.clearWatch(vigia);
      signal?.removeEventListener('abort', cancelar);
      resolver(r);
    };
    const cancelar = () => terminar({ ok: false, motivo: 'cancelada' });
    if (signal?.aborted) return cancelar();
    signal?.addEventListener('abort', cancelar);

    // O `timeout` do navegador só conta depois que a pessoa permite: a demora em ler o aviso não atrapalha.
    vigia = geo.watchPosition(
      (p) => {
        if (acabou) return;
        const nova = ler(p);
        if (!melhor) fim = setTimeout(() => terminar({ ok: true, posicao: melhor! }), melhorarPorMs);
        if (!melhor || nova.precisao < melhor.precisao) {
          melhor = nova;
          aoMelhorar?.(nova);
        }
        if (melhor.precisao <= alvoM) terminar({ ok: true, posicao: melhor });
      },
      (e) => {
        if (acabou || melhor) return; // já temos uma leitura: segue até o fim do prazo
        if (e.code === e.PERMISSION_DENIED) return terminar({ ok: false, motivo: 'bloqueada' });
        // Sem GPS (computador, dentro de casa): aceita a posição pela rede.
        if (vigia !== undefined) geo.clearWatch(vigia);
        geo.getCurrentPosition(
          (p) => {
            if (acabou) return;
            const pos = ler(p);
            aoMelhorar?.(pos);
            terminar({ ok: true, posicao: pos });
          },
          (e2) => terminar({ ok: false, motivo: e2.code === e2.PERMISSION_DENIED ? 'bloqueada' : 'indisponivel' }),
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

export const textoPrecisao = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);
