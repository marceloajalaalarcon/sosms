import Link from 'next/link';
import { Bloco, Cabecalho } from '@/components/Cabecalho';

export const metadata = { title: 'Privacidade · SOS Enchente MS' };

export default function Privacidade() {
  const nome = process.env.NEXT_PUBLIC_CONTROLADOR_NOME?.trim() || '';
  const email = process.env.NEXT_PUBLIC_CONTROLADOR_EMAIL?.trim() || '';
  return (
    <div className="pagina">
      <Cabecalho icone="cadeado" cor="green" kicker="LGPD" titulo="Seus dados">Em linguagem simples: o que guardamos, quem vê e quando apagamos.</Cabecalho>
      {(nome || email) && (
        <div className="dados">
          {nome && <div className="dado"><span>Quem cuida dos dados</span><b>{nome}</b></div>}
          {email && <div className="dado"><span>Fale com o responsável</span><b><a href={`mailto:${email}`}>{email}</a></b></div>}
        </div>
      )}
      <Bloco titulo="O que coletamos e por quê" icone="pacote">
        <ul>
          <li><b>Telefone, local, nome ou apelido e o que você precisa</b>, só para levar a ajuda até você.</li>
          <li><b>Criança, idoso ou doente</b>, para dar prioridade. Guardado criptografado.</li>
          <li><b>Foto (opcional)</b>: a localização escondida na foto é apagada e o arquivo é guardado criptografado.</li>
        </ul>
      </Bloco>
      <Bloco titulo="Quem vê" icone="olho">
        <ul>
          <li><b>Público:</b> só um ponto aproximado (200 a 500 m de distância), o tipo de ajuda e a cidade.</li>
          <li><b>Voluntário que aceitou seu pedido:</b> endereço, telefone e recado. Fica registrado quem viu e quando.</li>
          <li><b>Para descobrir sua cidade</b>, enviamos ao OpenStreetMap um ponto arredondado (cerca de 1 km), sem nome nem telefone. O local exato não vai.</li>
          <li>Ninguém vende seus dados nem usa para outra coisa.</li>
        </ul>
      </Bloco>
      <Bloco titulo="Por quanto tempo" icone="relogio">
        <p className="texto-suave">Os dados pessoais são <b>apagados automaticamente 30 dias</b> depois que o pedido termina (concluído, cancelado ou vencido). Esse prazo serve para resolver denúncias de golpe e pedidos repetidos.</p>
      </Bloco>
      <Bloco titulo="Apagar agora" icone="lixeira">
        <p className="texto-suave">Em <Link href="/meu-pedido">Meu pedido</Link>, toque em “Apagar meus dados”. Se não tem mais o celular usado no pedido, escreva para o responsável acima.</p>
      </Bloco>
      <Bloco titulo="Voluntários" icone="coracao">
        <p className="texto-suave">Senhas ficam no Supabase Auth como <i>hash</i>: nem nós conseguimos recuperar a senha original. O telefone do voluntário é criptografado e só moderadores veem, com registro, para conferir quem é.</p>
      </Bloco>
    </div>
  );
}
