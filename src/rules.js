import { createHash } from 'node:crypto';

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/**
 * Loterias aceitas: dezenas de 1 a `max`; a aposta pode ter de `min` a `ate` dezenas.
 * `preco` é a aposta simples (de `min` dezenas), em centavos. Valores da Caixa conferidos em 23/12/2026;
 * se houver reajuste, basta mudar aqui: o preço das apostas maiores é calculado.
 */
export const MODALIDADES = {
  mega: { nome: 'Mega-Sena', max: 60, min: 6, ate: 20, preco: 600, faixas: 'sena, quina ou quadra' },
  quina: { nome: 'Quina', max: 80, min: 5, ate: 15, preco: 300, faixas: 'quina, quadra, terno ou duque' },
  lotofacil: { nome: 'Lotofácil', max: 25, min: 15, ate: 20, preco: 350, faixas: 'de 11 a 15 acertos' },
  dupla: { nome: 'Dupla Sena', max: 50, min: 6, ate: 15, preco: 300, faixas: 'sena, quina, quadra ou terno, nos dois sorteios' },
};

/** Preço do bilhete em centavos: a aposta simples vezes as combinações de `min` dezenas que cabem nele. */
export function precoAposta(modalidade, dezenas) {
  const { min, preco } = MODALIDADES[modalidade];
  let combinacoes = 1;
  for (let i = 1; i <= dezenas - min; i++) combinacoes = (combinacoes * (min + i)) / i;
  return combinacoes * preco;
}

export const FONTE_PADRAO =
  'o número do 1º prêmio da primeira extração da Loteria Federal realizada após o encerramento da votação';

/** 126000 -> "R$ 1.260,00". Formatado à mão porque entra no texto assinado e não pode variar com o ambiente. */
export const reais = (c) => `R$ ${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+$)/g, '.')},${String(c % 100).padStart(2, '0')}`;

/** Versão do termo usada nos bolões novos. Cada bolão guarda a sua, para um texto novo não invalidar o que já foi assinado. */
export const VERSAO_TERMO = 3;

/**
 * Semente do desempate a partir da versão 3: o instante do encerramento no horário de Brasília (UTC-3), só com números
 * e com milissegundos. 28/12/2026 às 18:00:03,482 -> "20261228180003482". O termo descreve este formato.
 */
export const sementeDe = (d) => new Date(d.getTime() - 3 * 3600_000).toISOString().replace(/\D/g, '');

/**
 * Texto que o participante assina. Mudar uma versão existente invalida as assinaturas dela:
 * para mudar o texto, crie outra versão.
 */
export const termOf = (p) => [
  `Os participantes identificados neste documento adquirem em conjunto uma aposta da ${p.concurso} com ${p.dezenas} dezenas.`,
  `Cada participante paga R$ ${p.cota} ao organizador, ${p.organizador}, por Pix, antes do encerramento da votação.`,
  ...(p.versao >= 2 ? [`O bilhete de ${p.dezenas} dezenas custa ${reais(p.valor)}, e a cota foi calculada para ${p.cotistas} ${p.cotistas === 1 ? 'pessoa' : 'pessoas'}. Se o valor pago pelos participantes confirmados não cobrir o bilhete, a diferença é dividida igualmente entre todos eles, que a pagam ao organizador por Pix antes do registro da aposta. Se sobrar dinheiro, a sobra também é dividida igualmente entre todos eles, e o organizador a devolve por Pix, desprezadas as frações de centavo.`] : []),
  `É participante quem assinar este termo e tiver o Pix confirmado. Todos têm partes iguais da aposta e de qualquer prêmio (${MODALIDADES[p.modalidade].faixas}).`,
  'O organizador registra a aposta, guarda o comprovante e, se houver prêmio, recebe em nome de todos e repassa a parte de cada um. Essa parte pertence ao participante desde a compra, portanto não é doação.',
  ...(p.versao >= 3 ? [
    `Cada participante vota em ${p.dezenas} dezenas. Entram na aposta as ${p.dezenas} mais votadas.`,
    'Se dezenas empatarem na disputa pelas últimas vagas, quem decide é o horário do encerramento. Quando o organizador encerra a votação, o site grava a data e a hora daquele instante, com milissegundos, no horário de Brasília. O registro é feito uma única vez, e o site não permite alterá-lo. Se o prazo terminar antes disso, os votos ficam travados no prazo e, havendo empate, vale o instante em que o organizador confirmar o encerramento.',
    'A conta do desempate pode ser refeita por qualquer participante. A data e a hora são escritas só com números: 28/12/2026 às 18:00:03,482 vira 20261228180003482. Esse número é juntado a cada dezena empatada, sem zero à esquerda, como em 20261228180003482:7, e o método público SHA-256 transforma cada texto em um código. Os códigos são postos em ordem crescente, e as vagas ficam com as dezenas dos primeiros. O documento final mostra o horário e os códigos usados.',
  ] : [`Cada participante vota em ${p.dezenas} dezenas. Entram na aposta as ${p.dezenas} mais votadas. Empate na última vaga é resolvido pela ordem do SHA-256 de "semente:dezena", sendo a semente ${p.fonte}.`]),
  'Antes do sorteio, o organizador envia a todos a foto do comprovante da aposta.',
  'Os participantes aceitam a assinatura eletrônica por código enviado ao próprio e-mail como prova de identidade e concordância.',
];
export const termHashOf = (p) => sha256(termOf(p).join('\n'));

