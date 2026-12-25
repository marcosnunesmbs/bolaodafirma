import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

Object.assign(process.env, { SECRET_KEY: 'x'.repeat(40), ADMIN_EMAIL: 'admin@ex.com', DB_PATH: ':memory:' });
for (const k of ['PARTICIPANTES', 'ORGANIZADOR_NOME']) delete process.env[k];
const { config } = await import('../src/config.js');
const { createApp } = await import('../src/app.js');
const { result, validCPF, validNumbers, precoAposta, acerto, reais, chavePix, sementeDe, termOf } = await import('../src/rules.js');

const dez = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const bolao = { nome: 'Virada', concurso: 'Mega da Virada 2026', modalidade: 'mega', dezenas: 10, cota: '63', cotistas: 20,
  organizador: 'Organizador Teste', prazo: '2099-01-01T00:00:00-03:00', sorteio: '2099-01-02T11:00:00-03:00' };

async function subir(t, opts) {
  const codes = {};
  const server = createApp({ sendCode: async (e, c) => (codes[e] = c), ...opts }).listen(0);
  t.after(() => server.close());
  await new Promise((ok) => server.once('listening', ok));
  const call = async (path, body, cookie) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
      body: body && JSON.stringify(body) });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { /* html */ }
    return { status: r.status, text, json, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };
  const login = async (email) => {
    await call('/api/codigo', { email });
    const r = await call('/api/entrar', { email, codigo: codes[email] });
    assert.equal(r.status, 200);
    return r.cookie;
  };
  const assinar = async (id, voto, cookie) =>
    call(`/api/boloes/${id}/assinar`, { termo: (await call(`/api/boloes/${id}`, null, cookie)).json.termo, ...voto }, cookie);
  return { codes, call, login, assinar };
}

test('CPF, dezenas e desempate', () => {
  assert.ok(validCPF('529.982.247-25'));
  assert.ok(!validCPF('111.111.111-11'));
  assert.ok(validNumbers([1, 2, 3, 4, 80], 5, 80));
  assert.ok(!validNumbers([1, 2, 3, 4, 81], 5, 80));
  const votes = [dez, [1, 2, 3, 4, 5, 6, 7, 8, 9, 11]];
  assert.equal(result(votes).escolhidos, null);
  assert.deepEqual(result(votes).empate, [10, 11]);
  assert.equal(result(votes, '12345').escolhidos.length, 10);
});

test('preço do bilhete bate com a tabela da Caixa', () => {
  for (const [mod, dezenas, valor] of [['mega', 6, 600], ['mega', 7, 4200], ['mega', 10, 126000], ['mega', 20, 23256000],
    ['quina', 5, 300], ['quina', 6, 1800], ['quina', 10, 75600], ['lotofacil', 15, 350], ['lotofacil', 16, 5600], ['dupla', 7, 2100]])
    assert.equal(precoAposta(mod, dezenas), valor, `${mod} ${dezenas}`);
  assert.equal(precoAposta('lotofacil', 20), 15504 * 350);
  assert.deepEqual(['0', '99', '100000', '23256000'].map(Number).map(reais), ['R$ 0,00', 'R$ 0,99', 'R$ 1.000,00', 'R$ 232.560,00']);
  // Quina de R$ 756,00 prevista para 10 pessoas
  const b = { valor: 75600, cota: '75,60' };
  assert.deepEqual(acerto(b, 10), { falta: 0, sobra: 0, cada: 0 });
  assert.deepEqual(acerto(b, 7), { falta: 22680, sobra: 0, cada: 3240 });
  assert.deepEqual(acerto(b, 12), { falta: 0, sobra: 15120, cada: 1260 });
  assert.deepEqual(acerto({ valor: 126000, cota: '114,55' }, 11), { falta: 0, sobra: 5, cada: 0 }); // só arredondamento
  assert.deepEqual(acerto(b, 0), { falta: 75600, sobra: 0, cada: 0 });
});

test('chave Pix: reconhece o tipo e normaliza', () => {
  for (const [v, tipo, chave] of [['529.982.247-25', 'CPF', '52998224725'], ['(61) 99999-1234', 'Celular', '+5561999991234'],
    ['+55 61 99999-1234', 'Celular', '+5561999991234'], ['Fulano@Ex.com', 'E-mail', 'fulano@ex.com'],
    ['11.222.333/0001-81', 'CNPJ', '11222333000181'], ['12.ABC.345/01DE-35', 'CNPJ', '12ABC34501DE35'],
    ['123E4567-e89b-12d3-a456-426614174000', 'Chave aleatória', '123e4567-e89b-12d3-a456-426614174000']])
    assert.deepEqual(chavePix(v), { tipo, chave });
  for (const v of ['', '123', '111.111.111-11', 'fulano@', null]) assert.equal(chavePix(v), null);
});

