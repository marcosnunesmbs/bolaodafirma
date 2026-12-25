import { MODALIDADES, reais, sha256 } from './rules.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const data = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const dataCurta = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).replace(', ', ' às ');
const dz = (n) => String(n).padStart(2, '0');
const lista = (a) => a.map(dz).join(', ');
const fmtCPF = (c) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

// mesmas cores de web/src/style.css; colunas do volante de cada loteria
const VISUAL = { mega: { cor: '#16754b', colunas: 10 }, quina: { cor: '#5a2a92', colunas: 10 },
  lotofacil: { cor: '#a01a78', colunas: 5 }, dupla: { cor: '#a8202f', colunas: 10 } };

const TREVO = `<svg class="trevo" viewBox="-24 -24 48 48" fill="currentColor" aria-hidden="true">${[45, 135, 225, 315].map((g) =>
  `<path transform="rotate(${g})" d="M0-1.5C-9-8-10.5-13-9-17c1.6-4 7-4.5 9-.5 2-4 7.4-3.5 9 .5 1.5 4 0 9-9 15.5z"/>`).join('')}</svg>`;
const GUILHOCHE = `<svg class="guilhoche" viewBox="0 0 300 80" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor" stroke-width=".7" aria-hidden="true">${
  Array.from({ length: 14 }, (_, i) => `<path d="M0 ${40 + i * 3}C70 ${-50 + i * 9} 130 ${140 - i * 9} 200 ${30 + i * 2}S280 ${-20 + i * 8} 300 ${i * 6}"/>`).join('')}</svg>`;
const RISCO = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 12 30 5 6 19 35 10 5 27 36 18 7 34 35 26 14 37 33 33"/></svg>';

const bolas = (nums, classe = '') => `<span class="bolas ${classe}">${nums.map((n) => `<b>${dz(n)}</b>`).join(' ')}</span>`;

