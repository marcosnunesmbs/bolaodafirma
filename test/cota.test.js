import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centavos, cotaPara, pessoasDaCota, reais, textoCota } from '../web/src/cota.js';

test('cota: divide o bilhete e arredonda para cima', () => {
  assert.equal(textoCota(cotaPara(4000, 10)), '4,00');
  assert.equal(textoCota(cotaPara(126000, 20)), '63,00');
  assert.equal(textoCota(cotaPara(126000, 11)), '114,55');
  for (let n = 1; n <= 300; n++) assert.ok(cotaPara(75600, n) * n >= 75600);
  assert.equal(centavos('63'), 6300);
  assert.equal(centavos('63,05'), 6305);
  assert.equal(centavos('63,5'), null);
  assert.equal(reais(126000), 'R$ 1.260,00');
  assert.equal(pessoasDaCota({ valor: 126000, cota: '63,00', cotistas: null }), 20);
  assert.equal(pessoasDaCota({ valor: 126000, cota: '63,00', cotistas: 7 }), 7);
});