test('sair de todos os aparelhos encerra só as sessões da própria pessoa', async (t) => {
  let hora = Date.now();
  const { call, login } = await subir(t, { now: () => new Date(hora) });
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }] }, admin);
  const entrar = async () => { hora += 120_000; return login('ana@ex.com'); };
  const [a, b, c] = [await entrar(), await entrar(), await entrar()];
  const status = (...s) => Promise.all(s.map(async (q) => (await call('/api/eu', null, q)).status));
  await call('/api/sair', {}, a);
  assert.deepEqual(await status(a, b, c), [401, 200, 200]);
  assert.equal((await call('/api/sair/todos', {}, a)).status, 401); // sessão encerrada não derruba as outras
  assert.equal((await call('/api/sair/todos', {}, b)).status, 200);
  assert.deepEqual(await status(b, c, admin), [401, 401, 200]);
  assert.deepEqual(await status(await entrar()), [200]);
});

test('Pix do bolão: só para quem participa, e mudar não invalida assinatura', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }, { email: 'beto@ex.com' }] }, admin);
  const ana = await login('ana@ex.com');
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com'] }, admin)).json;
  assert.equal((await call(`/api/boloes/${id}`, null, ana)).json.pix, null);
  await assinar(id, { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true }, ana);
  const pix = { pixChave: '(61) 99999-1234', pixNome: 'Fulano de Tal', pixBanco: 'Banco X' };
  const adm = `/api/admin/boloes/${id}`;
  assert.equal((await call(adm, { ...bolao, ...pix, pixBanco: '' }, admin)).status, 400);
  assert.equal((await call(adm, { ...bolao, ...pix, pixChave: 'abc' }, admin)).status, 400);
  assert.equal((await call(adm, { ...bolao, ...pix }, admin)).status, 200);
  const visto = (await call(`/api/boloes/${id}`, null, ana)).json;
  assert.deepEqual(visto.pix, { chave: '+5561999991234', tipo: 'Celular', nome: 'Fulano de Tal', banco: 'Banco X' });
  assert.ok(visto.minha);
  // o documento diz para onde as cotas foram pagas, com os dados escapados
  const doc = async () => (await call(`/boloes/${id}/documento`, null, admin)).text;
  assert.match(await doc(), /Pagamento das cotas[^]*\+5561999991234[^]*Fulano de Tal[^]*Banco X/);
  assert.match(await doc(), /antes do encerramento da votação\. <span class="suave">\(conta indicada acima\)<\/span><\/li>/);
  await call(adm, { ...bolao, ...pix, pixBanco: '<b>X' }, admin);
  assert.ok(!(await doc()).includes('<b>X'));
  await call(adm, bolao, admin);
  assert.ok(!/Pagamento das cotas|conta indicada acima/.test(await doc()));
  assert.equal((await call(`/api/boloes/${id}`, null, await login('beto@ex.com'))).status, 404);
});