const CSS = `@font-face{font-family:Barlow;font-weight:400;src:url(/fonts/barlow-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:Barlow;font-weight:600 700;src:url(/fonts/barlow-latin-600-normal.woff2) format("woff2")}
@font-face{font-family:"Barlow Condensed";font-style:italic;font-weight:800;src:url(/fonts/barlow-condensed-latin-800-italic.woff2) format("woff2")}
@page{size:A4;margin:12mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#edf2ef;color:#12241d;font:13px/1.45 Barlow,"Segoe UI",system-ui,sans-serif}
.folha{max-width:820px;margin:20px auto;padding:24px;background:#fff;border-radius:12px;box-shadow:0 6px 24px #0b3b2c1f}
h1,h2,h3,p,ol,ul,dl,dd{margin:0}h2{font-size:16px;line-height:1.3;color:var(--cor);break-after:avoid}h3{font-size:14px}
.bloco{margin-top:22px}.bloco>*+*{margin-top:9px}small,.suave{color:#52645b}small{font-size:11.5px}
.trevo{flex:none;width:52px}.loteria{font:italic 800 30px/1 "Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase}
.topo{position:relative;overflow:hidden;display:flex;align-items:center;gap:16px;padding:18px 20px;border-radius:10px 10px 0 0;background:var(--cor);color:#fff}
.topo>*{position:relative}.topo>div{min-width:0;overflow-wrap:anywhere}.topo h1{font-size:19px;line-height:1.25}.topo .guilhoche{position:absolute;inset:0;width:100%;height:100%;opacity:.32;-webkit-mask:linear-gradient(90deg,#0000 45%,#000 75%);mask:linear-gradient(90deg,#0000 45%,#000 75%)}
.dados{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 18px;padding:13px 20px;border:1px solid #d3ddd7;border-top:0;border-radius:0 0 10px 10px}
.dados dt{font-size:11.5px;color:#52645b}.dados dd{font-weight:600;overflow-wrap:anywhere}
.aposta{display:flex;gap:22px;align-items:center;break-inside:avoid;padding:18px 20px;border:1px solid #e3dcc2;border-radius:10px;background:#fbf7e9}
.grupo{flex:1;min-width:0}.grupo>*+*{margin-top:9px}
.bolas{display:inline-flex;flex-wrap:wrap;gap:4px}.bolas b{display:grid;place-items:center;width:25px;height:25px;border-radius:50%;background:var(--cor);color:#fff;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums}
.bolas.grandes{gap:7px}.bolas.grandes b{width:42px;height:42px;font-size:18px;background:radial-gradient(circle at 34% 26%,color-mix(in srgb,var(--cor) 62%,#fff),var(--cor) 46%,color-mix(in srgb,var(--cor) 72%,#000))}
.bolas.fora b{background:#dbe2de;color:#33473e}
.volante{flex:none;display:grid;grid-template-columns:repeat(var(--colunas),21px);gap:3px}
.volante span{position:relative;display:grid;place-items:center;height:21px;border:1px solid color-mix(in srgb,var(--cor) 45%,#fff);border-radius:4px;background:#fffdf5;color:#686455;font-size:10px;font-variant-numeric:tabular-nums}
.volante .marcada{color:#fff;font-weight:600}.volante svg{position:absolute;inset:-1px;width:21px;height:21px}.volante path{fill:none;stroke:color-mix(in srgb,var(--cor) 60%,#000);stroke-width:8;stroke-linecap:round;stroke-linejoin:round}.volante i{position:relative;font-style:normal}
.nota{padding:9px 13px;border-left:4px solid var(--cor);border-radius:4px;background:color-mix(in srgb,var(--cor) 8%,#fff);break-inside:avoid}
.nota ol{margin-top:5px}ol{padding-left:20px}.termo{display:grid;gap:5px}.termo li{break-inside:avoid}.termo li::marker,.nota li::marker{color:var(--cor);font-weight:600}
code{font:11px/1.4 Consolas,ui-monospace,monospace;word-break:break-all}
table{border-collapse:collapse;width:100%}tr{break-inside:avoid}td,th{padding:7px 9px;text-align:left;vertical-align:top;border-bottom:1px solid #d3ddd7}
.pessoas{table-layout:fixed}.pessoas th{background:var(--cor);color:#fff;font-weight:600}.pessoas td{overflow-wrap:anywhere}.pessoas tr:nth-child(even) td{background:#f5f8f6}
.pix{break-inside:avoid}.pix .dados{border-top:1px solid #d3ddd7;border-radius:10px}
.votos{display:grid;gap:6px}.votos div{display:flex;gap:12px;align-items:center;break-inside:avoid}.votos dt{flex:none;width:58px;font-weight:600}
.pagina{break-before:page;padding-top:22px;border-top:3px solid var(--cor)}
.registro{break-inside:avoid;border:1px solid #d3ddd7;border-radius:10px;overflow:hidden}.registro header{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between;padding:8px 12px;background:color-mix(in srgb,var(--cor) 10%,#fff);border-left:4px solid var(--cor)}
.registro th{width:200px;font-weight:600;color:#33473e}.registro td{overflow-wrap:anywhere}.registro td,.registro th{padding:5px 12px}.registro tr:last-child>*{border-bottom:0}
.selo{padding:2px 10px;border-radius:99px;font-size:11.5px;font-weight:600;background:#e2eae5;color:#33473e}.selo.ok{background:#d3f0e0;color:#0d5636}.selo.erro{background:#b3261e;color:#fff}
.comprovantes{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}.comprovantes.um{grid-template-columns:1fr}figure{margin:0;break-inside:avoid;border:1px solid #d3ddd7;border-radius:10px;overflow:hidden}
figcaption{padding:7px 12px;background:color-mix(in srgb,var(--cor) 10%,#fff);border-left:4px solid var(--cor)}figure img{display:block;max-width:100%;max-height:150mm;margin:0 auto}.um img{max-height:205mm}
.imprimir{display:block;margin:20px auto 0;padding:9px 18px;border:0;border-radius:9px;background:var(--cor);color:#fff;font:inherit;font-weight:600;font-size:14px;cursor:pointer}
.previa{max-width:820px;margin:14px auto 0;padding:10px 16px;border-radius:9px;background:#ffe9a8;color:#5c4300;text-align:center}
.marca{position:fixed;inset:0;z-index:1;display:grid;place-items:center;pointer-events:none;font:italic 800 150px/1 "Barlow Condensed","Arial Narrow",sans-serif;color:#b3261e;opacity:.13;rotate:-28deg}
@media screen and (max-width:640px){.marca{font-size:90px}}
@media screen and (max-width:640px){.folha{margin:12px 0 0;padding:14px;border-radius:0}.dados{grid-template-columns:1fr 1fr}.comprovantes{grid-template-columns:1fr}.aposta{flex-direction:column;align-items:flex-start;padding:14px}.rolar{overflow-x:auto}.pessoas{min-width:600px}.registro th{width:120px}}
@media print{body{background:none}.folha{max-width:none;margin:0;padding:0;box-shadow:none}.imprimir{display:none}.pagina{padding-top:0;border:0}}`;

