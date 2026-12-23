import Link from 'next/link';

export const metadata = { title: 'Privacidade · SOS Enchente MS' };

export default function Privacidade() {
  const nome = process.env.NEXT_PUBLIC_CONTROLADOR_NOME ?? '(responsável não configurado)';
  const email = process.env.NEXT_PUBLIC_CONTROLADOR_EMAIL ?? '';
  return (
    <div className="pagina">
      <h1>Seus dados (LGPD)</h1>
      <div className="info">
        <p><b>Quem cuida dos dados:</b> {nome}</p>
        {email && <p><b>Fale com o responsável:</b> <a href={`mailto:${email}`}>{email}</a></p>}
      </div>
      <h2>O que coletamos e por quê</h2>
      <ul>
        <li><b>Telefone, local, nome ou apelido e o que você precisa</b> — só para levar a ajuda até você.</li>
        <li><b>Informação de criança, idoso ou doente</b> — para dar prioridade. É guardada criptografada.</li>
        <li><b>Foto (opcional)</b> — a localização escondida na foto é apagada; o arquivo é guardado criptografado.</li>
      </ul>
      <h2>Quem vê</h2>
      <ul>
        <li><b>Público:</b> só um ponto aproximado (200–500 m de distância), o tipo de ajuda e a cidade.</li>
        <li><b>Voluntário que aceitou seu pedido:</b> endereço, telefone e recado. Fica registrado quem viu e quando.</li>
        <li>Ninguém vende, compartilha ou usa seus dados para outra coisa.</li>
      </ul>
      <h2>Por quanto tempo</h2>
      <p>Os dados pessoais são <b>apagados automaticamente 30 dias</b> depois que o pedido termina (concluído, cancelado ou vencido). Esse prazo existe para resolver denúncias de golpe e pedidos repetidos; depois disso não há motivo para guardar.</p>
      <h2>Apagar agora</h2>
      <p>Em <Link href="/meu-pedido">Meu pedido</Link>, toque em “Apagar meus dados”. Se você não tem mais o celular usado no pedido, escreva para o responsável acima.</p>
      <h2>Voluntários</h2>
      <p>Senhas são guardadas pelo Supabase Auth como <i>hash</i> (não dá para recuperar a senha original, nem nós). O telefone do voluntário é criptografado e só moderadores veem, com registro, para conferir quem é.</p>
    </div>
  );
}