test('fluxo completo', async (t) => {
  const { codes, call, login, assinar } = await subir(t);
  await call('/api/codigo', { email: 'ana@ex.com' });
  assert.equal(codes['ana@ex.com'], undefined); // ainda não cadastrada
  assert.equal((await call('/api/eu')).status, 401);

  const admin = await login('admin@ex.com');
  assert.equal((await call('/api/admin/pessoas', { pessoas: [{ email: 'ruim' }] }, admin)).status, 400);
  assert.equal((await call('/api/admin/pessoas', { pessoas: [{ email: 'Ana@ex.com', nome: 'Ana' }, { email: 'beto@ex.com' }] }, admin)).status, 200);
  const ana = await login('ana@ex.com');
  const beto = await login('beto@ex.com');

  assert.equal((await call('/api/admin/boloes', bolao, ana)).status, 403);
  assert.equal((await call('/api/admin/boloes', { ...bolao, dezenas: 21 }, admin)).status, 400);
  assert.equal((await call('/api/admin/boloes', { ...bolao, sorteio: bolao.prazo }, admin)).status, 400);
  assert.equal((await call('/api/admin/boloes', { ...bolao, modalidade: 'toString' }, admin)).status, 400);
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com', 'admin@ex.com'] }, admin)).json;
  const adm = `/api/admin/boloes/${id}`;
  assert.equal((await call(`/api/boloes/${id}`, null, beto)).status, 404); // cadastrado, mas fora deste bolão
  assert.equal((await call('/api/eu', null, beto)).json.boloes.length, 0);
  assert.equal((await call('/api/admin/boloes', { ...bolao, cotistas: 0 }, admin)).status, 400);
  const visto = (await call(`/api/boloes/${id}`, null, ana)).json;
  assert.deepEqual([visto.valor, visto.cotistas, visto.cota], [126000, 20, '63,00']);
  assert.match(visto.termo[2], /custa R\$ 1\.260,00, e a cota foi calculada para 20 pessoas\. .*dividida igualmente.*Se sobrar dinheiro/);
  assert.equal(visto.acerto, null); // só depois de encerrar

  const voto = { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true };
  assert.equal((await assinar(id, { ...voto, dezenas: [1, 2] }, ana)).status, 400);
  assert.equal((await assinar(id, { ...voto, termo: ['outro'] }, ana)).status, 409);
  assert.equal((await assinar(id, voto, ana)).status, 200);
  assert.equal((await assinar(id, voto, admin)).status, 409); // CPF repetido

  // mudar só o prazo mantém a assinatura; mudar o termo exige confirmação e invalida
  assert.equal((await call(adm, { ...bolao, prazo: '2098-01-01T00:00:00-03:00' }, admin)).status, 200);
  const aviso = await call(adm, { ...bolao, cota: '70,00' }, admin);
  assert.equal(aviso.status, 409);
  assert.equal(aviso.json.confirmar, true);
  assert.equal((await call(adm, { ...bolao, cota: '70,00', confirmar: true }, admin)).status, 200);
  assert.equal((await call(`/api/boloes/${id}`, null, ana)).json.minha, null);
  assert.equal((await assinar(id, voto, ana)).status, 200);

  assert.equal((await call(`${adm}/pix`, { email: 'ana@ex.com', pago: true }, ana)).status, 403);
  assert.equal((await call(`${adm}/pix`, { email: 'beto@ex.com', pago: true }, admin)).status, 400);
  assert.equal((await call(`${adm}/pix`, { email: 'ana@ex.com', pago: true }, admin)).status, 200);
  assert.equal((await call(`${adm}/membros`, { email: 'ana@ex.com', participa: false }, admin)).status, 409); // já pagou
  assert.equal((await call('/api/admin/pessoas/remover', { email: 'ana@ex.com' }, admin)).status, 409); // está no bolão
  assert.equal((await call(`${adm}/excluir`, {}, admin)).status, 409);
  assert.equal((await call(`/boloes/${id}/documento`, null, ana)).status, 409);

  assert.equal((await call(`${adm}/encerrar`, {}, admin)).status, 200);
  assert.equal((await assinar(id, voto, ana)).status, 409);
  assert.equal((await call(adm, bolao, admin)).status, 409);
  assert.equal((await call(`${adm}/membros`, { email: 'beto@ex.com', participa: true }, admin)).status, 409);
  assert.deepEqual((await call(`/api/boloes/${id}`, null, ana)).json.resultado.escolhidos, dez);
  // 1 confirmado pagou R$ 70,00 de R$ 1.260,00
  assert.deepEqual((await call(`/api/boloes/${id}`, null, ana)).json.acerto, { falta: 119000, sobra: 0, cada: 119000 });
  const doc = (await call(`/boloes/${id}/documento`, null, admin)).text;
  assert.ok(doc.includes('529.982.247-25') && doc.includes('Ana da Silva') && doc.includes('completa R$ 1.190,00'));

  // registro das assinaturas: código refeito por fora, dados técnicos só para o organizador e a própria pessoa
  const codigo = /Texto que gera o código<\/th><td><code>([^<]+)/.exec(doc)[1].replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
  assert.ok(codigo.startsWith('Ana da Silva|[1,2,3') && doc.includes(createHash('sha256').update(codigo).digest('hex')));
  assert.ok(doc.includes('Confere com o código') && doc.includes('Assinou 2 vezes') && doc.includes('Aparelho e navegador'));

  // outro bolão é independente
  const b2 = (await call('/api/admin/boloes', { ...bolao, modalidade: 'quina', dezenas: 5, membros: ['ana@ex.com'] }, admin)).json.id;
  assert.equal((await assinar(b2, { ...voto, dezenas: [1, 2, 3, 4, 80] }, ana)).status, 200);

  assert.equal((await call('/api/admin/pessoas/remover', { email: 'beto@ex.com' }, admin)).status, 200);
  assert.equal((await call('/api/eu', null, beto)).status, 401);
});

test('mais votados: prévia com todos, final só com quem pagou', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }] }, admin);
  const ana = await login('ana@ex.com');
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com', 'admin@ex.com'] }, admin)).json;
  const votos = async () => (await call(`/api/boloes/${id}`, null, ana)).json.votos;
  assert.deepEqual((await votos()).dezenas, []);

  await assinar(id, { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true }, ana);
  await assinar(id, { nome: 'Admin da Silva', cpf: '111.444.777-35', dezenas: [2, 3, 4, 5, 6, 7, 8, 9, 10, 60], aceito: true }, admin);
  const previa = await votos();
  assert.deepEqual(previa.dezenas.map((d) => d.n), [2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 60]);
  assert.equal(previa.dezenas.filter((d) => d.entra).length, 10);
  assert.deepEqual([previa.votantes, previa.semPix, previa.empate], [2, 2, [1, 60]]);

  await call(`/api/admin/boloes/${id}/pix`, { email: 'admin@ex.com', pago: true }, admin);
  await call(`/api/admin/boloes/${id}/encerrar`, {}, admin);
  const final = await votos();
  assert.deepEqual(final.dezenas.map((d) => d.n), [2, 3, 4, 5, 6, 7, 8, 9, 10, 60]);
  assert.ok(final.dezenas.every((d) => d.entra && d.votos === 1));

  // a data do sorteio pode mudar mesmo depois de encerrado, só pelo organizador
  const nova = { sorteio: '2099-01-03T10:00:00-03:00' };
  assert.equal((await call(`/api/admin/boloes/${id}/sorteio`, nova, ana)).status, 403);
  assert.equal((await call(`/api/admin/boloes/${id}/sorteio`, nova, admin)).status, 200);
  assert.equal((await call(`/api/boloes/${id}`, null, ana)).json.sorteio, '2099-01-03T13:00:00.000Z');
});

