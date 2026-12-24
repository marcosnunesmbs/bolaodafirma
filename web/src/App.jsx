import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, Contexto, useRota } from './api.js';
import { Carregando, Icone, Janela } from './ui.jsx';
import Login from './Login.jsx';
import Boloes from './Boloes.jsx';
import Bolao from './Bolao.jsx';
import Pessoas from './Pessoas.jsx';
import NovoBolao from './FormBolao.jsx';

export default function App() {
  const [eu, setEu] = useState(); // undefined: carregando; null: precisa entrar
  const [erro, setErro] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [pergunta, setPergunta] = useState(null);
  const [rota = '', id, aba] = useRota();
  const tela = useRef();

  const avisar = useCallback((texto, opcoes = {}) => setAviso({ texto, ...opcoes }), []);
  const falhou = useCallback((e) => {
    if (e.status === 401) setEu(null);
    setAviso({ texto: e instanceof TypeError ? 'Sem conexão com o servidor. Tente de novo.' : e.message, erro: true });
  }, []);
  const recarregarEu = useCallback(async () => {
    try { setEu(await api('/api/eu')); setErro(null); }
    catch (e) { if (e.status === 401) setEu(null); else setErro(e); }
  }, []);
  /** Abre uma confirmação e resolve com true ou false. */
  const confirmar = useCallback((p) => new Promise((ok) => setPergunta({ ...p, ok })), []);
  const responder = (r) => { pergunta.ok(r); setPergunta(null); };
  const [saindo, setSaindo] = useState(false); // janela que pergunta de onde sair
  const sair = async (todos) => {
    setSaindo(false);
    try {
      await api(todos ? '/api/sair/todos' : '/api/sair', {});
      location.hash = '#/';
      setEu(null);
      if (todos) avisar('Você saiu de todos os aparelhos.');
    } catch (e) { falhou(e); }
  };

  useEffect(() => { recarregarEu(); }, [recarregarEu, rota]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.erro || aviso.desfazer ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [aviso]);
  useEffect(() => { scrollTo(0, 0); tela.current?.focus({ preventScroll: true }); }, [rota, id]);

  const contexto = useMemo(() => ({ eu, recarregarEu, avisar, falhou, confirmar }), [eu, recarregarEu, avisar, falhou, confirmar]);

  let conteudo;
  if (eu === undefined) conteudo = <Carregando erro={erro} tentar={recarregarEu} />;
  else if (eu === null) conteudo = <Login aoEntrar={recarregarEu} />;
  else {
    const Tela = rota === 'bolao' ? Bolao : rota === 'participantes' && eu.admin ? Pessoas : rota === 'novo' && eu.admin ? NovoBolao : Boloes;
    conteudo = (
      <div className="app">
        <Menu eu={eu} rota={rota} sair={() => setSaindo(true)} />
        <main id="tela" ref={tela} tabIndex={-1}><Tela key={id} id={id} aba={aba} /></main>
      </div>
    );
  }
  return (
    <Contexto.Provider value={contexto}>
      {conteudo}
      <div className="avisos" role="status" aria-live="polite">
        {aviso && <div className={aviso.erro ? 'aviso erro' : 'aviso'}>{aviso.texto}
          {aviso.desfazer && <button onClick={() => { aviso.desfazer(); setAviso(null); }}>Desfazer</button>}</div>}
      </div>
      {saindo && (
        <Janela titulo="Sair" aoFechar={() => setSaindo(false)}>
          <p>Se você entrou em outro celular ou computador, dá para encerrar o acesso em todos de uma vez. Para voltar, é só pedir um novo código.</p>
          <div className="acoes fim">
            <button onClick={() => sair(true)}>Sair de todos os aparelhos</button>
            <button className="primario" onClick={() => sair(false)}>Sair deste aparelho</button>
          </div>
        </Janela>
      )}
      {pergunta && (
        <Janela titulo={pergunta.titulo} aoFechar={() => responder(false)}>
          <p>{pergunta.texto}</p>
          <div className="acoes fim">
            <button onClick={() => responder(false)}>Cancelar</button>
            <button className={pergunta.perigo ? 'primario perigo' : 'primario'} onClick={() => responder(true)}>{pergunta.acao}</button>
          </div>
        </Janela>
      )}
    </Contexto.Provider>
  );
}

/** Coluna lateral no computador; no celular, barra no topo e menu fixo no rodapé. */
function Menu({ eu, rota, sair }) {
  const itens = [['', 'Bolões', 'bilhete'], eu.admin && ['participantes', 'Participantes', 'pessoas'], eu.admin && ['novo', 'Novo bolão', 'mais']].filter(Boolean);
  const ativo = rota === 'bolao' ? '' : rota;
  return (
    <header className="menu">
      <a className="marca" href="#/"><img src="/icon.svg" alt="" width="34" height="34" />Bolão da Firma</a>
      {itens.length > 1 && (
        <nav className="menu-itens" aria-label="Menu principal">
          {itens.map(([r, nome, icone]) => (
            <a key={r} href={`#/${r}`} aria-current={r === ativo ? 'page' : undefined}><Icone nome={icone} />{nome}</a>
          ))}
        </nav>
      )}
      <div className="conta">
        <span title={eu.email}>{eu.email}</span>
        <button onClick={sair}><Icone nome="sair" tam={20} />Sair</button>
      </div>
    </header>
  );
}
