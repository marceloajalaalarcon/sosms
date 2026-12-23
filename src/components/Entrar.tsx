'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { postar } from '@/lib/cliente/api';
import { obterTokenTurnstile } from '@/lib/cliente/turnstile';

export function Entrar() {
  const router = useRouter();
  const [modo, setModo] = useState<'link' | 'senha' | 'cadastro'>('link');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setMsg(null);
    let turnstile = '';
    try {
      turnstile = await obterTokenTurnstile(caixa.current!);
    } catch {
      setOcupado(false);
      return setMsg('Não foi possível fazer a verificação anti-robô. Confira a internet.');
    }
    const r = await postar<{ mensagem?: string }>('/api/auth/entrar', { modo, email, senha: modo === 'link' ? undefined : senha, turnstile });
    setOcupado(false);
    if (!r.ok) return setMsg(r.erro);
    if (modo === 'senha') return router.push('/ajudar');
    setMsg(r.mensagem ?? 'Confira seu e-mail.');
  };

  return (
    <form onSubmit={enviar} className="cartao">
      <div className="grade-botoes">
        <button type="button" className={`botao ${modo === 'link' ? 'escolhido' : ''}`} onClick={() => setModo('link')}>Link por e-mail</button>
        <button type="button" className={`botao ${modo === 'senha' ? 'escolhido' : ''}`} onClick={() => setModo('senha')}>E-mail e senha</button>
      </div>
      <label className="campo" htmlFor="email">E-mail</label>
      <input id="email" className="entrada" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      {modo !== 'link' && (
        <>
          <label className="campo" htmlFor="senha">Senha (mínimo 10 caracteres)</label>
          <input id="senha" className="entrada" type="password" minLength={10} autoComplete={modo === 'cadastro' ? 'new-password' : 'current-password'} required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </>
      )}
      <div ref={caixa} style={{ marginTop: 10 }} />
      {msg && <div className="info" role="status">{msg}</div>}
      <button className="botao botao-azul botao-largo" style={{ marginTop: 12 }} disabled={ocupado}>
        {modo === 'link' ? 'Mandar link de acesso' : modo === 'cadastro' ? 'Criar conta' : 'Entrar'}
      </button>
      {modo === 'senha' && <button type="button" className="botao botao-fraco botao-largo" style={{ marginTop: 8 }} onClick={() => setModo('cadastro')}>Ainda não tenho conta</button>}
      <p className="pequeno">Depois de entrar, complete o perfil com seu telefone. Um moderador liga para confirmar antes de você poder ver endereços.</p>
    </form>
  );
}
