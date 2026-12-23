import { useState } from 'react';
import { api, plural, useAcao, useApp, useDados } from './api.js';
import { Campo, Carregando, Janela, Selo } from './ui.jsx';

/** Cada linha: "email", "Nome, email" ou "Nome <email>"; uma linha só de e-mails aceita vários. */
function lerLinha(linha) {
  const emails = linha.match(/[^\s,;<>"]+@[^\s,;<>"]+/g) || [];
  if (!emails.length) throw new Error(`Não achei um e-mail em: ${linha}`);
  if (emails.length > 1) return emails.map((email) => ({ email }));
  return [{ email: emails[0], nome: linha.replace(emails[0], '').replace(/[,;<>"\t]/g, ' ').trim() }];
}

export default function Pessoas() {
  const { avisar, confirmar } = useApp();
  const { dados: pessoas, erro, recarregar } = useDados('/api/admin/pessoas');
  const [ocupado, executar] = useAcao();
  const [modo, setModo] = useState('uma');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [varias, setVarias] = useState('');
  const [editando, setEditando] = useState(null);
  if (!pessoas) return <Carregando erro={erro} tentar={recarregar} />;

  const cadastrar = (e) => {
    e.preventDefault();
    executar(async () => {
      const lista = modo === 'uma' ? [{ nome, email }] : varias.split('\n').filter((l) => l.trim()).flatMap(lerLinha);
      await api('/api/admin/pessoas', { pessoas: lista });
      await recarregar();
      setNome(''); setEmail(''); setVarias('');
      avisar(plural(lista.length, 'pessoa cadastrada', 'pessoas cadastradas') + '.');
    });
  };
  const remover = async (p) => {
    if (!await confirmar({ titulo: `Remover ${p.nome || p.email}?`, texto: 'A pessoa não vai mais conseguir entrar no site.', acao: 'Remover', perigo: true })) return;
    executar(async () => { await api('/api/admin/pessoas/remover', { email: p.email }); await recarregar(); });
  };
  const renomear = (e) => {
    e.preventDefault();
    executar(async () => { await api('/api/admin/pessoas', { pessoas: [editando] }); await recarregar(); setEditando(null); });
  };
  return (
    <>
      <div className="topo"><div><h1>Participantes</h1><p className="suave">Só entra no site quem está cadastrado aqui. Depois, inclua a pessoa em cada bolão.</p></div></div>
      <div className="pilha">
        <form className="painel" onSubmit={cadastrar}>
          <div className="alternador" role="group" aria-label="Forma de cadastro">
            <button type="button" aria-pressed={modo === 'uma'} onClick={() => setModo('uma')}>Uma pessoa</button>
            <button type="button" aria-pressed={modo === 'varias'} onClick={() => setModo('varias')}>Várias de uma vez</button>
          </div>
          {modo === 'uma' ? (
            <div className="campos">
              <Campo rotulo="Nome (opcional)"><input autoComplete="off" maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
              <Campo rotulo="E-mail"><input type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>
            </div>
          ) : (
            <Campo rotulo="Uma pessoa por linha" dica="Só o e-mail, ou nome e e-mail.">
              <textarea rows={6} required placeholder={'ana@exemplo.com\nBeto Lima, beto@exemplo.com'} value={varias} onChange={(e) => setVarias(e.target.value)} /></Campo>
          )}
          <button className="primario" disabled={ocupado}>{modo === 'uma' ? 'Cadastrar' : 'Cadastrar todas'}</button>
        </form>
        <section className="painel">
          <h2>Cadastrados ({pessoas.length})</h2>
          <ul className="lista">{pessoas.map((p) => (
            <li key={p.email}>
              <div className="pessoa"><strong>{p.nome || p.email}</strong>{p.nome && <span>{p.email}</span>}</div>
              {p.admin && <Selo tipo="ok">Organizador</Selo>}<Selo>{plural(p.boloes, 'bolão', 'bolões')}</Selo>
              <button type="button" className="texto" aria-label={`Editar nome de ${p.email}`} onClick={() => setEditando({ email: p.email, nome: p.nome })}>Editar nome</button>
              {!p.admin && <button type="button" className="texto perigo" aria-label={`Remover ${p.email}`} onClick={() => remover(p)}>Remover</button>}
            </li>
          ))}</ul>
        </section>
      </div>
      {editando && (
        <Janela titulo="Editar nome" aoFechar={() => setEditando(null)}>
          <form className="pilha" onSubmit={renomear}>
            <Campo rotulo={`Nome de ${editando.email}`}><input required autoFocus maxLength={120} value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} /></Campo>
            <button className="primario" disabled={ocupado}>Salvar nome</button>
          </form>
        </Janela>
      )}
    </>
  );
}
