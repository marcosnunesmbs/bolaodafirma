import { useState } from 'react';
import { api, deCampo, irPara, paraCampo, useAcao, useApp, useDados } from './api.js';
import { centavos, cotaPara, pessoasDaCota, reais, textoCota } from './cota.js';
import { Campo, Carregando, Trevo } from './ui.jsx';

/** Parte do formulário que abre e fecha. Um campo com erro abre a parte em que está, para o navegador poder mostrá-lo. */
const Dobra = ({ titulo, resumo, aberta, children, ...resto }) => (
  <details className="painel dobra" open={aberta} onInvalidCapture={(e) => { e.currentTarget.open = true; }} {...resto}>
    <summary><h2>{titulo}</h2><small>{resumo}</small></summary>{children}
  </details>
);

/**
 * Formulário usado para criar e para editar. `children` entra antes do botão.
 * `selecionados` é quantas pessoas estão marcadas na criação: a divisão acompanha esse número até alguém digitar outro.
 */
export function FormBolao({ b = {}, salvar, textoBotao, selecionados, children }) {
  const { eu: { modalidades } } = useApp();
  const [ocupado, executar] = useAcao();
  const [f, setF] = useState(() => ({ nome: b.nome || '', concurso: b.concurso || '', modalidade: b.modalidade || 'mega',
    dezenas: b.dezenas || modalidades.mega.min, cotistas: b.id ? pessoasDaCota(b) : null, cota: null, prazo: paraCampo(b.prazo), sorteio: paraCampo(b.sorteio),
    organizador: b.organizador || '', pixChave: b.pix?.chave || '', pixNome: b.pix?.nome || '', pixBanco: b.pix?.banco || '' }));
  const temPix = Boolean(f.pixChave || f.pixNome || f.pixBanco);
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const mod = modalidades[f.modalidade];
  const valor = mod.precos[f.dezenas];
  const pessoas = f.cotistas ?? Math.max(1, selecionados || 1);
  const calculada = valor && pessoas >= 1 ? textoCota(cotaPara(valor, pessoas)) : '';
  // cota fixada à mão (ou salva com um valor diferente do calculado) vale até mudar loteria, dezenas ou pessoas
  const [intacto, setIntacto] = useState(Boolean(b.id));
  const cota = f.cota ?? (intacto ? b.cota : calculada);
  const recalcular = (mudanca) => { setIntacto(false); setF({ ...f, cota: null, ...mudanca }); };
  const total = (centavos(cota) || 0) * pessoas;
  const enviar = (e) => {
    e.preventDefault();
    executar(() => salvar({ ...f, cota, cotistas: Number(pessoas), dezenas: Number(f.dezenas),
      // sem mexer no campo, mantém o instante exato que já estava salvo
      prazo: f.prazo === paraCampo(b.prazo) ? b.prazo : deCampo(f.prazo), sorteio: deCampo(f.sorteio) }));
  };
  return (
    <form className="pilha" onSubmit={enviar}>
      <Dobra titulo="Bolão" resumo={mod.nome} aberta>
        <fieldset className="loterias"><legend className="oculto">Loteria</legend>
          {Object.entries(modalidades).map(([k, m]) => (
            <label key={k} data-loteria={k}><input type="radio" name="modalidade" checked={f.modalidade === k}
              onChange={() => recalcular({ modalidade: k, dezenas: m.min })} /><Trevo />{m.nome}</label>
          ))}
        </fieldset>
        <div className="campos">
          <Campo rotulo="Nome do bolão"><input required maxLength={80} placeholder="Bolão da família" {...campo('nome')} /></Campo>
          <Campo rotulo="Concurso"><input required maxLength={80} placeholder="Mega da Virada 2027" {...campo('concurso')} /></Campo>
          <Campo rotulo="Prazo da votação (Brasília)"><input type="datetime-local" required {...campo('prazo')} /></Campo>
          <Campo rotulo="Data e hora do sorteio (Brasília)"><input type="datetime-local" required {...campo('sorteio')} /></Campo>
          <Campo rotulo="Organizador (aparece no termo)"><input required maxLength={120} {...campo('organizador')} /></Campo>
        </div>
      </Dobra>
      <Dobra titulo="Bilhete e cota" resumo={`${f.dezenas || '?'} dezenas, R$ ${cota || '?'} por pessoa`} aberta={!b.id} data-loteria={f.modalidade}>
        <div className="campos">
          <Campo rotulo="Dezenas na aposta" dica={`De ${mod.min} a ${mod.ate}`}>
            <input type="number" required min={mod.min} max={mod.ate} value={f.dezenas} onChange={(e) => recalcular({ dezenas: e.target.value })} /></Campo>
          <Campo rotulo="Pessoas que vão dividir" dica={selecionados !== undefined && f.cotistas === null ? 'Acompanha quem você marcar abaixo.' : undefined}>
            <input type="number" required min={1} max={1000} value={pessoas} onChange={(e) => recalcular({ cotistas: e.target.value })} /></Campo>
          <Campo rotulo="Valor da cota (R$)" dica="Calculado sozinho">
            <input required inputMode="decimal" pattern="\d{1,6}(,\d{2})?" value={cota} onChange={(e) => setF({ ...f, cota: e.target.value })} /></Campo>
        </div>
        <p className="conta-cota" aria-live="polite">Bilhete de <strong>{valor ? reais(valor) : 'R$ ?'}</strong> para {pessoas || '?'} {Number(pessoas) === 1 ? 'pessoa' : 'pessoas'}:
          {' '}<strong>R$ {cota || '?'}</strong> cada.</p>
        {valor && total > 0 && total !== valor && <p className={total < valor ? 'nota' : 'suave pequeno'}>
          {total < valor ? `Com essa cota faltam ${reais(valor - total)} para pagar o bilhete.` : `Somando as cotas, sobram ${reais(total - valor)}.`}
          {cota !== calculada && calculada && <> <button type="button" className="link" onClick={() => recalcular({})}>Usar R$ {calculada}</button></>}</p>}
        <p className="suave pequeno">Aposta simples da {mod.nome}: {reais(mod.preco)}. Confira na Caixa se não mudou.</p>
      </Dobra>
      <Dobra titulo="Pix para receber as cotas" resumo={f.pixChave ? `${f.pixNome}, ${f.pixBanco}` : 'Não cadastrado'} aberta={!b.id}>
        <div className="campos">
          <Campo rotulo="Chave Pix" dica="Quem está no bolão vê esta chave"><input required={temPix} maxLength={80} autoComplete="off" {...campo('pixChave')} /></Campo>
          <Campo rotulo="Nome de quem recebe" dica="Como aparece no app do banco"><input required={temPix} maxLength={120} autoComplete="off" {...campo('pixNome')} /></Campo>
          <Campo rotulo="Banco"><input required={temPix} maxLength={60} autoComplete="off" {...campo('pixBanco')} /></Campo>
        </div>
      </Dobra>
      {children}
      <div><button className="primario grande" disabled={ocupado}>{textoBotao}</button></div>
    </form>
  );
}