test('termo novo: pede nova assinatura com o voto anterior, e o horário do encerramento desempata', async (t) => {
  assert.equal(sementeDe(new Date('2026-12-28T21:00:03.482Z')), '20261228180003482');
  let agora = new Date('2098-12-31T12:00:00.007Z');
  config.db = 'file:bolao-teste?mode=memory&cache=shared'; // compartilhado, para simular um bolão criado com o termo 2
  const { call, login, assinar } = await subir(t, { now: () => agora });
  const db = new DatabaseSync(config.db);
  config.db = ':memory:';
  t.after(() => db.close());
  let admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }] }, admin);
  const ana = await login('ana@ex.com');
  const voto = { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true };
  const outro = { nome: 'Admin da Silva', cpf: '111.444.777-35', dezenas: [2, 3, 4, 5, 6, 7, 8, 9, 10, 60], aceito: true };
  const ver = async (id, quem) => (await call(`/api/boloes/${id}`, null, quem)).json;
  const criar = async () => (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com', 'admin@ex.com'] }, admin)).json.id;

  const id = await criar();
  const adm = `/api/admin/boloes/${id}`;
  db.prepare("UPDATE boloes SET versao=2, fonte='um dado' WHERE id=?").run(id);
  await assinar(id, voto, ana);
  await call(`${adm}/pix`, { email: 'ana@ex.com', pago: true }, admin);
  assert.equal((await call(adm, bolao, admin)).status, 200); // salvar sem mudar o termo não troca a versão nem a fonte
  assert.match((await ver(id, ana)).termo.join(), /sendo a semente um dado/);
  assert.ok((await ver(id, ana)).minha);

  assert.equal((await call(`${adm}/termo`, {}, ana)).status, 403);
  assert.equal((await call(`${adm}/termo`, {}, admin)).status, 200);
  assert.equal((await call(`${adm}/termo`, {}, admin)).status, 409);
  let visto = await ver(id, ana);
  assert.deepEqual([visto.minha, visto.reassinar, visto.pago, visto.anterior.dezenas, visto.anterior.nome], [null, true, true, dez, 'Ana da Silva']);
  assert.equal(visto.termo.length, 10);
  assert.equal((await ver(id, admin)).anterior, null);
  assert.deepEqual((await ver(id, admin)).lista.find((p) => p.email === 'ana@ex.com').dezenas, []); // voto sem validade
  assert.equal((await ver(id, admin)).lista.find((p) => p.email === 'ana@ex.com').reassinar, true);
  await assinar(id, voto, ana);
  visto = await ver(id, ana);
  assert.deepEqual([visto.minha.dezenas, visto.reassinar, visto.anterior], [dez, false, null]);

  // só o organizador vê o voto de cada um
  assert.deepEqual((await ver(id, admin)).lista.find((p) => p.email === 'ana@ex.com').dezenas, dez);
  assert.equal(visto.lista, undefined);

  // empate entre 1 e 60; encerrar grava a semente uma vez só
  await assinar(id, outro, admin);
  await call(`${adm}/pix`, { email: 'admin@ex.com', pago: true }, admin);
  await call(`${adm}/encerrar`, {}, admin);
  agora = new Date(agora.getTime() + 5000);
  await call(`${adm}/encerrar`, {}, admin);
  const r = (await ver(id, ana)).resultado;
  assert.deepEqual([r.semente, r.empate, r.escolhidos.length], ['20981231090000007', [1, 60], 10]);
  assert.equal((await call(`${adm}/semente`, { semente: '12345' }, admin)).status, 409);
  const doc = (await call(`/boloes/${id}/documento`, null, ana)).text;
  assert.equal(doc.split('Aparelho e navegador').length, 2); // Ana só vê o próprio
  db.prepare("UPDATE assinaturas SET numbers='[2,3,4,5,6,7,8,9,10,59]' WHERE bolao=? AND email='admin@ex.com'").run(id);
  assert.equal((await call(`/boloes/${id}/documento`, null, ana)).text.split('NÃO CONFERE').length, 2); // adulteração aparece
  for (const n of [1, 60]) assert.ok(doc.includes(createHash('sha256').update(`20981231090000007:${n}`).digest('hex')));

  // prazo vencido com empate: trava no prazo e espera a confirmação do organizador
  const id2 = await criar();
  await assinar(id2, voto, ana);
  await assinar(id2, outro, admin);
  for (const email of ['ana@ex.com', 'admin@ex.com']) await call(`/api/admin/boloes/${id2}/pix`, { email, pago: true }, admin);
  agora = new Date('2099-01-01T03:00:00.000Z');
  admin = await login('admin@ex.com');
  assert.equal((await ver(id2, admin)).resultado.escolhidos, null);
  agora = new Date('2099-01-01T04:00:01.250Z');
  await call(`/api/admin/boloes/${id2}/encerrar`, {}, admin);
  assert.equal((await ver(id2, admin)).resultado.semente, '20990101010001250');
  assert.equal((await ver(id2, admin)).resultado.escolhidos.length, 10);
});

