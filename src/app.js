import express from 'express';
import { randomBytes, randomInt, createCipheriv, createDecipheriv, createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { openDB } from './db.js';
import { sha256, validCPF, validNumbers, result, termOf, termHashOf, MODALIDADES, FONTE_PADRAO, precoAposta,
  acerto, chavePix, sementeDe, tipoArquivo, VERSAO_TERMO } from './rules.js';
import { documentHTML } from './document.js';

const validEmail = (e) => e.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(e);
// o que a tela precisa para montar o formulário: precos[dezenas] = valor do bilhete em centavos
const LOTERIAS = Object.fromEntries(Object.entries(MODALIDADES).map(([k, m]) => [k, { ...m,
  precos: Object.fromEntries(Array.from({ length: m.ate - m.min + 1 }, (_, i) => [m.min + i, precoAposta(k, m.min + i)])) }]));
const text = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
// arquivos de /assets têm hash no nome, então podem ficar em cache para sempre
const builtFront = express.static(DIST, { setHeaders: (res, path) => {
  if (/[\\/]assets[\\/]/.test(path)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
} });

/** `front` serve a interface: por padrão o build em dist/; em desenvolvimento, o Vite. */
export function createApp({ sendCode, now = () => new Date(), front = builtFront }) {
  const db = openDB(now);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const log = (email, action, detail = '') => run('INSERT INTO log VALUES(?,?,?,?)', now().toISOString(), email, action, detail);
  const transaction = (fn) => {
    db.exec('BEGIN');
    try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const hmac = (s) => createHmac('sha256', config.secret).update(s).digest('hex');

  // CPF e comprovantes cifrados em repouso
  const key = Buffer.from(sha256('cpf:' + config.secret), 'hex');
  const seal = (data) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const sealed = Buffer.concat([c.update(data), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), sealed]);
  };
  const unseal = (b) => {
    const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]);
  };
  const encrypt = (t) => seal(Buffer.from(t, 'utf8')).toString('base64');
  const decrypt = (s) => unseal(Buffer.from(s, 'base64')).toString('utf8');

  // Pode entrar quem o organizador cadastrou (e o próprio organizador, definido no .env)
  const allowed = (email) => email === config.admin || Boolean(get('SELECT 1 FROM pessoas WHERE email=?', email));

  // Regras de um bolão. Só valem assinaturas do termo atual, de quem ainda está no bolão.
  const closed = (b) => Boolean(b.encerrado_em) || now() >= new Date(b.prazo);
  const signatures = (b) => all(`SELECT a.*, m.pago FROM assinaturas a JOIN membros m ON m.bolao=a.bolao AND m.email=a.email
    WHERE a.bolao=? AND a.term_hash=? ORDER BY a.signed_at`, b.id, termHashOf(b));
  // Assinaturas de um termo anterior: não valem, mas servem para pedir a nova assinatura com o voto já marcado.
  const outdated = (b) => all(`SELECT a.* FROM assinaturas a JOIN membros m ON m.bolao=a.bolao AND m.email=a.email
    WHERE a.bolao=? AND a.term_hash<>?`, b.id, termHashOf(b));
  // Código da assinatura: gravado no log na hora de assinar, para comparar depois com o que está no banco.
  const signatureText = (s) => `${s.name}|${s.numbers}|${s.term_hash}`;
  const audit = (b, s) => {
    const code = sha256(signatureText(s));
    const signed = all("SELECT at, detail FROM log WHERE email=? AND action='assinou' AND detail LIKE ? ORDER BY rowid", s.email, `bolao=${b.id} %`);
    const login = get("SELECT at, detail ip FROM log WHERE email=? AND action='entrou' AND at<=? ORDER BY rowid DESC LIMIT 1", s.email, s.signed_at);
    return { code, text: signatureText(s), times: signed.length, matches: signed.length ? signed.at(-1).detail === `bolao=${b.id} ${code}` : null,
      login, agent: s.agent };
  };
  const currentResult = (b) => result(signatures(b).filter((s) => s.pago).map((s) => JSON.parse(s.numbers)),
    b.semente, b.dezenas, MODALIDADES[b.modalidade].max);

  // Se faltou ou sobrou dinheiro do bilhete: a versão 1 do termo não combina dividir a diferença ou a sobra
  const settlement = (b, preview = false) => ((preview || closed(b)) && b.versao >= 2 ? acerto(b, signatures(b).filter((s) => s.pago).length) : null);

  // Dezenas votadas, da mais para a menos votada. Com a votação aberta é uma prévia com todos que assinaram;
  // depois do encerramento, só os votos com Pix confirmado, como no resultado oficial.
  const ranking = (b) => {
    const isClosed = closed(b);
    const sigs = signatures(b);
    const counted = isClosed ? sigs.filter((s) => s.pago) : sigs;
    const r = result(counted.map((s) => JSON.parse(s.numbers)), b.semente, b.dezenas, MODALIDADES[b.modalidade].max);
    const dezenas = r.tally.filter((t) => t.votos)
      .map((t, i) => ({ ...t, entra: r.escolhidos ? r.escolhidos.includes(t.n) : i < b.dezenas }))
      .sort((x, y) => y.votos - x.votos || y.entra - x.entra || x.n - y.n);
    return { dezenas, votantes: counted.length, semPix: sigs.filter((s) => !s.pago).length, empate: r.escolhidos ? [] : r.empate };
  };

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // o comprovante é grande: a rota dele lê o corpo só depois de conferir quem envia
  const smallJson = express.json({ limit: '100kb' });
  app.use((req, res, next) => (/^\/api\/(admin\/)?boloes\/\d+\/(comprovante|bilhete)\/?$/i.test(req.path) ? next() : smallJson(req, res, next)));
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store' });
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ erro: 'Envie JSON.' });
    next();
  });

  // limite simples de pedidos de código por IP
  const hits = new Map();
  const limited = (ip) => {
    const t = now().getTime();
    const list = (hits.get(ip) || []).filter((x) => t - x < 600_000);
    list.push(t);
    hits.set(ip, list);
    return list.length > 60;
  };

  app.post('/api/codigo', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (limited(req.ip)) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 10 minutos.' });
    // resposta igual para e-mail autorizado ou não
    res.json({ ok: true });
    if (!allowed(email)) return;
    const t = now().getTime();
    const prev = get('SELECT sent FROM codes WHERE email=?', email);
    if (prev && t - prev.sent < 60_000) return;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    run('INSERT OR REPLACE INTO codes VALUES(?,?,?,0,?)', email, hmac(email + code), t + 600_000, t);
    try { await sendCode(email, code); }
    catch (e) { console.error('Falha ao enviar e-mail:', e.message); run('DELETE FROM codes WHERE email=?', email); }
  });

  app.post('/api/entrar', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.codigo || '').trim();
    const row = get('SELECT * FROM codes WHERE email=?', email);
    if (!row || row.expires < now().getTime() || row.tries >= 5 || row.hash !== hmac(email + code)) {
      if (row) run('UPDATE codes SET tries=tries+1 WHERE email=?', email);
      return res.status(401).json({ erro: 'Código inválido ou vencido.' });
    }
    run('DELETE FROM codes WHERE email=?', email);
    const token = randomBytes(32).toString('hex');
    run('INSERT INTO sessions VALUES(?,?,?)', sha256(token), email, now().getTime() + 12 * 3600_000);
    log(email, 'entrou', req.ip);
    res.cookie('s', token, { httpOnly: true, sameSite: 'strict', secure: config.prod, maxAge: 12 * 3600_000 });
    res.json({ ok: true });
  });

  const tokenOf = (req) => /(?:^|;\s*)s=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  const auth = (req, res, next) => {
    const token = tokenOf(req);
    const s = token && get('SELECT * FROM sessions WHERE token=?', sha256(token));
    if (!s || s.expires < now().getTime() || !allowed(s.email))
      return res.status(401).json({ erro: 'Entre novamente.' });
    req.email = s.email;
    req.isAdmin = s.email === config.admin;
    next();
  };
  const adminOnly = (req, res, next) => (req.isAdmin ? next() : res.status(403).json({ erro: 'Só o organizador.' }));

  app.post('/api/sair', (req, res) => {
    const token = tokenOf(req);
    if (token) run('DELETE FROM sessions WHERE token=?', sha256(token));
    res.clearCookie('s');
    res.json({ ok: true });
  });

  // encerra todas as sessões da própria pessoa, inclusive esta
  app.post('/api/sair/todos', auth, (req, res) => {
    run('DELETE FROM sessions WHERE email=?', req.email);
    log(req.email, 'saiu de todos', req.ip);
    res.clearCookie('s');
    res.json({ ok: true });
  });

  const pixOf = (b) => (b.pix_chave ? { chave: b.pix_chave, tipo: chavePix(b.pix_chave)?.tipo, nome: b.pix_nome, banco: b.pix_banco } : null);

  const summary = (b, email) => {
    const sigs = signatures(b);
    const m = get('SELECT * FROM membros WHERE bolao=? AND email=?', b.id, email);
    return {
      id: b.id, nome: b.nome, concurso: b.concurso, modalidade: b.modalidade, loteria: MODALIDADES[b.modalidade].nome,
      max: MODALIDADES[b.modalidade].max, dezenas: b.dezenas, cota: b.cota, valor: b.valor, cotistas: b.cotistas, prazo: b.prazo, sorteio: b.sorteio, encerrado: closed(b), arquivado: Boolean(b.arquivado_em),
      total: get('SELECT count(*) n FROM membros WHERE bolao=?', b.id).n, assinaram: sigs.length,
      participo: Boolean(m), pago: Boolean(m?.pago), assinei: sigs.some((s) => s.email === email),
      reassinar: outdated(b).some((s) => s.email === email),
      emAnalise: Boolean(get("SELECT 1 FROM comprovantes WHERE bolao=? AND email=? AND situacao='pendente'", b.id, email)),
      paraAprovar: email === config.admin ? get("SELECT count(*) n FROM comprovantes WHERE bolao=? AND situacao='pendente'", b.id).n : undefined,
      bilhete: get('SELECT id, nome, em, paginas FROM bilhetes WHERE bolao=?', b.id) || null,
      versao: b.versao, termoAntigo: b.versao < VERSAO_TERMO,
    };
  };

  // Carrega o bolão da URL. Quem não participa (nem organiza) recebe 404, sem saber que ele existe.
  // Arquivado, ele some para os participantes e fica só para leitura para o organizador.
  const loadPool = (req, res, next) => {
    const b = /^\d{1,9}$/.test(req.params.id) && get('SELECT * FROM boloes WHERE id=?', Number(req.params.id));
    if (!b || !(req.isAdmin || (!b.arquivado_em && get('SELECT 1 FROM membros WHERE bolao=? AND email=?', b.id, req.email))))
      return res.status(404).json({ erro: 'Bolão não encontrado.' });
    if (b.arquivado_em && req.method === 'POST' && !/\/(arquivar|excluir)$/.test(req.path))
      return res.status(409).json({ erro: 'Este bolão está arquivado. Desarquive para mudar algo.' });
    req.bolao = b;
    next();
  };
  const openOnly = (req, res, next) =>
    (closed(req.bolao) ? res.status(409).json({ erro: 'A votação já encerrou: este bolão está travado.' }) : next());

  app.get('/api/eu', auth, (req, res) => {
    const pools = req.isAdmin ? all('SELECT * FROM boloes ORDER BY id DESC')
      : all('SELECT b.* FROM boloes b JOIN membros m ON m.bolao=b.id WHERE m.email=? AND b.arquivado_em IS NULL ORDER BY b.id DESC', req.email);
    res.json({ email: req.email, admin: req.isAdmin, boloes: pools.map((b) => summary(b, req.email)),
      modalidades: req.isAdmin ? LOTERIAS : undefined });
  });

  app.get('/api/boloes/:id', auth, loadPool, (req, res) => {
    const b = req.bolao;
    const sigs = signatures(b);
    const mine = sigs.find((s) => s.email === req.email);
    const r = closed(b) ? currentResult(b) : null;
    const old = outdated(b);
    const before = old.find((s) => s.email === req.email);
    const receipts = req.isAdmin ? all("SELECT id, email, nome, tipo, em, paginas, situacao FROM comprovantes WHERE bolao=? AND situacao<>'recusado'", b.id) : [];
    const oldNumbers = before && JSON.parse(before.numbers);
    res.json({
      ...summary(b, req.email), termo: termOf(b), votos: ranking(b), acerto: settlement(b),
      minha: mine ? { nome: mine.name, cpf: decrypt(mine.cpf), dezenas: JSON.parse(mine.numbers), em: mine.signed_at } : null,
      // as dezenas só voltam marcadas se ainda servirem para este bolão
      anterior: before ? { nome: before.name, cpf: decrypt(before.cpf), em: before.signed_at,
        dezenas: validNumbers(oldNumbers, b.dezenas, MODALIDADES[b.modalidade].max) ? oldNumbers : [] } : null,
      resultado: r && { escolhidos: r.escolhidos, empate: r.empate, semente: b.semente },
      organizador: b.organizador,
      comprovante: get('SELECT id, nome, em, paginas, situacao FROM comprovantes WHERE bolao=? AND email=?', b.id, req.email) || null,
      pix: pixOf(b),
      fonte: req.isAdmin ? b.fonte : undefined,
      lista: req.isAdmin ? all(`SELECT p.email, p.nome, m.email IS NOT NULL participa, m.pago FROM pessoas p
        LEFT JOIN membros m ON m.email=p.email AND m.bolao=? ORDER BY p.nome='', p.nome COLLATE NOCASE, p.email`, b.id)
        .map((p) => ({ email: p.email, nome: p.nome, participa: Boolean(p.participa), pago: Boolean(p.pago),
          assinou: sigs.some((s) => s.email === p.email), reassinar: old.some((s) => s.email === p.email),
          dezenas: JSON.parse(sigs.find((s) => s.email === p.email)?.numbers ?? '[]'),
          comprovante: receipts.find((c) => c.email === p.email) })) : undefined,
    });
  });

  app.post('/api/boloes/:id/assinar', auth, loadPool, openOnly, (req, res) => {
    const b = req.bolao;
    if (!get('SELECT 1 FROM membros WHERE bolao=? AND email=?', b.id, req.email))
      return res.status(403).json({ erro: 'Você não está na lista deste bolão.' });
    const name = text(req.body?.nome);
    const cpf = String(req.body?.cpf || '').replace(/\D/g, '');
    const numbers = req.body?.dezenas;
    if (name.length < 5 || name.length > 120 || !name.includes(' ')) return res.status(400).json({ erro: 'Informe o nome completo.' });
    if (!validCPF(cpf)) return res.status(400).json({ erro: 'CPF inválido.' });
    if (!validNumbers(numbers, b.dezenas, MODALIDADES[b.modalidade].max))
      return res.status(400).json({ erro: `Escolha exatamente ${b.dezenas} dezenas.` });
    if (req.body?.aceito !== true) return res.status(400).json({ erro: 'Marque que leu e concorda com o termo.' });
    // o termo pode ter mudado com a página aberta: só vale assinar o texto que a pessoa viu
    if (JSON.stringify(req.body?.termo) !== JSON.stringify(termOf(b)))
      return res.status(409).json({ erro: 'O termo mudou. Recarregue a página, leia de novo e assine.' });
    if (signatures(b).some((s) => s.email !== req.email && decrypt(s.cpf) === cpf))
      return res.status(409).json({ erro: 'Este CPF já foi usado por outro participante.' });
    const sorted = JSON.stringify([...numbers].sort((a, b) => a - b));
    run('INSERT OR REPLACE INTO assinaturas VALUES(?,?,?,?,?,?,?,?,?)', b.id, req.email, name, encrypt(cpf), sorted,
      now().toISOString(), req.ip, String(req.headers['user-agent'] || '').slice(0, 300), termHashOf(b));
    log(req.email, 'assinou', `bolao=${b.id} ${sha256(signatureText({ name, numbers: sorted, term_hash: termHashOf(b) }))}`);
    res.json({ ok: true });
  });

  // ---- Organizador: cadastro de pessoas ----
  const admin = [auth, adminOnly];

  app.get('/api/admin/pessoas', admin, (req, res) => {
    res.json(all(`SELECT p.email, p.nome, (SELECT count(*) FROM membros m WHERE m.email=p.email) boloes
      FROM pessoas p ORDER BY p.nome='', p.nome COLLATE NOCASE, p.email`)
      .map((p) => ({ ...p, admin: p.email === config.admin })));
  });

  // aceita vários de uma vez; e-mail repetido só atualiza o nome
  app.post('/api/admin/pessoas', admin, (req, res) => {
    const list = Array.isArray(req.body?.pessoas) ? req.body.pessoas : [];
    const people = list.map((p) => ({ email: text(p?.email).toLowerCase(), nome: text(p?.nome).slice(0, 120) }));
    if (!people.length) return res.status(400).json({ erro: 'Informe pelo menos um e-mail.' });
    const bad = people.filter((p) => !validEmail(p.email)).map((p) => p.email || '(vazio)');
    if (bad.length) return res.status(400).json({ erro: `E-mail inválido: ${bad.slice(0, 5).join(', ')}` });
    transaction(() => {
      for (const p of people) {
        run(`INSERT INTO pessoas VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET nome=excluded.nome WHERE excluded.nome<>''`,
          p.email, p.nome, now().toISOString());
        log(req.email, 'cadastrou', p.email);
      }
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/pessoas/remover', admin, (req, res) => {
    const email = String(req.body?.email || '');
    if (email === config.admin) return res.status(409).json({ erro: 'O organizador não pode ser removido.' });
    const pools = all('SELECT b.nome FROM boloes b JOIN membros m ON m.bolao=b.id WHERE m.email=?', email);
    if (pools.length)
      return res.status(409).json({ erro: `Esta pessoa está em: ${pools.map((b) => b.nome).join(', ')}. Tire do bolão antes de remover.` });
    transaction(() => {
      run('DELETE FROM pessoas WHERE email=?', email);
      run('DELETE FROM sessions WHERE email=?', email);
      run('DELETE FROM codes WHERE email=?', email);
      log(req.email, 'removeu', email);
    });
    res.json({ ok: true });
  });

  // ---- Organizador: bolões ----
  const readPool = (body) => {
    const mod = Object.hasOwn(MODALIDADES, String(body?.modalidade)) ? MODALIDADES[body.modalidade] : null;
    const p = { nome: text(body?.nome), concurso: text(body?.concurso), modalidade: body?.modalidade, dezenas: Number(body?.dezenas),
      cota: text(body?.cota), cotistas: Number(body?.cotistas), organizador: text(body?.organizador) };
    const prazo = new Date(String(body?.prazo || ''));
    if (/^\d{1,6}$/.test(p.cota)) p.cota += ',00';
    if (!p.nome || p.nome.length > 80) return { erro: 'Dê um nome ao bolão (até 80 letras).' };
    if (!p.concurso || p.concurso.length > 80) return { erro: 'Informe o concurso, por exemplo "Mega da Virada 2027".' };
    if (!mod) return { erro: 'Escolha a loteria.' };
    if (!Number.isInteger(p.dezenas) || p.dezenas < mod.min || p.dezenas > mod.ate)
      return { erro: `Na ${mod.nome}, a aposta tem de ${mod.min} a ${mod.ate} dezenas.` };
    if (!/^\d{1,6},\d{2}$/.test(p.cota)) return { erro: 'Informe o valor da cota, por exemplo 63,00.' };
    if (!Number.isInteger(p.cotistas) || p.cotistas < 1 || p.cotistas > 1000) return { erro: 'Informe quantas pessoas vão dividir o bilhete.' };
    if (p.organizador.length < 3 || p.organizador.length > 120) return { erro: 'Informe o nome do organizador.' };
    if (Number.isNaN(prazo.getTime()) || prazo <= now()) return { erro: 'O prazo precisa ser uma data futura.' };
    // Pix é opcional, mas a chave só entra com nome e banco, que são o que a pessoa confere antes de pagar
    const pix = { chave: text(body?.pixChave), nome: text(body?.pixNome), banco: text(body?.pixBanco) };
    const chave = chavePix(pix.chave);
    if (pix.chave || pix.nome || pix.banco) {
      if (!chave) return { erro: 'Chave Pix inválida. Use CPF, CNPJ, celular com DDD, e-mail ou chave aleatória.' };
      if (pix.nome.length < 3 || pix.nome.length > 120) return { erro: 'Informe o nome de quem recebe o Pix.' };
      if (pix.banco.length < 2 || pix.banco.length > 60) return { erro: 'Informe o banco de quem recebe o Pix.' };
    }
    p.pixChave = chave?.chave ?? null;
    p.pixNome = chave ? pix.nome : null;
    p.pixBanco = chave ? pix.banco : null;
    const sorteio = new Date(String(body?.sorteio || ''));
    if (Number.isNaN(sorteio.getTime()) || sorteio <= prazo) return { erro: 'O sorteio precisa ser depois do prazo da votação.' };
    return { p: { ...p, valor: precoAposta(p.modalidade, p.dezenas), prazo: prazo.toISOString(), sorteio: sorteio.toISOString() } };
  };

  app.post('/api/admin/boloes', admin, (req, res) => {
    const { erro, p } = readPool(req.body);
    if (erro) return res.status(400).json({ erro });
    const members = [...new Set(Array.isArray(req.body.membros) ? req.body.membros.map(String) : [])];
    if (!members.every((e) => get('SELECT 1 FROM pessoas WHERE email=?', e)))
      return res.status(400).json({ erro: 'Há participante que não está cadastrado.' });
    let id;
    transaction(() => {
      id = Number(run(`INSERT INTO boloes(nome,concurso,modalidade,dezenas,cota,organizador,fonte,prazo,sorteio,valor,cotistas,versao,
        pix_chave,pix_nome,pix_banco,criado_em)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, p.nome, p.concurso, p.modalidade, p.dezenas, p.cota, p.organizador, FONTE_PADRAO, p.prazo, p.sorteio,
        p.valor, p.cotistas, VERSAO_TERMO, p.pixChave, p.pixNome, p.pixBanco,
        now().toISOString()).lastInsertRowid);
      for (const e of members) run('INSERT INTO membros(bolao,email) VALUES(?,?)', id, e);
      log(req.email, 'criou bolao', `bolao=${id}`);
    });
    res.json({ ok: true, id });
  });

  app.post('/api/admin/boloes/:id', admin, loadPool, openOnly, (req, res) => {
    const b = req.bolao;
    const { erro, p } = readPool(req.body);
    if (erro) return res.status(400).json({ erro });
    // o texto novo do termo só entra se ninguém tiver assinado ou se a edição já for invalidar as assinaturas
    const signed = signatures(b).length;
    p.versao = b.versao;
    p.fonte = b.fonte; // só aparece nos termos 1 e 2
    if (!signed || termHashOf(p) !== termHashOf(b)) p.versao = VERSAO_TERMO;
    const lost = termHashOf(p) !== termHashOf(b) ? signed : 0;
    if (lost && req.body.confirmar !== true)
      return res.status(409).json({ confirmar: true,
        erro: `Isso muda o termo e invalida ${lost} assinatura(s). Quem já assinou terá de assinar de novo.` });
    run('UPDATE boloes SET nome=?,concurso=?,modalidade=?,dezenas=?,cota=?,organizador=?,fonte=?,prazo=?,sorteio=?,valor=?,cotistas=?,versao=?,pix_chave=?,pix_nome=?,pix_banco=? WHERE id=?',
      p.nome, p.concurso, p.modalidade, p.dezenas, p.cota, p.organizador, p.fonte, p.prazo, p.sorteio, p.valor, p.cotistas, p.versao,
      p.pixChave, p.pixNome, p.pixBanco, b.id);
    log(req.email, 'editou bolao', `bolao=${b.id} ${JSON.stringify(p)}`);
    res.json({ ok: true });
  });

  // adota o texto atual do termo num bolão já assinado: quem assinou o anterior precisa assinar de novo
  app.post('/api/admin/boloes/:id/termo', admin, loadPool, openOnly, (req, res) => {
    const b = req.bolao;
    if (b.versao >= VERSAO_TERMO) return res.status(409).json({ erro: 'Este bolão já usa o termo atual.' });
    if (!b.cotistas) return res.status(400).json({ erro: 'Salve antes os Ajustes, com quantas pessoas vão dividir o bilhete.' });
    run('UPDATE boloes SET versao=? WHERE id=?', VERSAO_TERMO, b.id);
    log(req.email, 'atualizou termo', `bolao=${b.id} versao=${VERSAO_TERMO}`);
    res.json({ ok: true });
  });

  // fica fora do bloqueio: a Caixa pode adiar o sorteio depois do encerramento, e a data não faz parte do termo
  app.post('/api/admin/boloes/:id/sorteio', admin, loadPool, (req, res) => {
    const b = req.bolao;
    const sorteio = new Date(String(req.body?.sorteio || ''));
    if (Number.isNaN(sorteio.getTime()) || sorteio <= new Date(b.encerrado_em || b.prazo))
      return res.status(400).json({ erro: 'O sorteio precisa ser depois do encerramento da votação.' });
    run('UPDATE boloes SET sorteio=? WHERE id=?', sorteio.toISOString(), b.id);
    log(req.email, 'sorteio', `bolao=${b.id} ${sorteio.toISOString()}`);
    res.json({ ok: true });
  });

  app.post('/api/admin/boloes/:id/arquivar', admin, loadPool, (req, res) => {
    const arquivar = req.body?.arquivar === true;
    run('UPDATE boloes SET arquivado_em=? WHERE id=?', arquivar ? now().toISOString() : null, req.bolao.id);
    log(req.email, arquivar ? 'arquivou' : 'desarquivou', `bolao=${req.bolao.id}`);
    res.json({ ok: true });
  });

  // com assinaturas ou pagamentos, só depois de arquivado e repetindo o nome: não dá para desfazer
  app.post('/api/admin/boloes/:id/excluir', admin, loadPool, (req, res) => {
    const { id, nome, arquivado_em: arquivado } = req.bolao;
    const used = get('SELECT 1 FROM assinaturas WHERE bolao=?', id) || get('SELECT 1 FROM membros WHERE bolao=? AND pago=1', id);
    if (used && !arquivado)
      return res.status(409).json({ erro: 'Este bolão tem assinaturas ou pagamentos. Arquive primeiro; depois dá para excluir de vez.' });
    if (used && text(req.body?.nome) !== nome)
      return res.status(400).json({ erro: 'Digite o nome do bolão igual ao cadastrado para excluir.' });
    transaction(() => {
      run('DELETE FROM assinaturas WHERE bolao=?', id);
      run('DELETE FROM comprovantes WHERE bolao=?', id);
      run('DELETE FROM bilhetes WHERE bolao=?', id);
      run('DELETE FROM membros WHERE bolao=?', id);
      run('DELETE FROM boloes WHERE id=?', id);
      log(req.email, 'excluiu bolao', `bolao=${id}`);
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/boloes/:id/membros', admin, loadPool, openOnly, (req, res) => {
    const id = req.bolao.id;
    const email = String(req.body?.email || '');
    if (!get('SELECT 1 FROM pessoas WHERE email=?', email)) return res.status(400).json({ erro: 'Cadastre esta pessoa primeiro.' });
    if (req.body?.participa === true) run('INSERT OR IGNORE INTO membros(bolao,email) VALUES(?,?)', id, email);
    else {
      if (get('SELECT pago FROM membros WHERE bolao=? AND email=?', id, email)?.pago)
        return res.status(409).json({ erro: 'O Pix desta pessoa está confirmado. Desmarque o Pix antes de tirá-la do bolão.' });
      run('DELETE FROM membros WHERE bolao=? AND email=?', id, email);
      run('DELETE FROM comprovantes WHERE bolao=? AND email=?', id, email);
    }
    log(req.email, 'membro', `bolao=${id} ${email}=${req.body?.participa === true}`);
    res.json({ ok: true });
  });

  app.post('/api/admin/boloes/:id/pix', admin, loadPool, openOnly, (req, res) => {
    const id = req.bolao.id;
    const email = String(req.body?.email || '');
    const pago = req.body?.pago === true;
    if (!run('UPDATE membros SET pago=? WHERE bolao=? AND email=?', pago ? 1 : 0, id, email).changes)
      return res.status(400).json({ erro: 'Esta pessoa não está no bolão.' });
    // desfazer o Pix também desfaz a aprovação do comprovante que a pessoa enviou
    if (!pago) run("UPDATE comprovantes SET situacao='pendente' WHERE bolao=? AND email=? AND situacao='aprovado' AND enviado_por IS NOT NULL", id, email);
    log(req.email, 'pix', `bolao=${id} ${email}=${pago}`);
    res.json({ ok: true });
  });

  // comprovante do Pix, opcional: { email, nome, dados, paginas } em base64. PDF vem com as páginas já desenhadas em JPEG
  // pelo navegador, para aparecerem no documento. O do organizador já vale; o da própria pessoa espera a aprovação dele.
  const RECEIPT_MAX = 5 * 1024 * 1024;
  const receiptJson = express.json({ limit: '16mb' });
  const fromBase64 = (v) => Buffer.from(typeof v === 'string' ? v : '', 'base64');
  /** Confere o arquivo enviado e devolve os valores das colunas nome a imagens; com problema, responde o erro e devolve null. */
  const readReceipt = (req, res) => {
    const fail = (status, erro) => { res.status(status).json({ erro }); return null; };
    const file = fromBase64(req.body?.dados);
    if (!file.length) return fail(400, 'O arquivo chegou vazio. Abra-o para conferir e envie de novo, ou mande uma foto da tela.');
    const type = tipoArquivo(file);
    if (!type) return fail(400, 'Envie uma imagem (PNG, JPG ou WebP) ou um PDF.');
    const pages = type === 'application/pdf' ? (Array.isArray(req.body.paginas) ? req.body.paginas : []).map(fromBase64) : [];
    if (type === 'application/pdf' && (!pages.length || pages.length > 5 || !pages.every((p) => tipoArquivo(p) === 'image/jpeg')))
      return fail(400, 'Não deu para ler as páginas do PDF. Envie uma foto da tela.');
    if (file.length > RECEIPT_MAX || pages.reduce((n, p) => n + p.length, 0) > RECEIPT_MAX)
      return fail(413, 'O arquivo passa de 5 MB. Envie uma foto da tela.');
    return [text(req.body.nome).slice(0, 120) || 'comprovante', type, sha256(file), now().toISOString(), pages.length || 1, seal(file),
      pages.length ? seal(Buffer.from(JSON.stringify(pages.map((p) => p.toString('base64'))))) : null];
  };
  const saveReceipt = (req, res, email, sender) => {
    const id = req.bolao.id;
    const file = readReceipt(req, res);
    if (!file) return;
    // trocar gera um id novo: assim o organizador nunca aprova um arquivo diferente do que viu
    run('INSERT OR REPLACE INTO comprovantes(bolao,email,nome,tipo,hash,em,paginas,dados,imagens,enviado_por,situacao) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, email,
      ...file, sender, sender ? 'pendente' : 'aprovado');
    log(req.email, sender ? 'enviou comprovante' : 'comprovante', `bolao=${id} ${email} ${file[2]}`);
    res.json({ ok: true });
  };

  // `remover: true` apaga; um arquivo vazio é erro, nunca remoção
  app.post('/api/admin/boloes/:id/comprovante', admin, loadPool, openOnly, receiptJson, (req, res) => {
    const id = req.bolao.id;
    const email = String(req.body?.email || '');
    if (req.body?.remover === true) {
      run('DELETE FROM comprovantes WHERE bolao=? AND email=?', id, email);
      log(req.email, 'removeu comprovante', `bolao=${id} ${email}`);
      return res.json({ ok: true });
    }
    if (!get('SELECT 1 FROM membros WHERE bolao=? AND email=? AND pago=1', id, email))
      return res.status(409).json({ erro: 'Confirme o Pix desta pessoa antes de anexar o comprovante.' });
    saveReceipt(req, res, email, null);
  });

  // a própria pessoa envia, troca ou remove o seu, enquanto não houver um aprovado
  app.post('/api/boloes/:id/comprovante', auth, loadPool, openOnly, (req, res, next) =>
    (get('SELECT 1 FROM membros WHERE bolao=? AND email=?', req.bolao.id, req.email) ? next()
      : res.status(403).json({ erro: 'Você não está na lista deste bolão.' })), receiptJson, (req, res) => {
    const id = req.bolao.id;
    if (get("SELECT 1 FROM comprovantes WHERE bolao=? AND email=? AND situacao='aprovado'", id, req.email))
      return res.status(409).json({ erro: 'Seu comprovante já está com o organizador. Para trocar, fale com ele.' });
    if (req.body?.remover !== true) return saveReceipt(req, res, req.email, req.email);
    run('DELETE FROM comprovantes WHERE bolao=? AND email=?', id, req.email);
    log(req.email, 'removeu comprovante', `bolao=${id} ${req.email}`);
    res.json({ ok: true });
  });

  // aprovar vale como confirmar o Pix; recusar apaga o arquivo e deixa só o aviso para a pessoa
  app.post('/api/admin/boloes/:id/comprovante/avaliar', admin, loadPool, openOnly, (req, res) => {
    const id = req.bolao.id;
    const c = get("SELECT id, email, hash FROM comprovantes WHERE id=? AND bolao=? AND situacao='pendente'", Number(req.body?.id) || 0, id);
    if (!c) return res.status(409).json({ erro: 'Este comprovante foi trocado ou removido. Confira de novo.' });
    const ok = req.body.aprovar === true;
    transaction(() => {
      if (ok) {
        run("UPDATE comprovantes SET situacao='aprovado' WHERE id=?", c.id);
        run('UPDATE membros SET pago=1 WHERE bolao=? AND email=?', id, c.email);
      } else run("UPDATE comprovantes SET situacao='recusado', dados=NULL, imagens=NULL WHERE id=?", c.id);
      log(req.email, ok ? 'aprovou comprovante' : 'recusou comprovante', `bolao=${id} ${c.email} ${c.hash}`);
    });
    res.json({ ok: true });
  });

  // Manda o arquivo original ou, com `page`, a imagem de uma página.
  const sendReceipt = (req, res, c) => {
    const page = req.params.page === undefined ? null : Number(req.params.page);
    if (!c || (page !== null && !(Number.isInteger(page) && page >= 0 && page < c.paginas)))
      return res.status(404).send('Comprovante não encontrado.');
    if (page !== null && c.imagens) return res.type('image/jpeg').send(Buffer.from(JSON.parse(unseal(Buffer.from(c.imagens)).toString())[page], 'base64'));
    res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(c.nome)}`);
    res.type(c.tipo).send(unseal(Buffer.from(c.dados)));
  };

  // arquivo original, ou a imagem de uma página. Só o organizador e a própria pessoa abrem.
  app.get('/boloes/:id/comprovantes/:receipt{/:page}', auth, loadPool, (req, res) => {
    const c = get("SELECT * FROM comprovantes WHERE id=? AND bolao=? AND situacao<>'recusado'", Number(req.params.receipt) || 0, req.bolao.id);
    sendReceipt(req, res, c && (req.isAdmin || c.email === req.email) ? c : null);
  });

  // comprovante da aposta: o organizador anexa depois do encerramento, e todos do bolão abrem
  app.post('/api/admin/boloes/:id/bilhete', admin, loadPool, receiptJson, (req, res) => {
    const b = req.bolao;
    if (!closed(b)) return res.status(409).json({ erro: 'Encerre a votação antes de anexar o comprovante da aposta.' });
    if (req.body?.remover === true) {
      run('DELETE FROM bilhetes WHERE bolao=?', b.id);
      log(req.email, 'removeu bilhete', `bolao=${b.id}`);
      return res.json({ ok: true });
    }
    if (!currentResult(b).escolhidos) return res.status(409).json({ erro: 'A aposta do grupo ainda não está definida. Veja o desempate em Resultado.' });
    const file = readReceipt(req, res);
    if (!file) return;
    run('INSERT OR REPLACE INTO bilhetes(bolao,nome,tipo,hash,em,paginas,dados,imagens) VALUES(?,?,?,?,?,?,?,?)', b.id, ...file);
    log(req.email, 'bilhete', `bolao=${b.id} ${file[2]}`);
    res.json({ ok: true });
  });
  app.get('/boloes/:id/bilhetes/:receipt{/:page}', auth, loadPool, (req, res) =>
    sendReceipt(req, res, get('SELECT * FROM bilhetes WHERE id=? AND bolao=?', Number(req.params.receipt) || 0, req.bolao.id)));

  app.post('/api/admin/boloes/:id/encerrar', admin, loadPool, (req, res) => {
    const b = req.bolao;
    const at = now();
    // do termo 3 em diante, o instante do encerramento é a semente do desempate e só é gravado uma vez;
    // se o prazo passou antes, vale o instante desta confirmação
    const seed = b.versao >= 3 ? b.semente || sementeDe(at) : b.semente;
    if (!closed(b) || seed !== b.semente) {
      run('UPDATE boloes SET encerrado_em=COALESCE(encerrado_em,?), semente=? WHERE id=?', at.toISOString(), seed, b.id);
      log(req.email, 'encerrou', `bolao=${b.id} semente=${seed || ''}`);
    }
    res.json({ ok: true });
  });

  // só para os termos 1 e 2, em que a semente é um número sorteado fora do site
  app.post('/api/admin/boloes/:id/semente', admin, loadPool, (req, res) => {
    const b = req.bolao;
    if (b.versao >= 3) return res.status(409).json({ erro: 'Neste bolão, o desempate usa o horário do encerramento.' });
    const seed = String(req.body?.semente || '').trim();
    if (!closed(b) || !currentResult(b).empate.length) return res.status(409).json({ erro: 'Não há desempate pendente.' });
    if (b.semente) return res.status(409).json({ erro: 'A semente já foi registrada e não pode mudar.' });
    if (!/^\d{4,10}$/.test(seed)) return res.status(400).json({ erro: 'Informe só os dígitos do número sorteado.' });
    run('UPDATE boloes SET semente=? WHERE id=?', seed, b.id);
    log(req.email, 'semente', `bolao=${b.id} ${seed}`);
    res.json({ ok: true });
  });

  app.get('/boloes/:id/documento', auth, loadPool, (req, res) => {
    const b = req.bolao;
    // antes de encerrar, só o organizador vê, como prévia: o que sairia se a votação acabasse agora
    const preview = !closed(b);
    if (preview && !req.isAdmin) return res.status(409).send('O documento sai depois do encerramento da votação.');
    const sigs = signatures(b);
    const receipts = all("SELECT id, email, hash, em, paginas, enviado_por FROM comprovantes WHERE bolao=? AND situacao='aprovado' ORDER BY email", b.id);
    const pending = preview ? all(`SELECT p.nome, p.email FROM comprovantes c JOIN pessoas p ON p.email=c.email
      WHERE c.bolao=? AND c.situacao='pendente' ORDER BY p.email`, b.id).map((p) => p.nome || p.email) : [];
    // comprovante tem dados bancários: os outros participantes só sabem que existe
    const receiptOf = (email) => receipts.filter((c) => c.email === email).map((c) => ({ hash: c.hash, at: c.em, own: Boolean(c.enviado_por),
      pages: req.isAdmin || email === req.email ? Array.from({ length: c.paginas }, (_, i) => `/boloes/${b.id}/comprovantes/${c.id}/${i}`) : [] }))[0];
    const unsigned = all('SELECT m.email, p.nome FROM membros m JOIN pessoas p ON p.email=m.email WHERE m.bolao=? AND m.pago=1 ORDER BY m.email', b.id)
      .filter((m) => !sigs.some((s) => s.email === m.email)).map((m) => ({ name: m.nome || m.email, receipt: receiptOf(m.email) }));
    const people = sigs.map((s) => {
      const cpf = decrypt(s.cpf);
      const mine = req.isAdmin || s.email === req.email;
      return { email: s.email, name: s.name, numbers: JSON.parse(s.numbers), at: s.signed_at, ip: s.ip, pago: Boolean(s.pago),
        audit: { ...audit(b, s), full: mine },
        receipt: s.pago ? receiptOf(s.email) : undefined,
        cpf: mine ? cpf : `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` };
    });
    const bet = get('SELECT id, hash, em, paginas FROM bilhetes WHERE bolao=?', b.id);
    const ticket = bet && { hash: bet.hash, at: bet.em, pages: Array.from({ length: bet.paginas }, (_, i) => `/boloes/${b.id}/bilhetes/${bet.id}/${i}`) };
    // o comprovante da aposta fica fora do hash: é anexado depois, e o hash não pode mudar em relação a quem já salvou o documento.
    // o hash cobre os dados completos, então é o mesmo para todos que abrirem
    const hash = sha256(JSON.stringify({ termo: termOf(b), seed: b.semente,
      pessoas: sigs.map((s) => [s.email, s.name, decrypt(s.cpf), s.numbers, s.signed_at, s.ip, Boolean(s.pago)]),
      // só entra quando existe, para não mudar o hash dos bolões sem comprovante
      ...(receipts.length && { comprovantes: receipts.map((c) => [c.email, c.hash]) }) }));
    res.send(documentHTML({ preview, title: b.nome, contest: b.concurso, modalidade: b.modalidade, dezenas: b.dezenas, cota: b.cota,
      valor: b.valor, sorteio: b.sorteio, encerrado: b.encerrado_em && b.encerrado_em < b.prazo ? b.encerrado_em : b.prazo, term: termOf(b), people, unsigned, pending, result: currentResult(b), seed: b.semente, settlement: settlement(b, preview),
      organizer: b.organizador, pix: pixOf(b), ticket, termHash: termHashOf(b), hash }));
  });

  app.use(front);
  app.use((err, req, res, next) => {
    if (err.type !== 'entity.too.large' || res.headersSent) return next(err);
    res.status(413).json({ erro: 'O envio ficou grande demais.' });
  });
  return app;
}
