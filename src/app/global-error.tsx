'use client';

export default function ErroGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: 'system-ui, sans-serif', padding: 16, fontSize: 18 }}>
        <h1>Algo deu errado</h1>
        <p>Emergência: ligue <a href="tel:193">193</a>.</p>
        <button onClick={reset} style={{ fontSize: 18, padding: 14 }}>Tentar de novo</button>
      </body>
    </html>
  );
}