test('termo 2: o texto já assinado não mudou', () => {
  const p = { concurso: 'C', dezenas: 6, cota: '1,00', organizador: 'O', versao: 2, valor: 600, cotistas: 6, modalidade: 'mega', fonte: 'F' };
  assert.equal(createHash('sha256').update(termOf(p).join('\n')).digest('hex'), 'b7506047c0d383394883dba5813ff0a6d7416f6e2c8faf217ff12786a22d83d2');
});

test('documento final: cada loteria tem sua cor e seu volante', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  for (const [modalidade, dezenas, cor, max] of [['mega', 6, '#16754b', 60], ['quina', 5, '#5a2a92', 80], ['lotofacil', 15, '#a01a78', 25], ['dupla', 6, '#a8202f', 50]]) {
    const { id } = (await call('/api/admin/boloes', { ...bolao, nome: '<b>x', modalidade, dezenas, membros: ['admin@ex.com'] }, admin)).json;
    await assinar(id, { nome: 'Admin da Silva', cpf: '529.982.247-25', dezenas: Array.from({ length: dezenas }, (_, i) => i + 1), aceito: true }, admin);
    await call(`/api/admin/boloes/${id}/pix`, { email: 'admin@ex.com', pago: true }, admin);
    await call(`/api/admin/boloes/${id}/encerrar`, {}, admin);
    const doc = (await call(`/boloes/${id}/documento`, null, admin)).text;
    const volante = /<div class="volante".*?<\/div>/s.exec(doc)[0];
    assert.ok(doc.includes(`--cor:${cor}`) && !doc.includes('<b>x'));
    assert.deepEqual([volante.split('<span').length - 1, volante.split('class="marcada"').length - 1], [max, dezenas]);
  }
});

test('prévia do documento: só o organizador, antes de encerrar, sem travar nada', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }] }, admin);
  const ana = await login('ana@ex.com');
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com', 'admin@ex.com'] }, admin)).json;
  const url = `/boloes/${id}/documento`;
  const ver = async () => (await call(url, null, admin)).text;
  assert.match(await ver(), /PRÉVIA[\s\S]*Nenhum voto confirmado/);
  await assinar(id, { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true }, ana);
  assert.match(await ver(), /Nenhum voto confirmado[\s\S]*Assinaram sem Pix confirmado[\s\S]*Ana da Silva/);
  await call(`/api/admin/boloes/${id}/pix`, { email: 'ana@ex.com', pago: true }, admin);
  assert.equal((await ver()).split('class="marcada"').length - 1, 10);
  await assinar(id, { nome: 'Admin da Silva', cpf: '111.444.777-35', dezenas: [2, 3, 4, 5, 6, 7, 8, 9, 10, 60], aceito: true }, admin);
  await call(`/api/admin/boloes/${id}/pix`, { email: 'admin@ex.com', pago: true }, admin);
  assert.match(await ver(), /Aguardando desempate[\s\S]*Empate entre 01, 60\. O encerramento decide/);
  assert.equal((await call(url, null, ana)).status, 409);
  assert.equal((await call(`/api/boloes/${id}`, null, ana)).json.encerrado, false);
  await call(`/api/admin/boloes/${id}/encerrar`, {}, admin);
  assert.ok(!(await ver()).includes('PRÉVIA'));
  assert.equal((await call(url, null, ana)).status, 200);
});

