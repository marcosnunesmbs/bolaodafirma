import { useRef, useState } from 'react';
import { api, dataBR, useAcao, useApp } from './api.js';
import { TIPOS, lerComprovante } from './comprovante.js';
import { Janela } from './ui.jsx';

/** Campo de arquivo escondido, aberto por `escolher()`; envia o arquivo para `rota` junto com `extra`. */
function useEnvio(rota, extra, aviso, recarregar) {
  const { avisar } = useApp();
  const [ocupado, executar] = useAcao();
  const campo = useRef();
  const enviar = (e) => {
    const arquivo = e.target.files[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (arquivo) executar(async () => {
      await api(rota, { ...extra, ...await lerComprovante(arquivo) });
      await recarregar();
      avisar(aviso);
    });
  };
  return { ocupado, executar, escolher: () => campo.current.click(),
    entrada: <input ref={campo} type="file" hidden accept={TIPOS.join()} aria-label="Arquivo do comprovante" onChange={enviar} /> };
}

const JanelaComprovante = ({ titulo, b, c, pasta = 'comprovantes', aoFechar, children }) => (
  <Janela titulo={titulo} aoFechar={aoFechar}>
    <p className="suave">{c.nome}, enviado em {dataBR(c.em)}. <a href={`/boloes/${b.id}/${pasta}/${c.id}`} target="_blank" rel="noopener">Abrir arquivo</a></p>
    {Array.from({ length: c.paginas }, (_, i) => (
      <img key={i} className="imagem-comprovante" src={`/boloes/${b.id}/${pasta}/${c.id}/${i}`} alt={`Página ${i + 1} do comprovante`} />))}
    {children && <div className="acoes fim">{children}</div>}
  </Janela>
);

/** Para o organizador: anexar, conferir (aprovar ou recusar), trocar ou remover o comprovante de uma pessoa. */
export function ComprovanteDaPessoa({ b, p, travado, recarregar, aberto, abrir }) {
  const { avisar, confirmar } = useApp();
  const rota = `/api/admin/boloes/${b.id}/comprovante`;
  const { ocupado, executar, escolher, entrada } = useEnvio(rota, { email: p.email }, 'Comprovante anexado.', recarregar);
  const c = p.comprovante;
  const quem = p.nome || p.email;
  if (!c && (travado || !p.pago)) return null;
  const pendente = c?.situacao === 'pendente';
  const remover = async () => {
    abrir(false);
    if (!await confirmar({ titulo: `Remover o comprovante de ${quem}?`, texto: 'O arquivo é apagado. O Pix continua como está.', acao: 'Remover', perigo: true })) return;
    executar(async () => { await api(rota, { email: p.email, remover: true }); await recarregar(); });
  };
  const avaliar = async (aprovar) => {
    abrir(false);
    if (!aprovar && !await confirmar({ titulo: `Recusar o comprovante de ${quem}?`, acao: 'Recusar', perigo: true,
      texto: 'O arquivo é apagado, e a pessoa vê que precisa enviar outro.' })) return;
    executar(async () => {
      try { await api(`${rota}/avaliar`, { id: c.id, aprovar }); }
      finally { await recarregar(); }
      avisar(aprovar ? 'Comprovante aprovado e Pix confirmado.' : 'Comprovante recusado.');
    });
  };
  return (
    <>
      {entrada}
      <button type="button" className={`texto comprovante${pendente && !travado ? ' conferir' : ''}`} disabled={ocupado} aria-label={`${!c ? 'Anexar' : pendente ? 'Conferir' : 'Ver'} comprovante de ${quem}`}
        onClick={() => (c ? abrir(true) : escolher())}>{ocupado ? 'Enviando' : !c ? 'Anexar comprovante' : pendente && !travado ? 'Conferir comprovante' : 'Ver comprovante'}</button>
      {aberto && c && (
        <JanelaComprovante titulo={`Comprovante de ${quem}`} b={b} c={c} aoFechar={() => abrir(false)}>
          {travado ? null : pendente ? <>
            <button type="button" className="perigo" disabled={ocupado} onClick={() => avaliar(false)}>Recusar</button>
            <button type="button" className="primario" disabled={ocupado} onClick={() => avaliar(true)}>{p.pago ? 'Aprovar' : 'Aprovar e confirmar Pix'}</button>
          </> : <>
            <button type="button" className="perigo" disabled={ocupado} onClick={remover}>Remover</button>
            {p.pago && <button type="button" disabled={ocupado} onClick={escolher}>Trocar</button>}
          </>}
        </JanelaComprovante>
      )}
    </>
  );
}

/** Para o participante: enviar, ver ou trocar o próprio. Depois de aprovado, ou se o organizador anexou, só dá para ver. */
export function MeuComprovante({ b, recarregar, principal }) {
  const { ocupado, escolher, entrada } = useEnvio(`/api/boloes/${b.id}/comprovante`, {}, 'Comprovante enviado. Agora o organizador confere.', recarregar);
  const [aberto, setAberto] = useState(false);
  const c = b.comprovante?.situacao === 'recusado' ? null : b.comprovante;
  return (
    <>
      {entrada}
      <button type="button" className={principal ? '' : 'link'} disabled={ocupado} onClick={() => (c ? setAberto(true) : escolher())}>
        {ocupado ? 'Enviando' : c ? 'Ver comprovante' : 'Enviar comprovante'}</button>
      {aberto && c && (
        <JanelaComprovante titulo="Seu comprovante" b={b} c={c} aoFechar={() => setAberto(false)}>
          {c.situacao === 'pendente' && <button type="button" disabled={ocupado} onClick={escolher}>Trocar arquivo</button>}
        </JanelaComprovante>
      )}
    </>
  );
}

/** Na aba "Resultado": o organizador anexa o comprovante da aposta, e todos do bolão abrem. */
export function ComprovanteDaAposta({ b, recarregar }) {
  const { eu, confirmar } = useApp();
  const rota = `/api/admin/boloes/${b.id}/bilhete`;
  const { ocupado, executar, escolher, entrada } = useEnvio(rota, {}, 'Comprovante da aposta anexado. Os participantes já podem abrir.', recarregar);
  const [aberto, setAberto] = useState(false);
  const c = b.bilhete;
  const edita = eu.admin && !b.arquivado;
  const remover = async () => {
    setAberto(false);
    if (!await confirmar({ titulo: 'Remover o comprovante da aposta?', texto: 'O arquivo é apagado, e os participantes deixam de ver.', acao: 'Remover', perigo: true })) return;
    executar(async () => { await api(rota, { remover: true }); await recarregar(); });
  };
  return (
    <section className="painel">
      <h2>Comprovante da aposta</h2>
      <p className="suave">{c ? `Anexado pelo organizador em ${dataBR(c.em)}.`
        : edita ? 'Depois de registrar a aposta, anexe a foto ou o PDF do comprovante. Todos os participantes do bolão vão poder abrir, e ele entra no documento final.'
          : 'O organizador ainda não anexou. Quando anexar, ele aparece aqui.'}</p>
      {(c || edita) && <div><button type="button" className={c ? '' : 'primario'} disabled={ocupado} onClick={() => (c ? setAberto(true) : escolher())}>
        {ocupado ? 'Enviando' : c ? 'Abrir comprovante da aposta' : 'Anexar comprovante da aposta'}</button></div>}
      {entrada}
      {aberto && c && (
        <JanelaComprovante titulo="Comprovante da aposta" b={b} c={c} pasta="bilhetes" aoFechar={() => setAberto(false)}>
          {edita && <>
            <button type="button" className="perigo" disabled={ocupado} onClick={remover}>Remover</button>
            <button type="button" disabled={ocupado} onClick={escolher}>Trocar</button>
          </>}
        </JanelaComprovante>
      )}
    </section>
  );
}
