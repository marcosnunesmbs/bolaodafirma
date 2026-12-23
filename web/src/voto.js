// Lógica do volante, sem React, para poder ser testada com node --test.

/** Inteiro aleatório uniforme em [0, n). */
export function sortear(n) {
  const limite = Math.floor(2 ** 32 / n) * n;
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= limite);
  return b[0] % n;
}

/**
 * O voto em edição: `nums` são as dezenas marcadas e `auto` as que vieram da surpresinha.
 * A surpresinha nunca troca uma dezena escolhida à mão, a não ser que todas tenham sido.
 */
export const novoVoto = (nums = []) => ({ nums: [...nums], auto: [] });

export function alternar(voto, n, qtd) {
  if (voto.nums.includes(n)) return { nums: voto.nums.filter((x) => x !== n), auto: voto.auto.filter((x) => x !== n) };
  if (voto.nums.length >= qtd) return voto;
  return { ...voto, nums: [...voto.nums, n] };
}

export function surpresinha(voto, qtd, max, rnd = sortear) {
  const cheio = voto.nums.length >= qtd;
  const mantidas = !cheio ? voto.nums : voto.auto.length ? voto.nums.filter((n) => !voto.auto.includes(n)) : [];
  const livres = Array.from({ length: max }, (_, i) => i + 1).filter((n) => !mantidas.includes(n));
  const novas = [];
  while (mantidas.length + novas.length < qtd) novas.push(livres.splice(rnd(livres.length), 1)[0]);
  return { nums: [...mantidas, ...novas], auto: cheio ? novas : [...voto.auto, ...novas] };
}

export function rotuloSurpresinha(voto, qtd) {
  if (!voto.nums.length) return 'Surpresinha';
  if (voto.nums.length < qtd) return `Completar ${qtd - voto.nums.length}`;
  return voto.auto.length && voto.auto.length < qtd ? `Trocar as ${voto.auto.length} sorteadas` : 'Sortear outras';
}

export const mesmasDezenas = (a, b) => a.length === b.length && a.every((n) => b.includes(n));