export function documentHTML({ preview = false, title, contest, modalidade, dezenas, cota, valor, sorteio, encerrado, term, people, unsigned = [], pending = [], result, seed, settlement,
  organizer, pix, ticket, termHash, hash }) {
  const { nome: loteria, max } = MODALIDADES[modalidade];
  const { cor, colunas } = VISUAL[modalidade];
  const confirmados = people.filter((p) => p.pago);
  const pendentes = people.filter((p) => !p.pago);
  const escolhidos = result.escolhidos || [];
  const comprovantes = [...people, ...unsigned.map((p) => ({ ...p, semAssinar: true }))]
    .flatMap((p) => (p.receipt?.pages || []).map((url, i, a) => ({ name: p.name, semAssinar: p.semAssinar, url, n: i + 1, total: a.length })));
  const linha = (p) => `<tr><td><strong>${esc(p.name)}</strong><br><small>${esc(p.email)}</small></td><td>${esc(fmtCPF(p.cpf))}</td>
    <td>${data(p.at)}<br><small>IP ${esc(p.ip)}</small></td><td>${bolas(p.numbers)}</td></tr>`;
  const registro = ({ name, email, at, ip, pago, receipt, audit: a }) => `<section class="registro"><header><h3>${esc(name)}</h3>${
    a.matches === null ? '<span class="selo">Sem comparação</span>' : a.matches ? '<span class="selo ok">Confere</span>' : '<span class="selo erro">Não confere</span>'}</header><table>
<tr><th>E-mail que recebeu o código</th><td>${esc(email)}</td></tr>
${a.full ? `<tr><th>Entrou com o código em</th><td>${a.login ? `${data(a.login.at)}, IP ${esc(a.login.ip)}` : 'Sem registro'}</td></tr>` : ''}
<tr><th>Assinou em (Brasília)</th><td>${data(at)}${a.full ? `, IP ${esc(ip)}` : ''}${a.times > 1 ? `. Assinou ${a.times} vezes; vale a última.` : ''}</td></tr>
${a.full ? `<tr><th>Aparelho e navegador</th><td>${esc(a.agent || 'Não informado')}</td></tr>` : ''}
<tr><th>Pix</th><td>${pago ? 'Confirmado pelo organizador' : 'Não confirmado'}</td></tr>
${receipt ? `<tr><th>Comprovante do Pix</th><td>${receipt.own ? `Enviado pelo participante em ${data(receipt.at)} e aprovado pelo organizador` : `Anexado pelo organizador em ${data(receipt.at)}`}<br><small>SHA-256 do arquivo: <code>${receipt.hash}</code></small></td></tr>` : ''}
<tr><th>Código da assinatura</th><td><code>${a.code}</code></td></tr>
<tr><th>Texto que gera o código</th><td><code>${esc(a.text)}</code></td></tr>
<tr><th>Conferência</th><td>${a.matches === null ? 'Sem registro da hora da assinatura para comparar' : a.matches
    ? 'Confere com o código gravado na hora da assinatura' : '<strong>NÃO CONFERE com o código gravado na hora da assinatura</strong>'}</td></tr></table></section>`;
  const volante = `<div class="volante" aria-hidden="true">${Array.from({ length: max }, (_, i) => i + 1).map((n) =>
    (escolhidos.includes(n) ? `<span class="marcada">${RISCO}<i>${dz(n)}</i></span>` : `<span>${dz(n)}</span>`)).join('')}</div>`;
  const votados = result.tally.filter((t) => t.votos);
  const votos = [...new Set(votados.map((t) => t.votos))].map((v) => {
    const nums = votados.filter((t) => t.votos === v).map((t) => t.n);
    const dentro = nums.filter((n) => escolhidos.includes(n));
    const fora = nums.filter((n) => !escolhidos.includes(n));
    return `<div><dt>${v} ${v === 1 ? 'voto' : 'votos'}</dt><dd>${[dentro.length && bolas(dentro), fora.length && bolas(fora, escolhidos.length ? 'fora' : '')].filter(Boolean).join(' ')}</dd></div>`;
  }).join('');
  // a indicação da conta no item 2 (o do Pix) fica fora de termOf(): dentro dele, mudaria o hash e invalidaria as assinaturas
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${preview ? 'Prévia: ' : ''}${esc(title)}</title>
<style>:root{--cor:${cor};--colunas:${colunas}}${CSS}</style></head><body>
${preview ? `<div class="marca" aria-hidden="true">PRÉVIA</div>
<p class="previa"><strong>Prévia: não vale como documento final.</strong> É o que sairia se a votação encerrasse agora. Só você vê.</p>` : '<button class="imprimir" onclick="print()">Imprimir ou salvar em PDF</button>'}
<main class="folha">
<header class="topo">${GUILHOCHE}${TREVO}<div><p class="loteria">${esc(loteria)}</p><h1>${esc(title)}</h1><p>${esc(contest)}</p></div></header>
<dl class="dados">
<div><dt>Organizador</dt><dd>${esc(organizer)}</dd></div><div><dt>Bilhete de ${dezenas} dezenas</dt><dd>${reais(valor)}</dd></div><div><dt>Cota</dt><dd>R$ ${esc(cota)}</dd></div>
<div><dt>Participantes confirmados</dt><dd>${confirmados.length}</dd></div><div><dt>${preview ? 'Votação até' : 'Votação encerrada em'}</dt><dd>${dataCurta(encerrado)}</dd></div><div><dt>Sorteio</dt><dd>${sorteio ? dataCurta(sorteio) : 'Não informado'}</dd></div></dl>
<section class="bloco"><div class="aposta"><div class="grupo"><h2>Aposta do grupo</h2>
${escolhidos.length ? bolas(escolhidos, 'grandes') : `<p><strong>${result.empate.length ? 'Aguardando desempate' : 'Nenhum voto confirmado'}</strong></p>${
  result.empate.length ? `<p>Empate entre ${lista(result.empate)}${preview ? '. O encerramento decide quais entram' : ''}.</p>` : preview ? '<p>Só contam os votos de quem assinou e está com o Pix confirmado.</p>' : ''}`}
${confirmados.length ? `<p class="suave">Cada participante confirmado tem 1/${confirmados.length} da aposta.</p>` : ''}</div>${volante}</div>
${seed && result.empate.length ? `<div class="nota"><strong>Desempate</strong> entre ${lista(result.empate)}, com a semente ${esc(seed)}. Códigos SHA-256, em ordem crescente:
<ol>${result.empate.map((n) => [sha256(`${seed}:${n}`), n]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([c, n]) =>
    `<li>${dz(n)}${escolhidos.includes(n) ? ' (entrou)' : ''}: <code>${c}</code></li>`).join('')}</ol></div>` : ''}
${settlement?.cada ? `<p class="nota">${settlement.falta ? `Faltaram ${reais(settlement.falta)} para o bilhete. Cada participante confirmado completa` : `Sobraram ${reais(settlement.sobra)} do bilhete. Cada participante confirmado recebe de volta`} ${reais(settlement.cada)}.</p>` : ''}</section>
<section class="bloco"><h2>Participantes confirmados (${confirmados.length})</h2>
<div class="rolar"><table class="pessoas"><colgroup><col style="width:30%"><col style="width:17%"><col style="width:20%"><col></colgroup><thead><tr><th>Participante</th><th>CPF</th><th>Assinado em (Brasília)</th><th>Voto</th></tr></thead><tbody>${confirmados.map(linha).join('')}</tbody></table></div>
${pendentes.length ? `<p><strong>Assinaram sem Pix confirmado e não participam:</strong> ${pendentes.map((p) => esc(p.name)).join(', ')}.</p>` : ''}
${pending.length ? `<p class="nota"><strong>Comprovantes esperando sua aprovação, ainda fora do documento:</strong> ${pending.map(esc).join(', ')}.</p>` : ''}
${unsigned.length ? `<p class="nota"><strong>${preview ? 'Pagaram, mas ainda não assinaram o termo, e por isso não entram' : 'Pagaram, mas não assinaram o termo, e por isso não participam'}:</strong> ${unsigned.map((p) => esc(p.name)).join(', ')}.</p>` : ''}</section>
${pix ? `<section class="bloco pix"><h2>Pagamento das cotas</h2>
<p>As cotas, de R$ ${esc(cota)} cada, foram pagas por Pix para a chave abaixo, indicada pelo organizador, ${esc(organizer)}. Foi o organizador quem conferiu e confirmou cada pagamento.</p>
<dl class="dados"><div><dt>Chave Pix${pix.tipo ? ` (${esc(pix.tipo)})` : ''}</dt><dd>${esc(pix.chave)}</dd></div><div><dt>Titular da conta</dt><dd>${esc(pix.nome || 'Não informado')}</dd></div><div><dt>Banco</dt><dd>${esc(pix.banco || 'Não informado')}</dd></div></dl></section>`
    : preview ? '<p class="nota bloco">Sem chave Pix cadastrada, o documento não mostra para onde as cotas foram pagas. Dá para informar em Ajustes, antes de encerrar.</p>' : ''}
${votos ? `<section class="bloco"><h2>Votos por dezena</h2><dl class="votos">${votos}</dl>${escolhidos.length ? '<p><small>Em cinza, as que ficaram de fora da aposta.</small></p>' : ''}</section>` : ''}
<section class="bloco"><h2>Termo</h2><ol class="termo">${term.map((t, i) => `<li>${esc(t)}${pix && i === 1 ? ' <span class="suave">(conta indicada acima)</span>' : ''}</li>`).join('')}</ol>
<p><small>${pix ? 'O trecho em cinza no item 2 é uma indicação deste documento e não faz parte do texto assinado.<br>' : ''}SHA-256 do termo: <code>${termHash}</code>${preview ? '' : `<br>SHA-256 dos registros: <code>${hash}</code>`}</small></p></section>
${ticket ? `<section class="bloco pagina"><h2>Comprovante da aposta</h2>
<p>Anexado pelo organizador em ${data(ticket.at)} (Brasília), depois do encerramento da votação.</p>
<div class="comprovantes${ticket.pages.length > 1 ? '' : ' um'}">${ticket.pages.map((url, i, a) => `<figure>${a.length > 1 ? `<figcaption>Página ${i + 1} de ${a.length}</figcaption>` : ''}<img src="${esc(url)}" alt="Comprovante da aposta"></figure>`).join('')}</div>
<p><small>SHA-256 do arquivo: <code>${ticket.hash}</code><br>Este arquivo não entra no SHA-256 dos registros, que cobre só o que ficou travado no encerramento.</small></p></section>` : ''}
<section class="bloco pagina"><h2>Registro das assinaturas</h2>
<p>Cada pessoa entrou com um código enviado ao próprio e-mail, leu o termo e assinou. Na hora, o site gravou um código que junta o nome, as dezenas e o termo assinado. Se algum deles mudasse depois, o código seria outro.</p>
<p>Para conferir por conta própria, cole o "texto que gera o código" em qualquer calculadora de SHA-256: o resultado tem de ser igual ao código da assinatura. A última parte do texto é o SHA-256 do termo, igual para todos.</p>
${people.map(registro).join('')}</section>
${comprovantes.length ? `<section class="bloco pagina"><h2>Comprovantes do Pix</h2>
<p class="suave">Anexados ou aprovados pelo organizador. Cada participante vê só o próprio comprovante.</p>
<div class="comprovantes">${comprovantes.map((c) => `<figure><figcaption><strong>${esc(c.name)}</strong>${c.total > 1 ? `, página ${c.n} de ${c.total}` : ''}${c.semAssinar ? ' (não assinou o termo)' : ''}</figcaption><img src="${esc(c.url)}" alt="Comprovante do Pix de ${esc(c.name)}"></figure>`).join('')}</div></section>` : ''}
</main></body></html>`;
}
