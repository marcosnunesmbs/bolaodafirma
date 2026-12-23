const env = process.env;
const prod = env.NODE_ENV === 'production';
const lower = (s) => String(s || '').trim().toLowerCase();
const smtpPort = Number(env.SMTP_PORT || env.SMTP_PORTA || 587);
const smtpUser = env.SMTP_USER || env.SMTP_USUARIO;

export const config = {
  prod,
  port: Number(env.PORT || 3000),
  secret: env.SECRET_KEY || '',
  admin: lower(env.ADMIN_EMAIL),
  db: env.DB_PATH || 'data/bolao.db',
  smtp: env.SMTP_HOST
    ? { host: env.SMTP_HOST, port: smtpPort, secure: smtpPort === 465,
        auth: smtpUser ? { user: smtpUser, pass: env.SMTP_PASS || env.SMTP_SENHA } : undefined }
    : null,
  from: env.SMTP_FROM || smtpUser || 'bolao@localhost',
  // Variáveis da versão antiga (um bolão só). Lidas apenas na primeira subida, para importar o bolão existente.
  legacy: {
    participants: [...new Set(String(env.PARTICIPANTES || '').split(/[,;\s]+/).map(lower).filter(Boolean))],
    organizer: env.ORGANIZADOR_NOME || '',
    cota: env.VALOR_COTA || '63,00',
    deadline: env.PRAZO || '2026-12-28T18:00:00-03:00',
    tieSource: env.FONTE_DESEMPATE || '',
  },
};

export function checkConfig() {
  const erros = [];
  if (config.secret.length < 32) erros.push('SECRET_KEY precisa ter pelo menos 32 caracteres');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.admin)) erros.push('ADMIN_EMAIL está vazio ou inválido');
  if (prod && !config.smtp) erros.push('SMTP_HOST é obrigatório em produção');
  return erros;
}
