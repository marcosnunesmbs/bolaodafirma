import { createServer } from 'node:http';
import nodemailer from 'nodemailer';
import { config, checkConfig } from './config.js';
import { createApp } from './app.js';

const erros = checkConfig();
if (erros.length) {
  console.error('Configuração incompleta:\n- ' + erros.join('\n- '));
  process.exit(1);
}

const mail = config.smtp && nodemailer.createTransport(config.smtp);
const sendCode = async (email, code) => {
  // sem SMTP (só fora de produção), o código aparece no terminal
  if (!mail) return console.log(`[dev] código de ${email}: ${code}`);
  await mail.sendMail({ from: config.from, to: email, subject: `Bolão da Firma: código ${code}`,
    text: `Seu código de acesso é ${code}. Ele vale por 10 minutos.` });
};

const server = createServer();
let front;
if (process.argv.includes('--dev')) {
  const vite = await import('vite');
  const dev = await vite.createServer({
    configLoader: 'native', // o padrão grava um arquivo temporário, que faria o node --watch reiniciar sem parar
    server: { middlewareMode: true, hmr: { server } }, appType: 'spa',
  });
  front = dev.middlewares;
}
server.on('request', createApp({ sendCode, front }));
server.listen(config.port, () => console.log(`Bolão em http://localhost:${config.port}`));
