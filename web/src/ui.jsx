import { useEffect, useRef, useState } from 'react';
import { dz } from './api.js';

const TRACOS = {
  bilhete: 'M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3zM14 7v10',
  pessoas: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.4-3 2.6-5 5.5-5s5.1 2 5.5 5M16 5.3a3 3 0 0 1 0 5.4M17.5 14.3c1.8.7 2.8 2.4 3 4.7',
  mais: 'M12 5v14M5 12h14',
  sair: 'M14 5H6v14h8M10.5 12H20M17 8.5 20.5 12 17 15.5',
  certo: 'm5 12.5 4.5 4.5L19 7.5',
  voltar: 'M14.5 6 8.5 12l6 6',
  fechar: 'm6 6 12 12M18 6 6 18',
  dado: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
  limpar: 'm9 19-5-5 9.5-9.5 6 6L11 19zM9 19h11M8.5 9.5l6 6',
};
export const Icone = ({ nome, tam = 22 }) => (
  <svg className="icone" width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TRACOS[nome]} /></svg>
);

/** Trevo de quatro folhas, desenhado com quatro corações. */
export const Trevo = ({ className = '' }) => (
  <svg className={`trevo ${className}`} viewBox="-24 -24 48 48" fill="currentColor" aria-hidden="true">
    {[45, 135, 225, 315].map((g) => (
      <path key={g} transform={`rotate(${g})`} d="M0-1.5C-9-8-10.5-13-9-17c1.6-4 7-4.5 9-.5 2-4 7.4-3.5 9 .5 1.5 4 0 9-9 15.5z" />
    ))}
  </svg>
);

export const Selo = ({ tipo = '', children }) => <span className={`selo ${tipo}`}>{children}</span>;

export const Bolas = ({ nums }) => (
  <ul className="bolas">{nums.map((n) => <li key={n} className="bola">{dz(n)}</li>)}</ul>
);

export const Barra = ({ parte, total }) => (
  <div className="barra" aria-hidden="true"><i style={{ width: `${total ? (100 * parte) / total : 0}%` }} /></div>
);

export const Campo = ({ rotulo, dica, className = '', children }) => (
  <label className={`campo ${className}`}><span>{rotulo}</span>{children}{dica && <small>{dica}</small>}</label>
);

export function Carregando({ erro, tentar }) {
  if (erro) return (
    <div className="painel vazio"><h2>{erro.status === 404 ? 'Bolão não encontrado' : 'Não deu para carregar'}</h2>
      <p className="suave">{erro.status === 404 ? 'Ele pode ter sido excluído, ou você não está na lista.' : erro.message}</p>
      {erro.status === 404 ? <a className="botao" href="#/">Ver bolões</a> : <button onClick={tentar}>Tentar de novo</button>}</div>
  );
  return <div className="carregando" role="status"><Trevo /><span className="oculto">Carregando</span></div>;
}

/** Janela modal nativa. No celular vira uma folha que sobe do rodapé. */
export function Janela({ titulo, aoFechar, children }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="janela" aria-label={titulo} onCancel={(e) => { e.preventDefault(); aoFechar(); }}
      onMouseDown={(e) => { if (e.target === ref.current) aoFechar(); }}>
      <div className="janela-corpo">
        <header><h2>{titulo}</h2><button type="button" className="so-icone" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

const restante = (iso) => Math.max(0, Math.ceil((new Date(iso) - Date.now()) / 1000));
export function useRestante(iso) {
  const [s, setS] = useState(() => restante(iso));
  useEffect(() => {
    setS(restante(iso));
    const t = setInterval(() => setS(restante(iso)), 1000);
    return () => clearInterval(t);
  }, [iso]);
  return s;
}
