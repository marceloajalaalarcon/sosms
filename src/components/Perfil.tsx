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

  if (!p) return <p className="texto-suave">Carregando…</p>;
  const moderador = p.perfil.papel === 'moderador' || p.perfil.papel === 'admin';
  const iniciais = (nome || p.email || '?').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();

  return (
    <>
      <section className="bloco">
        <div className="linha-item" style={{ padding: 0 }}>
          <span className="avatar">{iniciais}</span>
          <div className="info-linha">
            <b>{p.perfil.nome || 'Sem nome'}</b>
            <small>{p.email} · {p.perfil.papel}</small>
          </div>
          <span className={`etiqueta ${p.perfil.verificado ? 'etiqueta-ok' : 'etiqueta-espera'}`}>{p.perfil.verificado ? 'verificado' : 'aguardando verificação'}</span>
        </div>
        {!p.perfil.verificado && <p className="pequeno" style={{ marginTop: 12 }}>Um moderador vai ligar no telefone informado. Só depois disso você aceita pedidos.</p>}
      </section>

      <form onSubmit={salvar} className="bloco">
        <div className="bloco-topo"><h2><Icone nome="usuario" tamanho={19} />Dados de contato</h2></div>
        <div className="grade-form">
          <div><label className="campo" htmlFor="n">Nome</label><input id="n" className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={80} /></div>
          <div><label className="campo" htmlFor="c">Cidade</label><input id="c" className="entrada" list="cid" value={cidade} onChange={(e) => setCidade(e.target.value)} required /></div>
          <datalist id="cid">{CIDADES_MS.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="largo"><label className="campo" htmlFor="t">Telefone com DDD</label><input id="t" className="entrada" type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} required placeholder="Fica criptografado" /></div>
        </div>
        <button className="botao botao-azul botao-largo" style={{ marginTop: 14 }}>Salvar</button>
      </form>

      <section className="bloco">
        <div className="bloco-topo">
          <h2><Icone nome="escudo" tamanho={19} />2º fator</h2>
          <span className={`etiqueta ${mfa?.aal === 'aal2' ? 'etiqueta-ok' : moderador ? 'etiqueta-espera' : ''}`}>{mfa?.aal === 'aal2' ? 'ativo nesta sessão' : moderador ? 'obrigatório' : 'recomendado'}</span>
        </div>
        <p className="texto-suave">Código de 6 números de um app autenticador (Google Authenticator, Microsoft Authenticator, Aegis, 2FAS).{moderador && ' Sem ele, a moderação não abre.'}</p>
        {mfa && mfa.aal !== 'aal2' && !mfa.factorId && !mfa.qr && <button className="botao botao-azul" onClick={iniciarMfa}><Icone nome="escudo" /> Ativar 2º fator</button>}
        {mfa?.qr && (
          <div style={{ textAlign: 'center' }}>
            {/* QR em SVG gerado pelo Supabase (data: URI) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mfa.qr} alt="QR code para o app autenticador" style={{ width: 210, height: 210, background: '#fff', borderRadius: 16, padding: 8 }} />
            <p className="pequeno">Ou digite no app: <code>{mfa.segredo}</code></p>
          </div>
        )}
        {mfa?.factorId && mfa.aal !== 'aal2' && (
          <>
            <label className="campo" htmlFor="m">Código de 6 números do app</label>
            <input id="m" className="entrada" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} style={{ letterSpacing: '0.3em', fontSize: 22, textAlign: 'center' }} />
            <button className="botao botao-verde botao-largo" style={{ marginTop: 10 }} onClick={verificarMfa} disabled={codigo.length !== 6}>Confirmar</button>
          </>
        )}
      </section>

      {msg && <div className="info" role="status">{msg}</div>}
      <div className="acoes-grade">
        <Link href="/ajudar" className="botao botao-verde"><Icone nome="painel" /> Ir ao painel</Link>
        {moderador && <Link href="/moderacao" className="botao"><Icone nome="escudo" /> Moderação</Link>}
        <button className="botao botao-fraco" onClick={sair}><Icone nome="sair" /> Sair</button>
      </div>
    </>
  );
}
