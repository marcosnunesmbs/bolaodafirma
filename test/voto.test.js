import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoVoto, alternar, surpresinha, rotuloSurpresinha } from '../web/src/voto.js';

test('surpresinha completa sem mexer no que foi escolhido à mão', () => {
  let v = novoVoto();
  for (const n of [7, 13, 22, 60]) v = alternar(v, n, 10);
  assert.equal(rotuloSurpresinha(v, 10), 'Completar 6');
  for (let i = 0; i < 200; i++) {
    v = surpresinha(v, 10, 60); // da segunda vez em diante, troca só as 6 sorteadas
    assert.equal(new Set(v.nums).size, 10);
    assert.ok(v.nums.every((n) => Number.isInteger(n) && n >= 1 && n <= 60));
    assert.deepEqual(v.nums.slice(0, 4), [7, 13, 22, 60]);
    assert.equal(v.auto.length, 6);
  }
  assert.equal(rotuloSurpresinha(v, 10), 'Trocar as 6 sorteadas');
  assert.equal(alternar(v, 61, 10), v); // cheio: não entra mais nenhuma
  const tirou = alternar(v, v.auto[0], 10);
  assert.equal(tirou.auto.length, 5);
});

test('surpresinha do zero, com tudo escolhido à mão e nos limites da loteria', () => {
  assert.equal(surpresinha(novoVoto(), 5, 80).nums.length, 5);
  const manual = novoVoto([1, 2, 3, 4, 5]);
  assert.equal(surpresinha(manual, 5, 80).auto.length, 5);
  assert.deepEqual(surpresinha(novoVoto(), 25, 25).nums.toSorted((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i + 1));
});
