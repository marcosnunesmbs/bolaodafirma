// Contas de dinheiro sempre em centavos inteiros. Sem React, para ser testado com node --test.

/** "63,00" ou "63" -> 6300 */
export function centavos(texto) {
  const m = /^(\d{1,6})(?:,(\d{2}))?$/.exec(String(texto).trim());
  return m ? Number(m[1]) * 100 + Number(m[2] || 0) : null;
}
/** 6300 -> "63,00", no formato em que a cota é gravada */
export const textoCota = (c) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;
/** 126000 -> "R$ 1.260,00" */
export const reais = (c) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Arredonda para cima, para a soma das cotas sempre cobrir o bilhete. */
export const cotaPara = (valor, pessoas) => Math.ceil(valor / pessoas);
/** Bolões antigos não guardavam para quantas pessoas a cota foi calculada: deduz pelo valor. */
export const pessoasDaCota = (b) => b.cotistas || Math.max(1, Math.round(b.valor / (centavos(b.cota) || b.valor)));
