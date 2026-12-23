'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { chamar, postar } from '@/lib/cliente/api';
import { CIDADES_MS } from '@/lib/shared/config';
import { Icone } from './Icone';

type P = { perfil: { nome: string; cidade: string; papel: string; verificado: boolean }; aal2: boolean; email?: string };

export function Perfil() {
  const router = useRouter();
  const [p, setP] = useState<P | null>(null);
  const [nome, setNome] = useState('');
  const [cidade, setCidade] = useState('');
  const [telefone, setTelefone] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [mfa, setMfa] = useState<{ factorId: string | null; qr?: string; segredo?: string; aal?: string } | null>(null);
  const [codigo, setCodigo] = useState('');

  useEffect(() => {
    chamar<P>('/api/voluntario/sessao').then((r) => {
      if (!r.ok) return router.replace('/entrar');
      setP(r);
      setNome(r.perfil.nome);
      setCidade(r.perfil.cidade);
    });
    postar<{ factorId: string | null; aal: string }>('/api/auth/mfa', { acao: 'estado' }).then((r) => r.ok && setMfa({ factorId: r.factorId, aal: r.aal }));
  }, [router]);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await postar('/api/voluntario/perfil', { nome, cidade, telefone });
    setMsg(r.ok ? 'Salvo. Se você mudou o telefone, aguarde a verificação de um moderador.' : r.erro);
  };

  const iniciarMfa = async () => {
    const r = await postar<{ factorId: string; qr: string; segredo: string }>('/api/auth/mfa', { acao: 'inscrever' });
    if (!r.ok) return setMsg(r.erro);
    setMfa({ factorId: r.factorId, qr: r.qr, segredo: r.segredo });
  };

  const verificarMfa = async () => {
    if (!mfa?.factorId) return;
    const r = await postar('/api/auth/mfa', { acao: 'verificar', factorId: mfa.factorId, codigo });
    setMsg(r.ok ? '2º fator confirmado nesta sessão.' : r.erro);
    if (r.ok) setMfa({ ...mfa, aal: 'aal2', qr: undefined, segredo: undefined });
  };

  const sair = async () => {
    await postar('/api/auth/sair', {});
    router.replace('/entrar');
  };

  if (!p) return <p>Carregando…</p>;
  const moderador = p.perfil.papel === 'moderador' || p.perfil.papel === 'admin';

  return (
    <>
      <div className={p.perfil.verificado ? 'ok' : 'alerta'}>
        {p.perfil.verificado ? 'Cadastro verificado. Você pode aceitar pedidos.' : 'Aguardando verificação: um moderador vai ligar no telefone informado.'}
        <br /><span className="pequeno">Papel: {p.perfil.papel} · {p.email}</span>
      </div>
      <form onSubmit={salvar} className="cartao">
        <label className="campo" htmlFor="n">Nome</label>
        <input id="n" className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={80} />
        <label className="campo" htmlFor="c">Cidade</label>
        <input id="c" className="entrada" list="cid" value={cidade} onChange={(e) => setCidade(e.target.value)} required />
        <datalist id="cid">{CIDADES_MS.map((c) => <option key={c} value={c} />)}</datalist>
        <label className="campo" htmlFor="t">Telefone com DDD</label>
        <input id="t" className="entrada" type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} required placeholder="Fica criptografado" />
        <button className="botao botao-azul botao-largo" style={{ marginTop: 12 }}>Salvar</button>
      </form>

      <div className="cartao">
        <h2>2º fator (app autenticador)</h2>
        <p className="pequeno">{moderador ? 'OBRIGATÓRIO para moderador e admin: sem ele o painel de moderação não abre.' : 'Recomendado para todos.'}</p>
        {mfa?.aal === 'aal2' && <p className="com-icone"><Icone nome="checkCirculo" tamanho={18} />Ativo nesta sessão.</p>}
        {mfa && mfa.aal !== 'aal2' && !mfa.factorId && !mfa.qr && <button className="botao" onClick={iniciarMfa}>Ativar 2º fator</button>}
        {mfa?.qr && (
          <>
            {/* QR em SVG gerado pelo Supabase (data: URI) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mfa.qr} alt="QR code para o app autenticador" style={{ width: 220, height: 220, background: '#fff' }} />
            <p className="pequeno">Ou digite: <code>{mfa.segredo}</code></p>
          </>
        )}
        {mfa?.factorId && mfa.aal !== 'aal2' && (
          <>
            <label className="campo" htmlFor="m">Código de 6 números do app</label>
            <input id="m" className="entrada" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} />
            <button className="botao botao-verde botao-largo" style={{ marginTop: 8 }} onClick={verificarMfa} disabled={codigo.length !== 6}>Confirmar</button>
          </>
        )}
      </div>

      {msg && <div className="info" role="status">{msg}</div>}
      <div className="grade-botoes">
        <Link href="/ajudar" className="botao">Ir ao painel</Link>
        {moderador && <Link href="/moderacao" className="botao">Moderação</Link>}
        <button className="botao botao-fraco" onClick={sair}>Sair</button>
      </div>
    </>
  );
}