test('comprovante do Pix: opcional, cifrado, no documento e só para o organizador e o dono', async (t) => {
  config.db = 'file:bolao-comprovante?mode=memory&cache=shared';
  const { call, login, assinar } = await subir(t);
  const db = new DatabaseSync(config.db);
  config.db = ':memory:';
  t.after(() => db.close());
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }, { email: 'beto@ex.com' }] }, admin);
  const [ana, beto] = [await login('ana@ex.com'), await login('beto@ex.com')];
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com', 'beto@ex.com'] }, admin)).json;
  const adm = `/api/admin/boloes/${id}`;
  const b64 = (hex, resto = 'segredo do banco') => Buffer.concat([Buffer.from(hex, 'hex'), Buffer.from(resto)]).toString('base64');
  const png = b64('89504e470d0a1a0a'), jpg = b64('ffd8ff'), pdf = Buffer.from('%PDF-1.7 segredo do banco').toString('base64');
  const enviar = (corpo, quem = admin) => call(`${adm}/comprovante`, { email: 'ana@ex.com', nome: 'pix.png', ...corpo }, quem);

  await assinar(id, { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true }, ana);
  assert.equal((await enviar({ dados: png })).status, 409); // Pix ainda não confirmado
  await call(`${adm}/pix`, { email: 'ana@ex.com', pago: true }, admin);
  assert.equal((await enviar({ dados: png }, ana)).status, 403);
  assert.equal((await enviar({ dados: Buffer.from('<svg>').toString('base64') })).status, 400);
  assert.equal((await enviar({ dados: pdf })).status, 400); // PDF sem as páginas
  assert.equal((await enviar({ dados: b64('89504e470d0a1a0a', 'x'.repeat(5 * 1024 * 1024)) })).status, 413);
  assert.equal((await enviar({ dados: 'A'.repeat(17 * 1024 * 1024) })).status, 413);
  assert.equal((await enviar({ dados: png })).status, 200);
  for (const corpo of [{ dados: '' }, {}]) assert.equal((await enviar(corpo)).status, 400); // vazio é erro, não remoção
  assert.equal(db.prepare('SELECT count(*) n FROM comprovantes').get().n, 1);
  assert.equal((await enviar({ dados: pdf, paginas: [jpg, jpg], nome: 'pix.pdf' })).status, 200); // troca
  const linhas = db.prepare('SELECT * FROM comprovantes').all();
  assert.equal(linhas.length, 1);
  assert.ok(!Buffer.from(linhas[0].dados).includes('segredo') && !Buffer.from(linhas[0].imagens).includes('segredo'));

  const c = (await call(`/api/boloes/${id}`, null, admin)).json.lista.find((p) => p.email === 'ana@ex.com').comprovante;
  assert.deepEqual([c.tipo, c.paginas], ['application/pdf', 2]);
  const url = `/boloes/${id}/comprovantes/${c.id}`;
  assert.ok((await call(url, null, ana)).text.startsWith('%PDF-'));
  for (const [p, quem, status] of [[url, beto, 404], [`${url}/0`, beto, 404], [url, null, 401], [`${url}/1`, admin, 200], [`${url}/2`, admin, 404], [`${url}/x`, admin, 404]])
    assert.equal((await call(p, null, quem)).status, status, p);

  // quem pagou e não assinou aparece no documento, com o comprovante
  await call(`${adm}/pix`, { email: 'beto@ex.com', pago: true }, admin);
  await enviar({ email: 'beto@ex.com', dados: pdf, paginas: [jpg] });
  const previa = (await call(`/boloes/${id}/documento`, null, admin)).text;
  assert.match(previa, /ainda não assinaram o termo[^<]*<\/strong> beto@ex\.com/);
  assert.equal(previa.split('<img').length - 1, 3);
  await call(`${adm}/pix`, { email: 'beto@ex.com', pago: false }, admin);
  assert.equal((await enviar({ email: 'beto@ex.com', remover: true })).status, 200);

  await call(`${adm}/encerrar`, {}, admin);
  assert.equal((await enviar({ dados: png })).status, 409);
  const [docAdmin, docAna, docBeto] = await Promise.all([admin, ana, beto].map(async (q) => (await call(`/boloes/${id}/documento`, null, q)).text));
  for (const doc of [docAdmin, docAna]) assert.equal(doc.split('<img').length - 1, 2);
  assert.ok(!docBeto.includes('<img') && docBeto.includes(linhas[0].hash));

  await call(`${adm}/arquivar`, { arquivar: true }, admin);
  assert.equal((await call(`${adm}/excluir`, { nome: bolao.nome }, admin)).status, 200);
  assert.equal(db.prepare('SELECT count(*) n FROM comprovantes').get().n, 0);
});

