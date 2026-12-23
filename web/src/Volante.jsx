import { useState } from 'react';
import { api, copiarTexto, dataBR, dz, useAcao, useApp } from './api.js';
import { alternar, mesmasDezenas, novoVoto, rotuloSurpresinha, surpresinha } from './voto.js';
import { Campo, Icone, Janela, Selo, Trevo } from './ui.jsx';

// [colunas no computador, colunas no celular]: menos colunas na tela pequena, para o dedo acertar
const COLUNAS = { 25: [5, 5], 50: [10, 5], 60: [10, 6], 80: [10, 8] };

const Rabisco = ({ n, atraso }) => (
  <svg className="rabisco" viewBox="0 0 40 40" aria-hidden="true" style={{ rotate: `${((n * 37) % 24) - 12}deg`, animationDelay: `${atraso}ms` }}>
    <path pathLength="1" style={{ animationDelay: `${atraso}ms` }} d="M5 12 30 5 6 19 35 10 5 27 36 18 7 34 35 26 14 37 33 33" />
  </svg>
);

/** As barras mudam conforme as dezenas marcadas: cada voto tem o seu código. */
function CodigoBarras({ nums, max }) {
  const barras = Array.from({ length: max }, (_, i) => (nums.includes(i + 1) ? 3 : 1 + ((i * 7) % 3) * 0.5));
  let x = 0;
  return (
    <svg className="codigo-barras" viewBox={`0 0 ${barras.reduce((s, b) => s + b + 1.5, 0)} 20`} preserveAspectRatio="none" aria-hidden="true">
      {barras.map((b, i) => { const r = <rect key={i} x={x} width={b} height="20" />; x += b + 1.5; return r; })}
    </svg>
  );
}

