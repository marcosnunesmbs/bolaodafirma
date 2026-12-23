import { useState } from 'react';
import { api, useAcao } from './api.js';
import { Campo } from './ui.jsx';
import { Volante } from './Volante.jsx';

const EXEMPLO = [4, 12, 19, 23, 37, 45, 58];

export default function Login({ aoEntrar }) {
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [ocupado, executar] = useAcao();
  const pedir = (e) => { e.preventDefault(); executar(async () => { await api('/api/codigo', { email }); setCodigo(''); setEnviado(true); }); };
  const entrar = (e) => { e.preventDefault(); executar(async () => { await api('/api/entrar', { email, codigo }); await aoEntrar(); }); };
  return (
    <div className="login">
      <div className="login-arte" data-loteria="mega">
        <p>Todo mundo vota.<br />As mais votadas jogam.</p>
        <div className="login-volante" aria-hidden="true" inert>
          <Volante loteria="Mega-Sena" concurso="Bolão da Firma" max={60} qtd={7} nums={EXEMPLO} />
        </div>
      </div>
      <main className="login-form">
        <img src="/icon.svg" alt="" width="52" height="52" />
        <h1>Bolão da Firma</h1>
        {!enviado ? (
          <form onSubmit={pedir}>
            <p className="suave">Entre com o e-mail que o organizador cadastrou. Enviamos um código para você, sem senha.</p>
            <Campo rotulo="Seu e-mail">
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
            </Campo>
            <button className="primario grande" disabled={ocupado}>{ocupado ? 'Enviando' : 'Receber código'}</button>
          </form>
        ) : (
          <form onSubmit={entrar}>
            <p className="suave">Se <strong>{email}</strong> estiver cadastrado, o código chega em instantes. Ele vale por 10 minutos.</p>
            <Campo rotulo="Código de 6 dígitos">
              <input className="codigo" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoFocus autoComplete="one-time-code"
                value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} />
            </Campo>
            <button className="primario grande" disabled={ocupado}>{ocupado ? 'Entrando' : 'Entrar'}</button>
            <button type="button" className="texto" onClick={() => setEnviado(false)}>Usar outro e-mail</button>
          </form>
        )}
      </main>
    </div>
  );
}
