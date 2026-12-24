import { useEffect, useRef, useState } from 'react';
import { api, copiarTexto, dataBR, deCampo, dz, irPara, paraCampo, plural, useAcao, useApp, useDados } from './api.js';
import { Barra, Bolas, Campo, Carregando, Icone, Janela, Selo, Trevo, useRestante } from './ui.jsx';
import { centavos, pessoasDaCota, reais } from './cota.js';
import { MeuVoto, Volante } from './Volante.jsx';
import { FormBolao } from './FormBolao.jsx';
import { TIPOS, lerComprovante } from './comprovante.js';

export default function Bolao({ id, aba }) {
  const { eu, recarregarEu } = useApp();
  const { dados: b, erro, recarregar } = useDados(`/api/boloes/${id}`);
  const [rascunho, setRascunho] = useState(null);
  const abasRef = useRef();
  useEffect(() => { // no celular, traz a aba atual para a vista
    const a = abasRef.current?.querySelector('[aria-current]');
    if (a) abasRef.current.scrollLeft = a.offsetLeft - abasRef.current.offsetLeft - 16;
  }, [aba, Boolean(b)]);
  if (!b) return <Carregando erro={erro} tentar={recarregar} />;

  const atualizar = () => Promise.all([recarregar(), recarregarEu()]);
  const abas = [
    b.resultado && ['resultado', 'Resultado', Resultado],
    !b.arquivado && (b.participo || !b.encerrado) && ['voto', b.participo ? 'Meu voto' : 'Termo', MeuVoto],
    ['votos', 'Mais votados', MaisVotados],
    eu.admin && ['participantes', 'Participantes e Pix', Membros],
    eu.admin && ['ajustes', 'Ajustes', Ajustes],
  ].filter(Boolean);
  const [atual, , Aba] = abas.find((a) => a[0] === aba) || abas[0];
  return (
    <div data-loteria={b.modalidade}>
      <a className="voltar" href="#/"><Icone nome="voltar" tam={18} />Bolões</a>
      <section className="capa">
        <Trevo />
        <div><h1>{b.nome}</h1>{b.concurso !== b.nome && <p>{b.concurso}</p>}</div>
        {b.sorteio ? <Sorteio iso={b.sorteio} /> : <p className="sorteio">Data do sorteio ainda não informada.</p>}
        <dl>
          <div><dt>Aposta</dt><dd>{b.dezenas} dezenas</dd></div>
          <div><dt>Cota</dt><dd>R$ {b.cota}</dd></div>
          <div><dt>{b.encerrado ? 'Prazo' : 'Votação até'}</dt><dd>{dataBR(b.prazo)}</dd></div>
          <div><dt>Votaram</dt><dd>{b.assinaram} de {b.total}</dd></div>
        </dl>
      </section>
      {b.arquivado && <p className="nota arquivo">Este bolão está arquivado: os participantes não veem mais. Para reativar, vá em <a href={`#/bolao/${id}/ajustes`}>Ajustes</a>.</p>}
      <nav className="abas" aria-label="Seções do bolão" ref={abasRef}>
        {abas.map(([k, nome]) => <a key={k} href={`#/bolao/${id}/${k}`} aria-current={k === atual ? 'page' : undefined}>{nome}</a>)}
      </nav>
      <div className="pilha"><Aba b={b} recarregar={atualizar} rascunho={rascunho} setRascunho={setRascunho} /></div>
    </div>
  );
}

function Sorteio({ iso }) {
  const s = useRestante(iso);
  const partes = [[Math.floor(s / 86400), 'dias'], [dz(Math.floor(s / 3600) % 24), 'h'], [dz(Math.floor(s / 60) % 60), 'min'], [dz(s % 60), 's']];
  return (
    <div className="sorteio">
      <p><span>{s ? 'Sorteio' : 'O sorteio foi em'}</span><strong>{dataBR(iso)}</strong></p>
      {s > 0 && <div className="relogio" role="timer" aria-label="Tempo até o sorteio">
        {partes.map(([v, nome]) => <div key={nome}><strong>{v}</strong><span>{nome}</span></div>)}</div>}
    </div>
  );
}