test('comprovante da aposta: só depois de encerrar, e todos do bolão abrem', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }, { email: 'beto@ex.com' }, { email: 'caio@ex.com' }] }, admin);
  const [ana, beto, caio] = [await login('ana@ex.com'), await login('beto@ex.com'), await login('caio@ex.com')];
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com', 'beto@ex.com'] }, admin)).json;
  const adm = `/api/admin/boloes/${id}`;
  const jpg = (s) => Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.from(s)]).toString('base64');
  const enviar = (corpo, quem = admin) => call(`${adm}/bilhete`, { nome: 'aposta.jpg', ...corpo }, quem);
  const bilhete = async (quem) => (await call(`/api/boloes/${id}`, null, quem)).json.bilhete;

  await assinar(id, { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true }, ana);
  await call(`${adm}/pix`, { email: 'ana@ex.com', pago: true }, admin);
  assert.equal((await enviar({ dados: jpg('a') })).status, 409); // votação aberta
  await call(`${adm}/encerrar`, {}, admin);
  const vazio = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com'] }, admin)).json.id;
  await call(`/api/admin/boloes/${vazio}/encerrar`, {}, admin);
  assert.equal((await call(`/api/admin/boloes/${vazio}/bilhete`, { dados: jpg('a') }, admin)).status, 409); // sem aposta definida

  assert.equal((await enviar({ dados: jpg('a') }, ana)).status, 403);
  for (const corpo of [{}, { dados: '' }, { dados: Buffer.from('<svg>').toString('base64') }]) assert.equal((await enviar(corpo)).status, 400);
  assert.equal(await bilhete(ana), null);
  const doc = async (quem) => (await call(`/boloes/${id}/documento`, null, quem)).text;
  const hashDe = (d) => d.match(/SHA-256 dos registros: <code>(\w+)/)[1];
  const antes = await doc(ana);
  assert.ok(!antes.includes('Comprovante da aposta'));
  assert.equal((await enviar({ dados: jpg('a') })).status, 200);
  const url = `/boloes/${id}/bilhetes/${(await bilhete(beto)).id}`;
  for (const [p, quem, status] of [[url, ana, 200], [`${url}/0`, beto, 200], [url, admin, 200], [`${url}/1`, ana, 404], [url, caio, 404], [url, null, 401]])
    assert.equal((await call(p, null, quem)).status, status, p);
  assert.equal((await call(url.replace(`/${id}/`, `/${vazio}/`), null, ana)).status, 404); // id de outro bolão

  for (const quem of [ana, beto, admin]) assert.ok((await doc(quem)).includes(`<img src="${url}/0"`));
  assert.equal(hashDe(await doc(ana)), hashDe(antes)); // anexar depois não muda o hash dos registros

  assert.equal((await enviar({ dados: jpg('b') })).status, 200); // troca
  assert.equal((await call(url, null, ana)).status, 404);
  await call(`${adm}/arquivar`, { arquivar: true }, admin);
  assert.equal((await enviar({ remover: true })).status, 409);
  await call(`${adm}/arquivar`, { arquivar: false }, admin);
  assert.equal((await enviar({ remover: true }, beto)).status, 403);
  assert.equal((await enviar({ remover: true })).status, 200);
  assert.equal(await bilhete(ana), null);
});

test('comprovante enviado pelo participante espera a aprovação do organizador', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }, { email: 'beto@ex.com' }] }, admin);
  const [ana, beto] = [await login('ana@ex.com'), await login('beto@ex.com')];
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com'] }, admin)).json;
  const adm = `/api/admin/boloes/${id}`;
  const png = (s) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(s)]).toString('base64');
  const enviar = (dados, quem = ana) => call(`/api/boloes/${id}/comprovante`, { dados, nome: 'pix.png', email: 'admin@ex.com' }, quem);
  const ver = async (quem) => (await call(`/api/boloes/${id}`, null, quem)).json;
  const daAna = async () => (await ver(admin)).lista.find((p) => p.email === 'ana@ex.com');
  const avaliar = (cid, aprovar, quem = admin) => call(`${adm}/comprovante/avaliar`, { id: cid, aprovar }, quem);
  await assinar(id, { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true }, ana);

  assert.equal((await enviar(png('a'), beto)).status, 404); // fora do bolão
  assert.equal((await enviar(png('a'), admin)).status, 403); // organiza, mas não participa
  assert.equal((await enviar(png('a'))).status, 200);
  let p = await daAna();
  assert.deepEqual([p.pago, p.comprovante.situacao, (await ver(admin)).paraAprovar, (await ver(ana)).emAnalise, (await ver(ana)).paraAprovar], [false, 'pendente', 1, true, undefined]);
  assert.match((await call(`/boloes/${id}/documento`, null, admin)).text, /esperando sua aprovação[^<]*<\/strong> ana@ex\.com/);

  // trocou depois que o organizador abriu: a aprovação do antigo não vale
  await enviar(png('b'));
  assert.equal((await avaliar(p.comprovante.id, true)).status, 409);
  p = await daAna();
  assert.equal((await avaliar(p.comprovante.id, true, ana)).status, 403);
  assert.equal((await avaliar(p.comprovante.id, false)).status, 200);
  assert.equal((await daAna()).comprovante, undefined);
  assert.equal((await ver(ana)).comprovante.situacao, 'recusado');
  assert.equal((await call(`/boloes/${id}/comprovantes/${p.comprovante.id}`, null, admin)).status, 404);

  await enviar(png('c'));
  p = await daAna();
  assert.equal((await avaliar(p.comprovante.id, true)).status, 200);
  p = await daAna();
  assert.deepEqual([p.pago, p.comprovante.situacao], [true, 'aprovado']);
  assert.equal((await enviar(png('d'))).status, 409); // aprovado não troca nem remove
  assert.equal((await enviar('')).status, 409);
  await call(`${adm}/pix`, { email: 'ana@ex.com', pago: false }, admin);
  assert.equal((await daAna()).comprovante.situacao, 'pendente');

  // pago sem comprovante: a pessoa pode enviar, mas ele só entra no documento se for aprovado
  assert.equal((await enviar('')).status, 400); // vazio é erro, não remoção
  assert.equal((await daAna()).comprovante.situacao, 'pendente');
  assert.equal((await call(`/api/boloes/${id}/comprovante`, { remover: true }, ana)).status, 200);
  assert.equal((await daAna()).comprovante, undefined);
  await call(`${adm}/pix`, { email: 'ana@ex.com', pago: true }, admin);
  await enviar(png('e'));
  const imagens = async () => (await call(`/boloes/${id}/documento`, null, admin)).text.split('<img').length - 1;
  assert.equal(await imagens(), 0);
  await avaliar((await daAna()).comprovante.id, true);
  assert.equal(await imagens(), 1);

  // o que o organizador anexou já vale, e a pessoa não mexe
  await call(`${adm}/comprovante`, { email: 'ana@ex.com', dados: png('f') }, admin);
  assert.equal((await ver(ana)).comprovante.situacao, 'aprovado');
  assert.equal((await enviar(png('g'))).status, 409);
  await call(`${adm}/encerrar`, {}, admin);
  assert.equal((await enviar(png('h'))).status, 409);
  assert.match((await call(`/boloes/${id}/documento`, null, ana)).text, /Anexado pelo organizador/);
});