export default function NovoBolao() {
  const { eu, avisar, recarregarEu } = useApp();
  const pessoas = useDados('/api/admin/pessoas');
  const ultimo = useDados(eu.boloes[0] ? `/api/boloes/${eu.boloes[0].id}` : '/api/eu');
  const [fora, setFora] = useState([]); // todos entram, menos quem for desmarcado
  if (!pessoas.dados || (!ultimo.dados && !ultimo.erro)) return <Carregando erro={pessoas.erro} tentar={pessoas.recarregar} />;
  const lista = pessoas.dados;
  return (
    <>
      <div className="topo"><h1>Novo bolão</h1></div>
      <FormBolao b={{ organizador: ultimo.dados?.organizador, pix: ultimo.dados?.pix }} selecionados={lista.length - fora.length} textoBotao="Criar bolão" salvar={async (dados) => {
        const { id } = await api('/api/admin/boloes', { ...dados, membros: lista.map((p) => p.email).filter((e) => !fora.includes(e)) });
        await recarregarEu();
        irPara(`bolao/${id}/participantes`);
        avisar('Bolão criado. Agora é só enviar o link do site ao grupo.');
      }}>
        <section className="painel">
          <h2>Quem participa ({lista.length - fora.length} de {lista.length})</h2>
          <div className="campos juntos">{lista.map((p) => (
            <label className="check" key={p.email}><input type="checkbox" checked={!fora.includes(p.email)}
              onChange={(e) => setFora(e.target.checked ? fora.filter((x) => x !== p.email) : [...fora, p.email])} />{p.nome || p.email}</label>
          ))}</div>
        </section>
      </FormBolao>
    </>
  );
}