const Acerto = ({ b }) => b.acerto?.cada > 0 && (b.acerto.sobra ? (
  <p className="nota boa">Sobraram {reais(b.acerto.sobra)} depois de pagar o bilhete. Como diz o termo, a sobra é dividida entre os confirmados:
    {' '}<strong>cada um recebe {reais(b.acerto.cada)} de volta</strong> por Pix do organizador.</p>
) : (
  <p className="nota">Faltaram {reais(b.acerto.falta)} para pagar o bilhete. Como diz o termo, a diferença é dividida entre os confirmados:
    {' '}<strong>cada um completa {reais(b.acerto.cada)}</strong> por Pix ao organizador, antes do registro da aposta.</p>
));

/** "20261228180003482" -> "28/12/2026 às 18:00:03,482" */
const horaDaSemente = (s) => s.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d{3})$/, '$3/$2/$1 às $4:$5:$6,$7');

function Resultado({ b, recarregar }) {
  const { eu, confirmar } = useApp();
  const [ocupado, executar] = useAcao();
  const [semente, setSemente] = useState('');
  const r = b.resultado;
  const registrar = async (e) => {
    e.preventDefault();
    if (!await confirmar({ titulo: `Registrar ${semente}?`, texto: 'Este número decide o empate e não pode ser mudado depois.', acao: 'Registrar' })) return;
    executar(async () => { await api(`/api/admin/boloes/${b.id}/semente`, { semente }); await recarregar(); });
  };
  const peloHorario = b.versao >= 3;
  const desempatar = async () => {
    if (!await confirmar({ titulo: 'Fazer o desempate agora?', acao: 'Confirmar encerramento',
      texto: 'O site grava a data e a hora deste instante, e elas decidem o empate. Só dá para fazer uma vez.' })) return;
    executar(async () => { await api(`/api/admin/boloes/${b.id}/encerrar`, {}); await recarregar(); });
  };
  return (
    <>
      <section className="painel">
        <h2>Aposta do grupo</h2>
        {r.escolhidos ? <Bolas nums={r.escolhidos} /> : <p>{r.empate.length ? `Empate entre ${r.empate.map(dz).join(', ')}. ${peloHorario ? 'Aguardando o organizador confirmar o encerramento' : 'Aguardando o número do desempate'}.`
          : 'Nenhum voto confirmado: ninguém assinou e teve o Pix confirmado.'}</p>}
        {r.semente && r.empate.length > 0 && <p className="suave">{peloHorario
          ? `Empate entre ${r.empate.map(dz).join(', ')}, decidido pelo horário do encerramento: ${horaDaSemente(r.semente)}. A conta está no documento final.`
          : `Desempate feito com o número ${r.semente}.`}</p>}
        <Acerto b={b} />
        <a className="botao primario" href={`/boloes/${b.id}/documento`} target="_blank" rel="noopener">Abrir documento final</a>
      </section>
      {eu.admin && !b.arquivado && r.empate.length > 0 && !r.semente && (peloHorario ? (
        <section className="painel">
          <h2>Desempate</h2>
          <p className="suave">O prazo acabou e os votos estão travados. Ao confirmar o encerramento, o horário exato decide o empate, como diz o termo.</p>
          <div><button type="button" className="primario" disabled={ocupado} onClick={desempatar}>Confirmar encerramento e desempatar</button></div>
        </section>
      ) : (
        <form className="painel" onSubmit={registrar}>
          <h2>Desempate</h2>
          <Campo rotulo="Número sorteado" dica={`Use ${b.fonte}.`}>
            <input inputMode="numeric" required pattern="\d{4,10}" value={semente} onChange={(e) => setSemente(e.target.value)} /></Campo>
          <button className="primario" disabled={ocupado}>Registrar número</button>
        </form>
      ))}
    </>
  );
}

/** Bolinhas agrupadas pela quantidade de votos, da maior para a menor. */
function PorVotos({ dezenas, empate, tipo }) {
  const grupos = [...new Set(dezenas.map((d) => d.votos))];
  return (
    <dl className={`por-votos ${tipo}`}>{grupos.map((v) => (
      <div key={v}><dt><strong>{v}</strong>{v === 1 ? 'voto' : 'votos'}</dt>
        <dd><ul className="bolas">{dezenas.filter((d) => d.votos === v).map((d) => (
          <li key={d.n} className={empate.includes(d.n) ? 'bola disputa' : 'bola'}>{dz(d.n)}</li>))}</ul></dd></div>
    ))}</dl>
  );
}

