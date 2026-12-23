import { reais, sha256 } from './rules.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const data = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const dz = (a) => a.map((n) => String(n).padStart(2, '0')).join(' - ');
const fmtCPF = (c) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

export function documentHTML({ title, contest, term, people, result, seed, settlement, organizer, termHash, hash }) {
  const confirmados = people.filter((p) => p.pago);
  const pendentes = people.filter((p) => !p.pago);
  const linha = (p) => `<tr><td>${esc(p.name)}<br><small>${esc(p.email)}</small></td><td>${esc(fmtCPF(p.cpf))}</td>
    <td>${data(p.at)}<br><small>IP ${esc(p.ip)}</small></td><td>${dz(p.numbers)}</td></tr>`;
  const registro = ({ name, email, at, ip, pago, audit: a }) => `<section><h3>${esc(name)}</h3><table>
<tr><th>E-mail que recebeu o código</th><td>${esc(email)}</td></tr>
${a.full ? `<tr><th>Entrou com o código em</th><td>${a.login ? `${data(a.login.at)}, IP ${esc(a.login.ip)}` : 'Sem registro'}</td></tr>` : ''}
<tr><th>Assinou em (Brasília)</th><td>${data(at)}${a.full ? `, IP ${esc(ip)}` : ''}${a.times > 1 ? `. Assinou ${a.times} vezes; vale a última.` : ''}</td></tr>
${a.full ? `<tr><th>Aparelho e navegador</th><td>${esc(a.agent || 'Não informado')}</td></tr>` : ''}
<tr><th>Pix</th><td>${pago ? 'Confirmado pelo organizador' : 'Não confirmado'}</td></tr>
<tr><th>Código da assinatura</th><td><code>${a.code}</code></td></tr>
<tr><th>Texto que gera o código</th><td><code>${esc(a.text)}</code></td></tr>
<tr><th>Conferência</th><td>${a.matches === null ? 'Sem registro da hora da assinatura para comparar' : a.matches
    ? 'Confere com o código gravado na hora da assinatura' : '<strong>NÃO CONFERE com o código gravado na hora da assinatura</strong>'}</td></tr></table></section>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:13px/1.5 system-ui,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#111}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px;text-align:left;vertical-align:top}
.aposta{font-size:22px;font-weight:700}code{word-break:break-all}tr,section{break-inside:avoid}.pagina{break-before:page}section th{width:210px}</style></head><body>
<h1>${esc(title)}</h1><p>${esc(contest)}<br>Organizador: ${esc(organizer)}</p>
<h2>Aposta do grupo</h2>
<p class="aposta">${result.escolhidos ? dz(result.escolhidos) : 'Aguardando desempate'}</p>
${seed && result.empate.length ? `<p>Desempate entre ${dz(result.empate)} com a semente ${esc(seed)}. Códigos SHA-256, em ordem crescente:</p>
<ol>${result.empate.map((n) => [sha256(`${seed}:${n}`), n]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([c, n]) =>
    `<li>${dz([n])}${result.escolhidos.includes(n) ? ' (entrou)' : ''}: <code>${c}</code></li>`).join('')}</ol>` : ''}
${settlement?.cada ? `<p>${settlement.falta ? `Faltaram ${reais(settlement.falta)} para o bilhete. Cada participante confirmado completa` : `Sobraram ${reais(settlement.sobra)} do bilhete. Cada participante confirmado recebe de volta`} ${reais(settlement.cada)}.</p>` : ''}
<h2>Termo</h2><ol>${term.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
<h2>Participantes confirmados (${confirmados.length}), cada um com 1/${confirmados.length || 1}</h2>
<table><tr><th>Participante</th><th>CPF</th><th>Assinado em (Brasília)</th><th>Voto</th></tr>${confirmados.map(linha).join('')}</table>
${pendentes.length ? `<h2>Assinaram sem Pix confirmado (não participam)</h2><ul>${pendentes.map((p) => `<li>${esc(p.name)}</li>`).join('')}</ul>` : ''}
<h2>Votos por dezena</h2><p>${result.tally.filter((t) => t.votos).map((t) => `${dz([t.n])}: ${t.votos}`).join(' | ')}</p>
<p><small>SHA-256 do termo: <code>${termHash}</code><br>SHA-256 dos registros: <code>${hash}</code></small></p>
<h2 class="pagina">Registro das assinaturas</h2>
<p>Cada pessoa entrou com um código enviado ao próprio e-mail, leu o termo e assinou. Na hora, o site gravou um código que junta o nome, as dezenas e o termo assinado. Se algum deles mudasse depois, o código seria outro.</p>
<p>Para conferir por conta própria, cole o "texto que gera o código" em qualquer calculadora de SHA-256: o resultado tem de ser igual ao código da assinatura. A última parte do texto é o SHA-256 do termo, igual para todos.</p>
${people.map(registro).join('')}
</body></html>`;
}