const Guilhoche = () => (
  <svg className="guilhoche" viewBox="0 0 300 80" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor" strokeWidth=".7" aria-hidden="true">
    {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M0 ${40 + i * 3} C70 ${-50 + i * 9} 130 ${140 - i * 9} 200 ${30 + i * 2} S280 ${-20 + i * 8} 300 ${i * 6}`} />)}
  </svg>
);

/**
 * O bilhete. Sem `aoMarcar`, é só para ver. `auto` dá a ordem em que os riscos aparecem;
 * `fracas` são dezenas votadas que ficaram de fora, em cinza; `carimbo` é um texto curto, como "Simulação".
 */
export function Volante({ loteria, concurso, max, qtd, nums, auto = [], fracas = [], instrucao, carimbo, aoMarcar }) {
  const [cols, colsCel] = COLUNAS[max] || [10, 6];
  const cheio = nums.length >= qtd;
  return (
    <section className="volante" style={{ '--cols': cols, '--cols-cel': colsCel }} aria-label={`Volante da ${loteria}`}>
      <div className="papel">
        <header>
          <Guilhoche /><Trevo />
          <div><strong>{loteria}</strong><span>{concurso}</span></div>
        </header>
        <div className="instrucao"><p>{instrucao || (aoMarcar ? `Marque ${qtd} dezenas de 01 a ${max}` : `${nums.length} dezenas marcadas`)}</p>
          {carimbo && <span className="carimbo">{carimbo}</span>}</div>
        <div className="numeros" role="group" aria-label="Dezenas">
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
            const marcada = nums.includes(n);
            return (
              <button key={n} type="button" aria-pressed={marcada} disabled={!aoMarcar} className={marcada ? '' : fracas.includes(n) ? 'fraca' : cheio ? 'apagada' : ''}
                onClick={() => aoMarcar(n)}>
                {marcada && <Rabisco n={n} atraso={Math.max(0, auto.indexOf(n)) * 70} />}<span>{dz(n)}</span>
              </button>
            );
          })}
        </div>
        <footer><CodigoBarras nums={nums} max={max} /><span>Volante digital • Bolão da Firma</span></footer>
      </div>
    </section>
  );
}

/** Dados para pagar a cota. Some quando o organizador confirma o Pix. */
function Pagamento({ b }) {
  const { avisar } = useApp();
  const copiar = async () => {
    if (await copiarTexto(b.pix.chave)) avisar('Chave Pix copiada.');
    else avisar('Não deu para copiar. Selecione a chave e copie.', { erro: true });
  };
  return (
    <section className="painel pagamento">
      <div className="entre"><h2>Pague sua cota</h2><Selo tipo="falta">Pix não confirmado</Selo></div>
      {b.pix ? <>
        <p className="valor">R$ {b.cota}</p>
        <div className="chave-pix"><div><span>Chave Pix{b.pix.tipo && ` (${b.pix.tipo})`}</span><strong>{b.pix.chave}</strong></div>
          <button type="button" className="primario" onClick={copiar}>Copiar chave</button></div>
        <dl><div><dt>Quem recebe</dt><dd>{b.pix.nome}</dd></div><div><dt>Banco</dt><dd>{b.pix.banco}</dd></div></dl>
        <p>Antes de confirmar, veja no app do seu banco se o nome e o banco são esses. Depois, envie o comprovante para {b.organizador}.</p>
      </> : <p>A cota é de R$ {b.cota}. A chave Pix ainda não foi cadastrada: combine o pagamento com {b.organizador}.</p>}
      <p className="suave pequeno">Pague até {dataBR(b.prazo)}. Este aviso some quando o organizador confirmar o recebimento.</p>
    </section>
  );
}

/** Aba "Meu voto". O rascunho mora na tela do bolão, para não se perder ao trocar de aba. */
export function MeuVoto({ b, rascunho, setRascunho, recarregar }) {
  const { avisar } = useApp();
  const [ocupado, executar] = useAcao();
  const [assinando, setAssinando] = useState(false);
  const m = b.minha;
  const antes = b.anterior; // assinou um termo que mudou depois

  if (!b.participo) return (
    <section className="painel"><h2>Termo que os participantes assinam</h2><Termo itens={b.termo} />
      <p className="suave">Você organiza este bolão, mas não participa dele. Para votar, inclua seu e-mail em “Participantes e Pix”.</p></section>
  );
  if (b.encerrado) return m ? (
    <div className="votacao">
      <Volante loteria={b.loteria} concurso={b.concurso} max={b.max} qtd={b.dezenas} nums={m.dezenas} />
      <section className="painel resumo"><h2>Seu voto</h2><Marcadas nums={m.dezenas} qtd={b.dezenas} />
        <p className="suave">Assinado por {m.nome} em {dataBR(m.em)}.</p>
        <details><summary>Ver o termo assinado</summary><Termo itens={b.termo} /></details></section>
    </div>
  ) : <section className="painel vazio"><h2>{antes ? 'Você não assinou o termo atualizado' : 'Você não assinou este bolão'}</h2><p className="suave">A votação já encerrou{antes && ', e o voto do termo anterior não conta'}.</p></section>;

  const voto = rascunho || novoVoto((m || antes)?.dezenas);
  const faltam = b.dezenas - voto.nums.length;
  const mudou = !m || !mesmasDezenas(voto.nums, m.dezenas);

  const marcar = (n) => {
    const novo = alternar(voto, n, b.dezenas);
    if (novo === voto) avisar(`Você já marcou ${b.dezenas}. Desmarque uma para trocar.`);
    else setRascunho(novo);
  };
  const sortear = () => {
    const anterior = voto;
    setRascunho(surpresinha(voto, b.dezenas, b.max));
    // só avisa quando a surpresinha apagou algo escolhido à mão
    if (anterior.nums.length >= b.dezenas && !anterior.auto.length) avisar('Trocamos todas as dezenas.', { desfazer: () => setRascunho(anterior) });
  };
  const limpar = () => { setRascunho(novoVoto()); avisar('Volante limpo.', { desfazer: () => setRascunho(voto) }); };
  const assinar = (dados) => executar(async () => {
    await api(`/api/boloes/${b.id}/assinar`, { ...dados, dezenas: voto.nums, aceito: true, termo: b.termo });
    await recarregar();
    setRascunho(null);
    setAssinando(false);
    avisar(b.pago ? 'Voto assinado. Você pode mudar até o encerramento.' : 'Voto assinado. Agora falta pagar a cota.');
    if (!b.pago && !m) document.querySelector('.pagamento')?.scrollIntoView({ block: 'center' });
  });

  // quem já votou vê o pagamento primeiro; quem não votou, depois do volante
  const pagamento = !b.pago && <Pagamento b={b} />;
  return (<>
    {m && pagamento}
    {antes && (
      <section className="painel pagamento">
        <div className="entre"><h2>O termo mudou: assine de novo</h2><Selo tipo="falta">Voto sem validade</Selo></div>
        <p>Você assinou a versão anterior em {dataBR(antes.em)}. Seu voto só conta se você ler o termo atual e assinar de novo até {dataBR(b.prazo)}.
          {antes.dezenas.length > 0 && ' Suas dezenas continuam marcadas abaixo.'}{b.pago && ' Seu Pix continua confirmado.'}</p>
        {faltam > 0 ? <p className="suave">Antes, marque {b.dezenas} dezenas no volante.</p>
          : <div><button type="button" className="primario" disabled={ocupado} onClick={() => setAssinando(true)}>Ler o termo e assinar</button></div>}
      </section>
    )}
    <div className="votacao">
      <Volante loteria={b.loteria} concurso={b.concurso} max={b.max} qtd={b.dezenas} nums={voto.nums} auto={voto.auto} aoMarcar={marcar} />
      <section className="painel resumo">
        <div className="entre"><h2>Seu voto</h2>
          {voto.nums.length > 0 && <button type="button" className="texto" onClick={limpar}><Icone nome="limpar" tam={18} />Limpar</button>}</div>
        <p aria-live="polite"><Selo tipo={faltam ? 'falta' : 'ok'}>{voto.nums.length} de {b.dezenas} marcadas</Selo></p>
        <Marcadas nums={voto.nums} qtd={b.dezenas} />
        <div className="voto-acoes">
          <button type="button" onClick={sortear}><Icone nome="dado" />{rotuloSurpresinha(voto, b.dezenas)}</button>
          <button type="button" className="primario" disabled={faltam > 0 || !mudou || ocupado}
            onClick={() => (m ? assinar({ nome: m.nome, cpf: m.cpf }) : setAssinando(true))}>
            {faltam > 0 ? `Faltam ${faltam}` : !mudou ? 'Voto salvo' : m ? 'Salvar novo voto' : antes ? 'Assinar de novo' : 'Assinar e votar'}
          </button>
        </div>
        {m ? <p className="suave pequeno">Assinado por {m.nome} em {dataBR(m.em)}. Salvar um novo voto assina o termo de novo.{' '}
          <button type="button" className="link" disabled={faltam > 0} onClick={() => setAssinando(true)}>Ver termo e meus dados</button></p>
          : <p className="suave pequeno">Depois de marcar, você lê o termo e assina com nome e CPF.</p>}
        <p className="suave pequeno">Dá para mudar o voto até {dataBR(b.prazo)}.</p>
      </section>
      {assinando && <Assinatura b={b} nums={voto.nums} ocupado={ocupado} assinar={assinar} aoFechar={() => setAssinando(false)} />}
    </div>
    {!m && pagamento}
  </>);
}

const Termo = ({ itens }) => <ol className="termo">{itens.map((t) => <li key={t}>{t}</li>)}</ol>;

function Marcadas({ nums, qtd }) {
  const ordem = [...nums].sort((a, b) => a - b);
  return (
    <ul className="bolas" aria-label="Dezenas marcadas">
      {ordem.map((n) => <li key={n} className="bola">{dz(n)}</li>)}
      {Array.from({ length: qtd - ordem.length }, (_, i) => <li key={`v${i}`} className="bola vaga" aria-hidden="true" />)}
    </ul>
  );
}

function Assinatura({ b, nums, ocupado, assinar, aoFechar }) {
  const [nome, setNome] = useState((b.minha || b.anterior)?.nome || '');
  const [cpf, setCpf] = useState((b.minha || b.anterior)?.cpf || '');
  return (
    <Janela titulo="Leia e assine" aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); assinar({ nome, cpf }); }}>
        <Marcadas nums={nums} qtd={b.dezenas} />
        <Termo itens={b.termo} />
        <div className="campos">
          <Campo rotulo="Nome completo"><input required autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
          <Campo rotulo="CPF"><input required inputMode="numeric" autoComplete="off" value={cpf} onChange={(e) => setCpf(e.target.value)} /></Campo>
        </div>
        <label className="check"><input type="checkbox" required defaultChecked={Boolean(b.minha)} />Li e concordo com o termo</label>
        <button className="primario grande" disabled={ocupado}>{ocupado ? 'Assinando' : 'Assinar e votar'}</button>
      </form>
    </Janela>
  );
}