/**
 * Quanto faltou ou sobrou em relação ao bilhete e quanto cabe a cada confirmado, em centavos.
 * Arredonda a favor do bilhete: quem completa, para cima; quem recebe de volta, para baixo.
 */
export function acerto(b, confirmados) {
  const [r, c = '0'] = b.cota.split(',');
  const saldo = confirmados * (Number(r) * 100 + Number(c)) - b.valor;
  const falta = Math.max(0, -saldo);
  const sobra = Math.max(0, saldo);
  return { falta, sobra, cada: !confirmados ? 0 : falta ? Math.ceil(falta / confirmados) : Math.floor(sobra / confirmados) };
}

export function validCPF(v) {
  const c = String(v).replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = (n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    return ((s * 10) % 11) % 10;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

/** Reconhece e normaliza uma chave Pix. 11 dígitos que formam um CPF válido são CPF; celular pode vir com +55. */
export function chavePix(v) {
  const s = String(v ?? '').trim();
  const limpo = s.replace(/[\s().\-/]/g, '');
  if (s.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { tipo: 'E-mail', chave: s.toLowerCase() };
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s)) return { tipo: 'Chave aleatória', chave: s.toLowerCase() };
  if (/^\d{11}$/.test(limpo) && validCPF(limpo)) return { tipo: 'CPF', chave: limpo };
  if (/^(\+55)?[1-9]{2}9\d{8}$/.test(limpo)) return { tipo: 'Celular', chave: `+55${limpo.replace('+55', '')}` };
  if (/^[0-9A-Z]{12}\d{2}$/i.test(limpo)) return { tipo: 'CNPJ', chave: limpo.toUpperCase() };
  return null;
}

/** Tipo do arquivo pelos primeiros bytes, sem confiar no que o navegador disse. Só os aceitos como comprovante. */
export function tipoArquivo(b) {
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export function validNumbers(a, qtd = 10, max = 60) {
  return Array.isArray(a) && a.length === qtd && new Set(a).size === qtd &&
    a.every((n) => Number.isInteger(n) && n >= 1 && n <= max);
}

/** Os `qtd` mais votados. Empate na última vaga: ordem de sha256("semente:numero"). */
export function result(votes, seed, qtd = 10, max = 60) {
  const count = new Map();
  for (const v of votes) for (const n of v) count.set(n, (count.get(n) || 0) + 1);
  const tally = Array.from({ length: max }, (_, i) => ({ n: i + 1, votos: count.get(i + 1) || 0 }))
    .sort((a, b) => b.votos - a.votos || a.n - b.n);
  if (!votes.length) return { tally, escolhidos: null, empate: [] };

  const corte = tally[qtd - 1].votos;
  const acima = tally.filter((t) => t.votos > corte).map((t) => t.n);
  const noCorte = tally.filter((t) => t.votos === corte).map((t) => t.n);
  const vagas = qtd - acima.length;
  const empate = noCorte.length > vagas ? noCorte : [];
  if (empate.length && !seed) return { tally, escolhidos: null, empate };

  const desempatados = empate.length
    ? [...noCorte].sort((a, b) => sha256(`${seed}:${a}`).localeCompare(sha256(`${seed}:${b}`)))
    : noCorte;
  const escolhidos = [...acima, ...desempatados.slice(0, vagas)].sort((a, b) => a - b);
  return { tally, escolhidos, empate };
}
