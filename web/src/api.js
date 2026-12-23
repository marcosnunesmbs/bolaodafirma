import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export async function api(url, corpo) {
  const r = await fetch(url, corpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || 'Erro no servidor.'), { status: r.status, confirmar: j.confirmar });
  return j;
}

/** { eu, recarregarEu, avisar(texto, {erro, desfazer}), confirmar({...}), sair } */
export const Contexto = createContext(null);
export const useApp = () => useContext(Contexto);

/** Busca `url` e guarda o resultado; `recarregar` atualiza sem piscar a tela. */
export function useDados(url) {
  const { falhou } = useApp();
  const [estado, setEstado] = useState({});
  const vez = useRef(0);
  const recarregar = useCallback(async () => {
    const minha = ++vez.current;
    try {
      const dados = await api(url);
      if (minha === vez.current) setEstado({ url, dados });
    } catch (erro) {
      if (minha !== vez.current) return;
      if (erro.status === 401) falhou(erro);
      else setEstado((e) => (e.url === url && e.dados ? e : { url, erro }));
    }
  }, [url, falhou]);
  useEffect(() => {
    recarregar();
    return () => { vez.current++; };
  }, [recarregar]);
  return { ...(estado.url === url ? estado : {}), recarregar };
}

/** Roda uma ação por vez e mostra o erro, se houver. Devolve true se deu certo. */
export function useAcao() {
  const { falhou } = useApp();
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  const executar = async (fn) => {
    if (trava.current) return false;
    trava.current = true;
    setOcupado(true);
    try { await fn(); return true; }
    catch (e) { falhou(e); return false; }
    finally { trava.current = false; setOcupado(false); }
  };
  return [ocupado, executar];
}

const ouvir = (f) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
export const useRota = () => useSyncExternalStore(ouvir, () => location.hash).replace(/^#\/?/, '').split('/');
export const irPara = (rota) => { location.hash = `#/${rota}`; };

/** Copia um texto. Sem a API moderna (navegador antigo ou embutido em outro app), usa uma seleção temporária. */
export async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* tenta do outro jeito */ }
  const campo = Object.assign(document.createElement('textarea'), { value: texto, readOnly: true });
  campo.style.cssText = 'position:fixed;opacity:0';
  document.body.append(campo);
  campo.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { campo.remove(); }
}

export const dz = (n) => String(n).padStart(2, '0');
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const FUSO = { timeZone: 'America/Sao_Paulo' };
export const dataBR = (iso) => new Date(iso).toLocaleString('pt-BR', { ...FUSO, dateStyle: 'short', timeStyle: 'short' }).replace(', ', ' às ');
export const dataLonga = (iso) => new Date(iso).toLocaleString('pt-BR', { ...FUSO, weekday: 'long', day: 'numeric', month: 'long',
  year: 'numeric', hour: '2-digit', minute: '2-digit' });
// campos datetime-local sempre no horário de Brasília, seja qual for o fuso do aparelho
export const paraCampo = (iso) => (iso ? new Date(iso).toLocaleString('sv-SE', FUSO).slice(0, 16).replace(' ', 'T') : '');
export const deCampo = (v) => `${v}:00-03:00`;
