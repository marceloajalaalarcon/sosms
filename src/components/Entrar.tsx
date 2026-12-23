'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { postar } from '@/lib/cliente/api';
import { obterTokenTurnstile } from '@/lib/cliente/turnstile';
import { Icone } from './Icone';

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
    const r = await postar<{ mensagem?: string; entrou?: boolean }>('/api/auth/entrar', { modo, email, senha: modo === 'link' ? undefined : senha, turnstile });
    setOcupado(false);
    if (!r.ok) return setMsg(r.erro);
    if (modo === 'senha') return router.push('/ajudar');
    if (modo === 'cadastro' && r.entrou) return router.push('/perfil');
    setMsg(r.mensagem ?? 'Confira seu e-mail.');
  };

  return (
    <>
      <form onSubmit={enviar} className="bloco">
        <div className="segmentado" role="group" aria-label="Forma de entrar">
          <button type="button" aria-pressed={modo === 'link'} onClick={() => setModo('link')}>Link por e-mail</button>
          <button type="button" aria-pressed={modo !== 'link'} onClick={() => setModo('senha')}>E-mail e senha</button>
        </div>
        <p className="pequeno" style={{ margin: '8px 2px 0' }}>
          {modo === 'link' ? 'Mandamos um link de acesso para o seu e-mail. Sem senha para lembrar.' : modo === 'cadastro' ? 'Crie sua conta de voluntário.' : 'Entre com a senha da sua conta.'}
        </p>
        <label className="campo" htmlFor="email">E-mail</label>
        <input id="email" className="entrada" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {modo !== 'link' && (
          <>
            <label className="campo" htmlFor="senha">Senha {modo === 'cadastro' && <span className="pequeno">(mínimo 10 caracteres)</span>}</label>
            <input id="senha" className="entrada" type="password" minLength={10} autoComplete={modo === 'cadastro' ? 'new-password' : 'current-password'} required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </>
        )}
        <div ref={caixa} style={{ marginTop: 10 }} />
        {msg && <div className="info" role="status">{msg}</div>}
        <button className="botao botao-azul botao-largo" style={{ marginTop: 14 }} disabled={ocupado}>
          {ocupado ? 'Aguarde…' : modo === 'link' ? 'Mandar link de acesso' : modo === 'cadastro' ? 'Criar conta' : 'Entrar'}
        </button>
        {modo === 'senha' && <button type="button" className="botao-texto" onClick={() => setModo('cadastro')}>Ainda não tenho conta</button>}
        {modo === 'cadastro' && <button type="button" className="botao-texto" onClick={() => setModo('senha')}>Já tenho conta</button>}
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
