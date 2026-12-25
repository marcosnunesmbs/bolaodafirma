import { dataBR, plural, useApp } from './api.js';
import { Barra, Selo, Trevo } from './ui.jsx';

const dias = (iso) => Math.floor((new Date(iso) - Date.now()) / 86_400_000);

function Cartao({ b }) {
  const d = b.sorteio ? dias(b.sorteio) : null;
  return (
    <a className="bolao" href={`#/bolao/${b.id}`} data-loteria={b.modalidade}>
      <header><Trevo /><div><strong>{b.loteria}</strong><h2>{b.nome}</h2><p>{b.concurso}</p></div></header>
      <div className="corpo">
        <div className="selos">
          {b.arquivado && <Selo>Arquivado</Selo>}
          <Selo tipo={b.encerrado || b.arquivado ? '' : 'ok'}>{b.encerrado ? 'Encerrado' : 'Votação aberta'}</Selo>
          {b.bilhete && <Selo tipo="ok">Comprovante da aposta</Selo>}
          {b.paraAprovar > 0 && !b.encerrado && <Selo tipo="falta">{plural(b.paraAprovar, 'comprovante', 'comprovantes')} para aprovar</Selo>}
          {b.participo && (b.assinei ? <Selo tipo="ok">Você votou</Selo> : b.reassinar && !b.encerrado ? <Selo tipo="falta">Assine de novo</Selo> : <Selo tipo="falta">{b.encerrado ? 'Você não votou' : 'Falta votar'}</Selo>)}
          {b.participo && (b.pago ? <Selo tipo="ok">Pix confirmado</Selo> : b.emAnalise && !b.encerrado ? <Selo tipo="falta">Comprovante em análise</Selo> : <Selo tipo="falta">Pix não confirmado</Selo>)}
        </div>
        <div><p className="pequeno">{b.assinaram} de {b.total} votaram</p><Barra parte={b.assinaram} total={b.total} /></div>
        <dl>
          <div><dt>Cota</dt><dd>R$ {b.cota}</dd></div>
          <div><dt>{b.encerrado ? 'Prazo' : 'Votação até'}</dt><dd>{dataBR(b.prazo)}</dd></div>
          {b.sorteio && <div><dt>Sorteio</dt><dd>{dataBR(b.sorteio)}{d > 0 && <small> (em {plural(d, 'dia', 'dias')})</small>}</dd></div>}
        </dl>
      </div>
    </a>
  );
}

export default function Boloes() {
  const { eu } = useApp();
  const abertos = eu.boloes.filter((b) => !b.encerrado && !b.arquivado);
  const fechados = eu.boloes.filter((b) => b.encerrado && !b.arquivado);
  const arquivados = eu.boloes.filter((b) => b.arquivado); // só o organizador recebe
  return (
    <>
      <div className="topo"><h1>Bolões</h1>{eu.admin && eu.boloes.length > 0 && <a className="botao primario" href="#/novo">Criar bolão</a>}</div>
      {!eu.boloes.length && (
        <div className="painel vazio"><Trevo />
          <h2>{eu.admin ? 'Crie o primeiro bolão' : 'Você ainda não está em nenhum bolão'}</h2>
          <p className="suave">{eu.admin ? 'Cadastre os participantes e depois escolha quem entra em cada bolão.' : 'Quando o organizador incluir você, o bolão aparece aqui.'}</p>
          {eu.admin && <div className="acoes centro"><a className="botao" href="#/participantes">Cadastrar participantes</a><a className="botao primario" href="#/novo">Criar bolão</a></div>}
        </div>
      )}
      {abertos.length > 0 && <div className="cartoes">{abertos.map((b) => <Cartao key={b.id} b={b} />)}</div>}
      {fechados.length > 0 && <><h2 className="secao">Encerrados</h2><div className="cartoes">{fechados.map((b) => <Cartao key={b.id} b={b} />)}</div></>}
      {arquivados.length > 0 && <details className="arquivados"><summary>Arquivados ({arquivados.length})</summary>
        <p className="suave">Só você vê estes bolões.</p><div className="cartoes">{arquivados.map((b) => <Cartao key={b.id} b={b} />)}</div></details>}
    </>
  );
}
