'use client';
// Vigia ÚNICO de "algo mudou?" para a página inteira (mapa, avisos, abrigos usam o mesmo).
// Pergunta /api/publico/versao a cada 4 s (~100 bytes) e avisa quem estiver ouvindo
// só a parte que mudou. Pausa com a aba escondida; ao voltar, pergunta na hora.

export type Versoes = { mapa: string; noticias: string; camadas: string };
/** `mudou` vazio = conferiu e está tudo igual. */
type Ouvinte = (v: Versoes, mudou: Set<keyof Versoes>) => void;

const INTERVALO_MS = 4000;
const ouvintes = new Set<Ouvinte>();
let atual: Versoes | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let buscando = false;
let respostaEm = 0;

/** Quando a vigia respondeu pela última vez (0 = nunca). Se parar, as telas buscam direto. */
export const ultimaRespostaEm = () => respostaEm;

async function perguntar() {
  if (buscando) return;
  buscando = true;
  try {
    if (document.hidden) return;
    const r = await fetch('/api/publico/versao', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return;
    const v = (await r.json()) as Versoes;
    const mudou = new Set<keyof Versoes>();
    for (const k of ['mapa', 'noticias', 'camadas'] as const) if (!atual || atual[k] !== v[k]) mudou.add(k);
    atual = v;
    respostaEm = Date.now();
    // Chama SEMPRE (mesmo sem mudança): quem ouve usa isso para mostrar "atualizado agora".
    ouvintes.forEach((f) => f(v, mudou));
  } catch {
    // sem internet: quem ouve continua com o que tem; tenta de novo no próximo ciclo
  } finally {
    buscando = false;
    if (ouvintes.size) agendar();
  }
}

function agendar() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(perguntar, INTERVALO_MS);
}

const aoVoltar = () => {
  if (!document.hidden) perguntar();
};

/** Recebe a versão atual na hora (se já houver) e a cada mudança. Devolve a função para parar. */
export function ouvirVersoes(f: Ouvinte): () => void {
  ouvintes.add(f);
  // Quem chega agora (ex.: trocou de tela) ainda não tem dado nenhum: recebe tudo como "mudou".
  if (atual) f(atual, new Set(['mapa', 'noticias', 'camadas']));
  if (ouvintes.size === 1) {
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('online', aoVoltar);
    perguntar();
  }
  return () => {
    ouvintes.delete(f);
    if (!ouvintes.size) {
      if (timer) clearTimeout(timer);
      timer = null;
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('online', aoVoltar);
    }
  };
}

/** Pede uma checagem imediata (ex.: logo depois de enviar um pedido ou publicar um aviso). */
export function conferirAgora() {
  perguntar();
}
