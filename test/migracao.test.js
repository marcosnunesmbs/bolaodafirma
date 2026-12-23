import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bolao-'));
Object.assign(process.env, { SECRET_KEY: 'x'.repeat(40), ADMIN_EMAIL: 'admin@ex.com', DB_PATH: join(dir, 'b.db'),
  PARTICIPANTES: 'admin@ex.com,ana@ex.com', ORGANIZADOR_NOME: 'Fulano de Tal', VALOR_COTA: '63,00', PRAZO: '2099-01-01T00:00:00-03:00' });
delete process.env.FONTE_DESEMPATE;
const { config } = await import('../src/config.js');
const { openDB } = await import('../src/db.js');
const { termHashOf } = await import('../src/rules.js');

// hash do termo calculado com o código da versão antiga, para os valores acima
const HASH_ANTIGO = '242c95dc43017687400eb1a2dd7026ca3bcc23766de427963dac101ddd321691';

test('importa o bolão da versão antiga sem perder assinaturas', () => {
  const old = new DatabaseSync(process.env.DB_PATH);
  old.exec(`CREATE TABLE signatures(email TEXT PRIMARY KEY, name TEXT, cpf TEXT, numbers TEXT, signed_at TEXT, ip TEXT, agent TEXT, term_hash TEXT);
    CREATE TABLE paid(email TEXT PRIMARY KEY); CREATE TABLE state(k TEXT PRIMARY KEY, v TEXT);
    INSERT INTO paid VALUES('ana@ex.com');`);
  old.prepare('INSERT INTO signatures VALUES(?,?,?,?,?,?,?,?)').run('ana@ex.com', 'Ana', 'cifrado', '[1]', 'x', 'ip', 'ua', HASH_ANTIGO);
  old.close();

  // sem as variáveis antigas, recusa e não toca no banco
  const { participants } = config.legacy;
  config.legacy.participants = [];
  assert.throws(() => openDB(() => new Date()), /versão antiga/);
  config.legacy.participants = participants;

  openDB(() => new Date()).close();
  const db = openDB(() => new Date()); // segunda subida não importa de novo
  const pools = db.prepare('SELECT * FROM boloes').all();
  assert.equal(pools.length, 1);
  assert.equal(pools[0].valor, 126000);
  assert.equal(pools[0].versao, 1); // continua com o texto que foi assinado
  assert.equal(pools[0].sorteio, '2027-01-01T14:00:00.000Z');
  assert.equal(termHashOf(pools[0]), HASH_ANTIGO);
  assert.equal(db.prepare('SELECT cpf FROM assinaturas').get().cpf, 'cifrado');
  assert.deepEqual(db.prepare('SELECT email FROM membros WHERE pago=1').all().map((r) => r.email), ['ana@ex.com']);
  db.close();
  rmSync(dir, { recursive: true });
});