test('sobra: cada confirmado vê quanto recebe de volta', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  const { id } = (await call('/api/admin/boloes', { ...bolao, dezenas: 6, cota: '10,00', cotistas: 1, membros: ['admin@ex.com'] }, admin)).json;
  await assinar(id, { nome: 'Admin da Silva', cpf: '529.982.247-25', dezenas: [1, 2, 3, 4, 5, 6], aceito: true }, admin);
  await call(`/api/admin/boloes/${id}/pix`, { email: 'admin@ex.com', pago: true }, admin);
  await call(`/api/admin/boloes/${id}/encerrar`, {}, admin);
  assert.deepEqual((await call(`/api/boloes/${id}`, null, admin)).json.acerto, { falta: 0, sobra: 400, cada: 400 });
  assert.ok((await call(`/boloes/${id}/documento`, null, admin)).text.includes('recebe de volta R$ 4,00'));
});

test('arquivar esconde dos participantes; excluir de vez exige arquivar e repetir o nome', async (t) => {
  const { call, login, assinar } = await subir(t);
  const admin = await login('admin@ex.com');
  await call('/api/admin/pessoas', { pessoas: [{ email: 'ana@ex.com' }] }, admin);
  const ana = await login('ana@ex.com');
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['ana@ex.com'] }, admin)).json;
  const adm = `/api/admin/boloes/${id}`;
  const voto = { nome: 'Ana da Silva', cpf: '529.982.247-25', dezenas: dez, aceito: true };
  assert.equal((await assinar(id, voto, ana)).status, 200);
  assert.equal((await call(`${adm}/excluir`, { nome: bolao.nome }, admin)).status, 409); // ainda não arquivado

  assert.equal((await call(`${adm}/arquivar`, { arquivar: true }, ana)).status, 403);
  assert.equal((await call(`${adm}/arquivar`, { arquivar: true }, admin)).status, 200);
  assert.deepEqual((await call('/api/eu', null, ana)).json.boloes, []);
  for (const p of [`/api/boloes/${id}`, `/boloes/${id}/documento`]) assert.equal((await call(p, null, ana)).status, 404);
  assert.equal((await call(`/api/boloes/${id}/assinar`, voto, ana)).status, 404);
  assert.equal((await call('/api/eu', null, admin)).json.boloes[0].arquivado, true);
  for (const [r, body] of [['pix', { email: 'ana@ex.com', pago: true }], ['encerrar', {}], ['membros', {}]])
    assert.equal((await call(`${adm}/${r}`, body, admin)).status, 409);

  assert.equal((await call(`${adm}/arquivar`, { arquivar: false }, admin)).status, 200);
  assert.deepEqual((await call(`/api/boloes/${id}`, null, ana)).json.minha.dezenas, dez); // voto intacto

  await call(`${adm}/arquivar`, { arquivar: true }, admin);
  assert.equal((await call(`${adm}/excluir`, { nome: 'outro' }, admin)).status, 400);
  assert.equal((await call(`${adm}/excluir`, { nome: bolao.nome }, admin)).status, 200);
  assert.equal((await call(`/api/boloes/${id}`, null, admin)).status, 404);
  assert.equal((await call('/api/admin/pessoas/remover', { email: 'ana@ex.com' }, admin)).status, 200);
});

test('o bolão encerra sozinho no prazo', async (t) => {
  let agora = new Date();
  const { call, login } = await subir(t, { now: () => agora });
  let admin = await login('admin@ex.com');
  const { id } = (await call('/api/admin/boloes', { ...bolao, membros: ['admin@ex.com'] }, admin)).json;
  assert.equal((await call(`/api/boloes/${id}`, null, admin)).json.encerrado, false);
  agora = new Date('2099-01-01T03:00:00Z');
  admin = await login('admin@ex.com');
  assert.equal((await call(`/api/boloes/${id}`, null, admin)).json.encerrado, true);
  assert.equal((await call(`/api/admin/boloes/${id}/pix`, { email: 'admin@ex.com', pago: true }, admin)).status, 409);
});