function MaisVotados({ b }) {
  const { dezenas, votantes, semPix, empate } = b.votos;
  if (!dezenas.length) return (
    <section className="painel vazio"><Trevo /><h2>Nenhum voto por enquanto</h2>
      <p className="suave">{b.encerrado ? 'Ninguém assinou e teve o Pix confirmado.' : 'A simulação aparece aqui assim que alguém assinar e votar.'}</p></section>
  );
  const dentro = dezenas.filter((d) => d.entra);
  const fora = dezenas.filter((d) => !d.entra);
  const nums = dentro.map((d) => d.n);
  const minhas = b.minha?.dezenas.filter((n) => nums.includes(n)).length;
  const vagas = nums.filter((n) => empate.includes(n)).length;
  const final = b.encerrado && !empate.length;
  return (
    <div className="votacao">
      <Volante loteria={b.loteria} concurso={b.concurso} max={b.max} qtd={b.dezenas} nums={nums} auto={nums} fracas={fora.map((d) => d.n)}
        carimbo={final ? 'Aposta final' : 'Simulação'}
        instrucao={final ? 'As mais votadas do grupo' : b.encerrado ? 'Falta o desempate' : 'Se a votação acabasse agora'} />
      <section className="painel">
        <h2>{final ? 'Entraram na aposta' : 'Entrariam na aposta'}</h2>
        <p className="suave">{b.encerrado ? `Contagem final, com ${plural(votantes, 'voto confirmado', 'votos confirmados')}.`
          : `${plural(votantes, 'pessoa já votou', 'pessoas já votaram')}.`}
        {!b.encerrado && semPix > 0 && ` ${semPix} sem Pix confirmado: no fim, só conta quem pagou.`}</p>
        <PorVotos dezenas={dentro} empate={empate} tipo="dentro" />
        {b.minha && <p className="nota boa">{minhas ? `${minhas} das suas ${b.dezenas} ${final ? (minhas === 1 ? 'entrou' : 'entraram') : (minhas === 1 ? 'está' : 'estão')} na aposta.`
          : `Nenhuma das suas ${b.dezenas} ${final ? 'entrou' : 'está'} na aposta${final ? '' : ' por enquanto'}.`}</p>}
        {empate.length > 0 && <p className="nota">{empate.length} dezenas empatadas, com contorno tracejado, disputam {plural(vagas, 'vaga', 'vagas')}. {b.encerrado
          ? 'O desempate define quais entram.' : 'Se continuar assim no fim, o desempate decide.'}</p>}
        {fora.length > 0 && <><h2 className="divisa">{final ? 'Ficaram de fora' : 'Ficariam de fora'}</h2><PorVotos dezenas={fora} empate={empate} tipo="fora" /></>}
      </section>
    </div>
  );
}

const Pessoa = ({ p }) => <div className="pessoa"><strong>{p.nome || p.email}</strong>{p.nome && <span>{p.email}</span>}</div>;

/** Quem assinou um termo que mudou depois, com uma mensagem pronta para o grupo. */
function Reassinar({ b }) {
  const { avisar } = useApp();
  const faltam = b.lista.filter((p) => p.participa && p.reassinar);
  if (b.encerrado || b.arquivado || !faltam.length) return null;
  const copiar = async () => {
    const texto = `Pessoal, o termo do ${b.nome} mudou. Quem já votou precisa ler e assinar de novo até ${dataBR(b.prazo)}, senão o voto não conta. `
      + `As dezenas continuam marcadas e o Pix já confirmado continua valendo. É só entrar, abrir "Meu voto" e tocar em "Ler o termo e assinar": ${location.origin}/#/bolao/${b.id}/voto`;
    if (await copiarTexto(texto)) avisar('Mensagem copiada. Agora é só colar no grupo.');
    else avisar('Não deu para copiar.', { erro: true });
  };
  return (
    <section className="painel pagamento">
      <h2>{plural(faltam.length, 'pessoa precisa', 'pessoas precisam')} assinar de novo</h2>
      <p>{faltam.map((p) => p.nome || p.email).join(', ')}. O termo mudou, e o voto só conta depois da nova assinatura. O site não avisa por e-mail.</p>
      <div><button type="button" className="primario" onClick={copiar}>Copiar mensagem para o grupo</button></div>
    </section>
  );
}

