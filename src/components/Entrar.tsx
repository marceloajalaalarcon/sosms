'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { postar } from '@/lib/cliente/api';
import { obterTokenTurnstile } from '@/lib/cliente/turnstile';
import { Icone } from './Icone';

export function Entrar() {
  const router = useRouter();
  const [modo, setModo] = useState<'senha' | 'cadastro'>('senha');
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
    let r = await postar<{ mensagem?: string; criado?: boolean }>('/api/auth/entrar', { modo, email, senha, turnstile });
    if (r.ok && r.criado) {
      // Conta criada: entra direto, com um token anti-robô novo (cada token só vale uma vez).
      try {
        turnstile = await obterTokenTurnstile(caixa.current!);
      } catch {
        setOcupado(false);
        setModo('senha');
        return setMsg('Conta criada! Agora toque em Entrar.');
      }
      r = await postar('/api/auth/entrar', { modo: 'senha', email, senha, turnstile });
      setOcupado(false);
      if (!r.ok) {
        setModo('senha');
        return setMsg('Conta criada! Agora toque em Entrar.');
      }
      router.replace('/perfil');
      return router.refresh();
    }
    setOcupado(false);
    if (!r.ok) return setMsg(r.erro);
    if (modo === 'senha') {
      router.replace('/ajudar');
      return router.refresh();
    }
    setMsg(r.mensagem ?? 'Confira seu e-mail.');
  };

  return (
    <>
      <form onSubmit={enviar} className="bloco">
        <div className="segmentado" role="group" aria-label="Entrar ou criar conta">
          <button type="button" aria-pressed={modo === 'senha'} onClick={() => { setModo('senha'); setMsg(null); }}>Entrar</button>
          <button type="button" aria-pressed={modo === 'cadastro'} onClick={() => { setModo('cadastro'); setMsg(null); }}>Criar conta</button>
        </div>
        <p className="pequeno" style={{ margin: '8px 2px 0' }}>
          {modo === 'cadastro' ? 'Crie sua conta de voluntário com e-mail e senha.' : 'Entre com o e-mail e a senha da sua conta.'}
        </p>
        <label className="campo" htmlFor="email">E-mail</label>
        <input id="email" className="entrada" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="campo" htmlFor="senha">Senha {modo === 'cadastro' && <span className="pequeno">(mínimo 10 caracteres)</span>}</label>
        <input id="senha" className="entrada" type="password" minLength={10} autoComplete={modo === 'cadastro' ? 'new-password' : 'current-password'} required value={senha} onChange={(e) => setSenha(e.target.value)} />
        <div ref={caixa} style={{ marginTop: 10 }} />
        {msg && <div className="info" role="status">{msg}</div>}
        <button className="botao botao-azul botao-largo" style={{ marginTop: 14 }} disabled={ocupado}>
          {ocupado ? 'Aguarde…' : modo === 'cadastro' ? 'Criar conta' : 'Entrar'}
        </button>
      </form>
      <section className="bloco">
        <div className="bloco-topo"><h2><Icone nome="escudo" tamanho={19} />Como funciona</h2></div>
        <ul>
          <li><b>Complete o perfil</b> com nome, cidade e telefone.</li>
          <li><b>Um moderador liga</b> para confirmar que você é você.</li>
          <li>Depois disso você <b>aceita pedidos</b> e vê endereço e telefone de quem aceitou.</li>
        </ul>
      </section>
    </>
  );
}
