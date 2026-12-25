import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from './config.js';
import { FONTE_PADRAO, precoAposta } from './rules.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS codes(email TEXT PRIMARY KEY, hash TEXT, expires INTEGER, tries INTEGER, sent INTEGER);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, email TEXT, expires INTEGER);
  CREATE TABLE IF NOT EXISTS log(at TEXT, email TEXT, action TEXT, detail TEXT);
  CREATE TABLE pessoas(email TEXT PRIMARY KEY, nome TEXT NOT NULL DEFAULT '', criado_em TEXT);
  CREATE TABLE boloes(id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, concurso TEXT, modalidade TEXT, dezenas INTEGER,
    cota TEXT, organizador TEXT, fonte TEXT, prazo TEXT, encerrado_em TEXT, semente TEXT, criado_em TEXT);
  CREATE TABLE membros(bolao INTEGER, email TEXT, pago INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(bolao, email));
  CREATE TABLE assinaturas(bolao INTEGER, email TEXT, name TEXT, cpf TEXT, numbers TEXT,
    signed_at TEXT, ip TEXT, agent TEXT, term_hash TEXT, PRIMARY KEY(bolao, email));
`;

export function openDB(now) {
  if (config.db !== ':memory:') mkdirSync(dirname(config.db), { recursive: true });
  const db = new DatabaseSync(config.db);
  const has = (t) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t));
  if (!has('boloes')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(SCHEMA);
      importLegacy(db, has('signatures'), now().toISOString());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      db.close();
      throw e;
    }
  }
  // data do sorteio, criada depois da primeira versão com vários bolões
  if (!db.prepare('PRAGMA table_info(boloes)').all().some((c) => c.name === 'sorteio')) {
    db.exec(`BEGIN;
      ALTER TABLE boloes ADD COLUMN sorteio TEXT;
      UPDATE boloes SET sorteio='2027-01-01T14:00:00.000Z' WHERE concurso='Mega da Virada 2026';
      COMMIT;`); // a Caixa marcou para 1º/1/2027, 11h de Brasília
  }
  // preço do bilhete (centavos) e por quantas pessoas ele foi dividido
  if (!db.prepare('PRAGMA table_info(boloes)').all().some((c) => c.name === 'valor')) {
    db.exec('BEGIN; ALTER TABLE boloes ADD COLUMN valor INTEGER; ALTER TABLE boloes ADD COLUMN cotistas INTEGER;');
    for (const b of db.prepare('SELECT id, modalidade, dezenas FROM boloes').all())
      db.prepare('UPDATE boloes SET valor=? WHERE id=?').run(precoAposta(b.modalidade, b.dezenas), b.id);
    db.exec('COMMIT');
  }
  // versão do texto do termo: bolões que já existiam ficam na 1, que foi a assinada
  if (!db.prepare('PRAGMA table_info(boloes)').all().some((c) => c.name === 'versao'))
    db.exec('ALTER TABLE boloes ADD COLUMN versao INTEGER NOT NULL DEFAULT 1');
  if (!db.prepare('PRAGMA table_info(boloes)').all().some((c) => c.name === 'arquivado_em'))
    db.exec('ALTER TABLE boloes ADD COLUMN arquivado_em TEXT');
  // dados para receber o Pix; não fazem parte do termo
  if (!db.prepare('PRAGMA table_info(boloes)').all().some((c) => c.name === 'pix_chave'))
    db.exec(`BEGIN; ALTER TABLE boloes ADD COLUMN pix_chave TEXT; ALTER TABLE boloes ADD COLUMN pix_nome TEXT;
      ALTER TABLE boloes ADD COLUMN pix_banco TEXT; COMMIT;`);
  // comprovantes de Pix, cifrados: `dados` é o arquivo enviado e `imagens`, as páginas de um PDF desenhadas em JPEG
  db.exec(`CREATE TABLE IF NOT EXISTS comprovantes(id INTEGER PRIMARY KEY AUTOINCREMENT, bolao INTEGER, email TEXT, nome TEXT, tipo TEXT,
    hash TEXT, em TEXT, paginas INTEGER, dados BLOB, imagens BLOB, UNIQUE(bolao, email))`);
  // enviado_por: a própria pessoa, ou NULL quando foi o organizador. situacao: pendente, aprovado ou recusado (sem o arquivo)
  if (!db.prepare('PRAGMA table_info(comprovantes)').all().some((c) => c.name === 'situacao'))
    db.exec(`BEGIN; ALTER TABLE comprovantes ADD COLUMN enviado_por TEXT;
      ALTER TABLE comprovantes ADD COLUMN situacao TEXT NOT NULL DEFAULT 'aprovado'; COMMIT;`);
  // comprovante da aposta feita na lotérica, um por bolão, cifrado do mesmo jeito
  db.exec(`CREATE TABLE IF NOT EXISTS bilhetes(id INTEGER PRIMARY KEY AUTOINCREMENT, bolao INTEGER UNIQUE, nome TEXT, tipo TEXT,
    hash TEXT, em TEXT, paginas INTEGER, dados BLOB, imagens BLOB)`);
  db.prepare("INSERT OR IGNORE INTO pessoas VALUES(?,'',?)").run(config.admin, now().toISOString());
  return db;
}

/** Transforma o bolão único da versão antiga (tabelas signatures/paid/state + .env) no primeiro bolão cadastrado. */
function importLegacy(db, hasTables, at) {
  const { participants, organizer, cota, deadline, tieSource } = config.legacy;
  if (!participants.length || !organizer || Number.isNaN(new Date(deadline).getTime())) {
    if (hasTables && db.prepare('SELECT count(*) n FROM signatures').get().n)
      throw new Error('O banco tem assinaturas da versão antiga. Mantenha PARTICIPANTES, ORGANIZADOR_NOME, VALOR_COTA, ' +
        'PRAZO e FONTE_DESEMPATE como estavam só nesta primeira subida, para importar o bolão; depois pode apagá-las.');
  } else {
    const state = (k) => (hasTables && db.prepare('SELECT v FROM state WHERE k=?').get(k)?.v) || null;
    const id = db.prepare(`INSERT INTO boloes(nome,concurso,modalidade,dezenas,cota,organizador,fonte,prazo,encerrado_em,semente,criado_em)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run('Bolão da Virada 2026', 'Mega da Virada 2026', 'mega', 10, cota, organizer,
      tieSource || FONTE_PADRAO, new Date(deadline).toISOString(), state('closed_at'), state('seed'), at).lastInsertRowid;
    for (const email of participants) {
      const paid = hasTables && db.prepare('SELECT 1 FROM paid WHERE email=?').get(email) ? 1 : 0;
      db.prepare("INSERT OR IGNORE INTO pessoas VALUES(?,'',?)").run(email, at);
      db.prepare('INSERT INTO membros VALUES(?,?,?)').run(id, email, paid);
    }
    if (hasTables) db.prepare(`INSERT INTO assinaturas
      SELECT ?, email, name, cpf, numbers, signed_at, ip, agent, term_hash FROM signatures`).run(id);
  }
  db.exec('DROP TABLE IF EXISTS signatures; DROP TABLE IF EXISTS paid; DROP TABLE IF EXISTS state;');
}