/** Anexar, ver, trocar ou remover o comprovante do Pix de uma pessoa. */
function Comprovante({ b, p, travado, recarregar }) {
  const { avisar, confirmar } = useApp();
  const [ocupado, executar] = useAcao();
  const [aberto, setAberto] = useState(false);
  const arquivo = useRef();
  const c = p.comprovante;
  const quem = p.nome || p.email;
  if (!c && (travado || !p.pago)) return null;
  const rota = `/api/admin/boloes/${b.id}/comprovante`;
  const anexar = (e) => {
    const escolhido = e.target.files[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (escolhido) executar(async () => {
      await api(rota, { email: p.email, ...await lerComprovante(escolhido) });
      await recarregar();
      avisar('Comprovante anexado.');
    });
  };
  const remover = async () => {
    setAberto(false);
    if (!await confirmar({ titulo: `Remover o comprovante de ${quem}?`, texto: 'O arquivo é apagado. O Pix continua confirmado.', acao: 'Remover', perigo: true })) return;
    executar(async () => { await api(rota, { email: p.email }); await recarregar(); });
  };
  const url = c && `/boloes/${b.id}/comprovantes/${c.id}`;
  return (
    <>
      <input ref={arquivo} type="file" hidden accept={TIPOS.join()} aria-label={`Arquivo do comprovante de ${quem}`} onChange={anexar} />
      <button type="button" className="texto comprovante" disabled={ocupado} aria-label={`${c ? 'Ver' : 'Anexar'} comprovante de ${quem}`}
        onClick={() => (c ? setAberto(true) : arquivo.current.click())}>{ocupado ? 'Enviando' : c ? 'Ver comprovante' : 'Anexar comprovante'}</button>
      {aberto && c && (
        <Janela titulo={`Comprovante de ${quem}`} aoFechar={() => setAberto(false)}>
          <p className="suave">{c.nome}, anexado em {dataBR(c.em)}</p>
          {Array.from({ length: c.paginas }, (_, i) => <img key={i} className="imagem-comprovante" src={`${url}/${i}`} alt={`Página ${i + 1} do comprovante`} />)}
          <div className="acoes fim">
            {!travado && <button type="button" className="perigo" disabled={ocupado} onClick={remover}>Remover</button>}
            {!travado && p.pago && <button type="button" disabled={ocupado} onClick={() => arquivo.current.click()}>Trocar</button>}
            <a className="botao primario" href={url} target="_blank" rel="noopener">Abrir arquivo</a>
          </div>
        </Janela>
      )}
    </>
  );
}

function Membros({ b, recarregar }) {
  const { confirmar } = useApp();
  const [ocupado, executar] = useAcao();
  const travado = b.encerrado || b.arquivado;
  const enviar = (rota, corpo) => executar(async () => { await api(`/api/admin/boloes/${b.id}/${rota}`, corpo); await recarregar(); });
  const tirar = async (p) => {
    // com o Pix confirmado o servidor recusa e explica, então nem pergunta
    if (!p.pago && !await confirmar({ titulo: `Tirar ${p.nome || p.email} do bolão?`, acao: 'Tirar do bolão', perigo: true,
      texto: `A pessoa deixa de ver este bolão${p.assinou ? ', e o voto dela não conta mais' : ''}.${p.comprovante ? ' O comprovante do Pix é apagado.' : ''} O cadastro no site continua, e você pode incluí-la de novo até o encerramento.` })) return;
    enviar('membros', { email: p.email, participa: false });
  };
  const dentro = b.lista.filter((p) => p.participa);
  const fora = b.lista.filter((p) => !p.participa);
  const recebido = dentro.filter((p) => p.pago).length * centavos(b.cota);
  const divisao = pessoasDaCota(b);
  return (
    <>
      <Reassinar b={b} />
      <section className="painel">
        <div className="entre"><h2>No bolão ({dentro.length})</h2>
          <p className="suave">{plural(dentro.filter((p) => p.pago).length, 'pagou', 'pagaram')}: <strong>{reais(recebido)}</strong> de {reais(b.valor)}</p></div>
        <Barra parte={Math.min(recebido, b.valor)} total={b.valor} />
        <Acerto b={b} />
        {!travado && divisao !== dentro.length && <p className="nota">A cota foi calculada para {plural(divisao, 'pessoa', 'pessoas')}, mas há {dentro.length} no bolão. <a href={`#/bolao/${b.id}/ajustes`}>Mudar em Ajustes</a></p>}
        <ul className="lista">{dentro.map((p) => (
          <li key={p.email}><Pessoa p={p} />
            {p.dezenas.length > 0 && <div className="escolhas" role="group" aria-label={`Dezenas de ${p.nome || p.email}`}><Bolas nums={p.dezenas} /></div>}
            {p.assinou ? <Selo tipo="ok">Votou</Selo> : p.reassinar && !b.encerrado ? <Selo tipo="falta">Falta assinar de novo</Selo> : <Selo tipo="falta">{b.encerrado ? 'Não votou' : 'Falta votar'}</Selo>}
            <label className="chave"><input type="checkbox" role="switch" checked={p.pago} disabled={travado || ocupado}
              aria-label={`Pix de ${p.nome || p.email} confirmado`} onChange={(e) => enviar('pix', { email: p.email, pago: e.target.checked })} />Pix</label>
            <Comprovante b={b} p={p} travado={travado} recarregar={recarregar} />
            {!travado && <button type="button" className="texto" disabled={ocupado} aria-label={`Tirar ${p.nome || p.email} do bolão`}
              onClick={() => tirar(p)}>Tirar</button>}
          </li>
        ))}</ul>
      </section>
      {!travado && (
        <details className="painel dobra">
          <summary><h2>Incluir pessoas</h2><small>{fora.length ? `${fora.length} fora do bolão` : 'Todas já estão no bolão'}</small></summary>
          {fora.length ? <ul className="lista">{fora.map((p) => (
            <li key={p.email}><Pessoa p={p} /><button type="button" disabled={ocupado} aria-label={`Incluir ${p.nome || p.email}`}
              onClick={() => enviar('membros', { email: p.email, participa: true })}>Incluir</button></li>
          ))}</ul> : null}
          <a className="botao" href="#/participantes">Cadastrar outra pessoa</a>
        </details>
      )}
    </>
  );
}

/** Arquivar (reversível) e excluir. Com assinaturas ou Pix, só exclui depois de arquivado e digitando o nome. */
function Arquivo({ b, recarregar }) {
  const { avisar, confirmar, recarregarEu } = useApp();
  const [ocupado, executar] = useAcao();
  const [excluindo, setExcluindo] = useState(false);
  const [nome, setNome] = useState('');
  const url = `/api/admin/boloes/${b.id}`;
  const usado = b.assinaram > 0 || b.lista.some((p) => p.pago);
  const arquivar = async (sim) => {
    if (sim && !await confirmar({ titulo: `Arquivar “${b.nome}”?`, acao: 'Arquivar',
      texto: 'Ele some para os participantes, com votos e assinaturas guardados. Você pode desarquivar quando quiser.' })) return;
    executar(async () => {
      await api(`${url}/arquivar`, { arquivar: sim });
      await recarregar();
      avisar(sim ? 'Bolão arquivado. Os participantes não veem mais.' : 'Bolão desarquivado. Os participantes voltaram a ver.');
    });
  };
  const excluir = (e) => {
    e.preventDefault();
    executar(async () => { await api(`${url}/excluir`, { nome }); await recarregarEu(); irPara(''); avisar('Bolão excluído.'); });
  };
  return (
    <section className="painel linha">
      <div><h2>{b.arquivado ? 'Bolão arquivado' : usado ? 'Arquivar' : 'Arquivar ou excluir'}</h2>
        <p className="suave">{b.arquivado ? 'Desarquivar devolve o bolão aos participantes. Se o prazo já passou, ele volta encerrado.'
          : `Esconde dos participantes e pode ser desfeito.${usado ? ' Para excluir, arquive primeiro.' : ''}`}</p></div>
      <div className="acoes">
        <button type="button" disabled={ocupado} onClick={() => arquivar(!b.arquivado)}>{b.arquivado ? 'Desarquivar' : 'Arquivar bolão'}</button>
        {(b.arquivado || !usado) && <button type="button" className="perigo" disabled={ocupado} onClick={() => { setNome(''); setExcluindo(true); }}>Excluir de vez</button>}
      </div>
      {excluindo && (
        <Janela titulo={`Excluir “${b.nome}” de vez?`} aoFechar={() => setExcluindo(false)}>
          <form className="pilha" onSubmit={excluir}>
            <p>Votos, assinaturas, CPFs e pagamentos deste bolão são apagados. Não dá para desfazer.
              {b.encerrado && ' Se a aposta foi feita, salve antes o documento final em PDF.'}</p>
            <Campo rotulo={`Digite “${b.nome}” para confirmar`}><input required autoFocus autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
            <div className="acoes fim"><button type="button" onClick={() => setExcluindo(false)}>Cancelar</button>
              <button className="primario perigo" disabled={ocupado || nome.trim() !== b.nome}>Excluir de vez</button></div>
          </form>
        </Janela>
      )}
    </section>
  );
}

function Ajustes({ b, recarregar }) {
  const { avisar, confirmar } = useApp();
  const [ocupado, executar] = useAcao();
  const [sorteio, setSorteio] = useState(paraCampo(b.sorteio));
  const url = `/api/admin/boloes/${b.id}`;
  const arquivo = <Arquivo b={b} recarregar={recarregar} />;
  if (b.arquivado) return arquivo;
  if (b.encerrado) return (<>
    <form className="painel" onSubmit={(e) => { e.preventDefault(); executar(async () => {
      await api(`${url}/sorteio`, { sorteio: deCampo(sorteio) }); await recarregar(); avisar('Data do sorteio atualizada.'); }); }}>
      <h2>Bolão encerrado</h2>
      <p className="suave">Votos, pagamentos e dados do bolão estão travados. Só a data do sorteio pode mudar, caso a Caixa adie.</p>
      <Campo rotulo="Data e hora do sorteio (Brasília)"><input type="datetime-local" required value={sorteio} onChange={(e) => setSorteio(e.target.value)} /></Campo>
      <button className="primario" disabled={ocupado}>Salvar data</button>
    </form>
    {arquivo}</>
  );
  const salvar = async (dados) => {
    try { await api(url, dados); }
    catch (e) {
      if (!e.confirmar) throw e;
      if (!await confirmar({ titulo: 'Invalidar assinaturas?', texto: e.message, acao: 'Salvar mesmo assim', perigo: true })) return;
      await api(url, { ...dados, confirmar: true });
    }
    await recarregar();
    avisar('Bolão atualizado.');
  };
  const atualizarTermo = async () => {
    if (!await confirmar({ titulo: 'Usar o termo novo?', acao: 'Usar o termo novo', perigo: b.assinaram > 0,
      texto: `Não dá para voltar ao anterior.${b.assinaram ? ` ${plural(b.assinaram, 'assinatura perde', 'assinaturas perdem')} a validade até a pessoa assinar de novo.` : ''}` })) return;
    executar(async () => { await api(`${url}/termo`, {}); await recarregar(); irPara(`bolao/${b.id}/participantes`); avisar('Termo atualizado.'); });
  };
  const encerrar = async () => {
    const semValer = b.lista.filter((p) => p.participa && p.reassinar).length;
    if (!await confirmar({ titulo: 'Encerrar a votação agora?', texto: `Votos e pagamentos ficam travados e não dá para reabrir.${b.versao >= 3 ? ' O horário deste instante decide um eventual empate.' : ''}${
      semValer ? ` Atenção: ${plural(semValer, 'pessoa ainda não assinou', 'pessoas ainda não assinaram')} o termo novo, e esses votos não vão contar.` : ''}`, acao: 'Encerrar votação', perigo: true })) return;
    executar(async () => { await api(`${url}/encerrar`, {}); await recarregar(); irPara(`bolao/${b.id}/resultado`); });
  };
  return (
    <>
      {b.termoAntigo && (
        <section className="painel pagamento">
          <h2>Há um termo novo</h2>
          <p>O empate passa a ser decidido pelo horário do encerramento, sem a Loteria Federal. Quem já assinou precisa assinar de novo.</p>
          <div><button type="button" className="primario" disabled={ocupado} onClick={atualizarTermo}>Usar o termo novo</button></div>
        </section>
      )}
      <FormBolao b={b} salvar={salvar} textoBotao="Salvar mudanças" />
      <section className="painel linha">
        <div><h2>Encerrar a votação</h2><p className="suave">No prazo ela encerra sozinha. Antes disso, trava votos e pagamentos.</p></div>
        <div className="acoes"><a className="botao" href={`/boloes/${b.id}/documento`} target="_blank" rel="noopener">Ver prévia do documento</a>
          <button type="button" disabled={ocupado} onClick={encerrar}>Encerrar votação</button></div>
      </section>
      {arquivo}
    </>
  );
}
