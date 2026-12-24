/* Gráficos em SVG e HTML. Todos têm dica ao passar o mouse, uso por teclado e versão em tabela. Clicar abre os registros correspondentes. */
import { h, por, num, consulta, $ } from './nucleo.js';
import { movimento, calmo } from './movimento.js';

const anima = () => movimento.ligado && !calmo();
// Passa pelo clique em um link comum, para o CRM trocar de tela como em qualquer outro lugar.
const abrirRegistros = (href) => { if (!href) return; esconder(); const a = document.createElement('a'); a.href = href; document.body.append(a); a.click(); a.remove(); };

const NS = 'http://www.w3.org/2000/svg';
const no = (n, a = {}, pai) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); pai?.append(e); return e; };

/* Dica única, compartilhada. Os textos entram por textContent. */
let dica;
function mostrar(x, y, titulo, linhas, clicavel) {
  dica ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'dica' })); dica.replaceChildren();
  dica.append(Object.assign(document.createElement('span'), { className: 'dica-t', textContent: titulo }));
  for (const l of linhas) { const p = document.createElement('p'); if (l.cor) { const k = document.createElement('i'); k.style.background = l.cor; p.append(k); } p.append(Object.assign(document.createElement('b'), { textContent: l.valor }), ' ' + l.nome); dica.append(p); }
  if (clicavel) dica.append(Object.assign(document.createElement('span'), { className: 'dica-t', textContent: 'Clique para ver os registros' }));
  dica.classList.add('on'); const r = dica.getBoundingClientRect();
  dica.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px'; dica.style.top = (y - r.height - 12 < 8 ? y + 16 : y - r.height - 12) + 'px';
}
export const esconder = () => dica?.classList.remove('on');

/* Barras horizontais com o valor na ponta. itens: [{ nome, valor, href, detalhes: [{ nome, valor }] }] */
export function barras(el, itens, { formato = num, vazio = 'Ainda não há dados para mostrar.' } = {}) {
  const max = Math.max(...itens.map((i) => i.valor), 0);
  if (!max) return por(el, h`<p class="g-vazio">${vazio}</p>`);
  por(el, h`<ul class="barras">${itens.map((i, k) => h`<li><${i.href ? h`a href="${i.href}"` : h`div tabindex="0"`} class="barra" data-k="${k}" style="--i:${k}"><span class="b-nome">${i.nome}</span><span class="b-trilho"><span class="b-cheio ${anima() && 'cresce'}" style="width:${(100 * i.valor) / max}%"></span><b class="num">${formato(i.valor)}</b></span></${i.href ? h`a` : h`div`}></li>`)}</ul>`);
  const abrir = (e, x, y) => { const b = e.target.closest?.('.barra'); if (!b) return esconder(); const i = itens[b.dataset.k], r = b.getBoundingClientRect(); mostrar(x ?? r.left + r.width / 2, y ?? r.top, i.nome, i.detalhes || [{ nome: '', valor: formato(i.valor) }], !!i.href); };
  el.onpointermove = (e) => abrir(e, e.clientX, e.clientY); el.onpointerleave = esconder; el.onfocusin = (e) => { if (e.target.matches(':focus-visible')) abrir(e); }; el.onfocusout = esconder;
  return el;
}

/* Partes de um todo: uma barra dividida e a legenda com valor e porcentagem. itens: [{ nome, valor, cor, href, dica }] */
export function partes(el, itens, { vazio = 'Ainda não há empresas para mostrar.' } = {}) {
  const total = itens.reduce((a, i) => a + i.valor, 0); if (!total) return por(el, h`<p class="g-vazio">${vazio}</p>`);
  const pc = (v) => (v / total).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  por(el, h`<div class="partes ${anima() && 'abre'}" aria-hidden="true">${itens.map((i, k) => i.valor > 0 && h`<span data-k="${k}" style="flex-grow:${i.valor};background:var(${i.cor})"></span>`)}</div>
    <ul class="partes-l">${itens.map((i, k) => h`<li><a href="${i.href}" data-k="${k}"><i style="background:var(${i.cor})"></i><span>${i.nome}${i.dica && h`<small>${i.dica}</small>`}</span><b class="num">${num(i.valor)}</b><em class="num">${pc(i.valor)}</em></a></li>`)}</ul>`);
  const marcar = (k) => { for (const x of el.querySelectorAll('[data-k]')) x.classList.toggle('apagada', k != null && x.dataset.k !== k); };
  el.onpointermove = (e) => { const p = e.target.closest?.('[data-k]'); marcar(p?.dataset.k); const i = itens[p?.dataset.k]; if (i && p.tagName === 'SPAN') mostrar(e.clientX, e.clientY, i.nome, [{ valor: num(i.valor), nome: i.valor === 1 ? 'empresa' : 'empresas' }, { valor: pc(i.valor), nome: 'do total' }], true); else esconder(); };
  el.onpointerleave = () => { marcar(); esconder(); }; el.onclick = (e) => { const s = e.target.closest('span[data-k]'); if (s) abrirRegistros(itens[s.dataset.k].href); };
  return el;
}

/* Funil de conversão: quantas empresas chegaram a cada ponto e quantas passaram do anterior. */
export function funilConversao(el, itens, { vazio } = {}) {
  const max = itens[0]?.valor; if (!max) return por(el, h`<p class="g-vazio">${vazio}</p>`);
  por(el, h`<ol class="conversao">${itens.map((i, k) => { const p = k ? (itens[k - 1].valor ? i.valor / itens[k - 1].valor : 0) : 1; return h`<li style="--i:${k}"><a href="${i.href}"><span class="b-nome">${i.nome}</span><b class="num">${num(i.valor)}</b><span class="conv-b"><span class="b-cheio ${anima() && 'cresce'}" style="width:${(100 * i.valor) / max}%"></span></span><small>${k ? (itens[k - 1].valor ? `${p.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })} da etapa anterior` : 'nenhuma na etapa anterior') : 'toda a base'}</small></a></li>`; })}</ol>`);
  return el;
}

/* Barras empilhadas em proporção: cada linha vale 100% do próprio total, para comparar segmentos de tamanhos diferentes. series: [{ id, nome, cor }]; itens: [{ nome, href, [id]: n }] */
export function empilhadas(el, itens, series, { vazio } = {}) {
  const soma = (i) => series.reduce((a, s) => a + i[s.id], 0), max = Math.max(0, ...itens.map(soma)); if (!max) return por(el, h`<p class="g-vazio">${vazio}</p>`);
  por(el, h`<ul class="legenda">${series.map((s) => h`<li><i class="quadro" style="background:var(${s.cor})"></i>${s.nome}</li>`)}</ul><ul class="barras prop">${itens.map((i, k) => h`<li><a class="barra" href="${i.href}" data-k="${k}" style="--i:${k}"><span class="b-nome">${i.nome}</span><span class="b-trilho"><span class="pilha ${anima() && 'cresce'}" style="width:100%">${series.map((s) => i[s.id] > 0 && h`<span style="flex-grow:${i[s.id]};background:var(${s.cor})"></span>`)}</span><b>${i.resumo}</b></span></a></li>`)}</ul>`);
  const abrir = (e, x, y) => { const b = e.target.closest?.('.barra'); if (!b) return esconder(); const i = itens[b.dataset.k], r = b.getBoundingClientRect(); mostrar(x ?? r.left + r.width / 2, y ?? r.top, i.nome, series.map((s) => ({ nome: s.nome.toLowerCase(), valor: num(i[s.id]), cor: `var(${s.cor})` })), true); };
  el.onpointermove = (e) => abrir(e, e.clientX, e.clientY); el.onpointerleave = esconder; el.onfocusin = (e) => { if (e.target.matches(':focus-visible')) abrir(e); }; el.onfocusout = esconder;
  return el;
}

const passoBom = (max) => { const alvo = Math.max(max, 1) / 4, p = 10 ** Math.floor(Math.log10(alvo)); return Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= alvo && Number.isInteger(m)) || Math.ceil(alvo)); };
const observados = new WeakMap();
function aoMudarLargura(el, desenhar) { observados.get(el)?.disconnect(); let antes = 0; const o = new ResizeObserver(() => { const l = Math.round(el.clientWidth); if (l && l !== antes) { antes = l; desenhar(l); } }); o.observe(el); observados.set(el, o); }

function moldura(el, { legenda, titulo, cabecalho, linhas, hrefs }) {
  por(el, h`<div class="g-topo">${legenda ? h`<ul class="legenda">${legenda.map((s) => h`<li><i class="${s.forma}" style="background:var(${s.cor})"></i>${s.nome}</li>`)}</ul>` : h`<span></span>`}<button type="button" class="texto" aria-pressed="false">Ver tabela</button></div><div class="g-area" tabindex="0" role="group" aria-label="${titulo}. Use as setas para percorrer os valores${hrefs && ' e Enter para abrir os registros'}."></div>
    <div class="g-tabela" hidden><table class="simples"><thead><tr>${cabecalho.map((c, i) => h`<th class="${i && 'dir'}">${c}</th>`)}</tr></thead><tbody>${linhas.map((l, n) => h`<tr>${l.map((c, i) => h`<td class="${i && 'dir num'}">${!i && hrefs ? h`<a href="${hrefs[n]}">${c}</a>` : c}</td>`)}</tr>`)}</tbody></table></div>`);
  const b = $('.texto', el), area = $('.g-area', el), t = $('.g-tabela', el);
  b.onclick = () => { const v = t.hidden; t.hidden = !v; area.hidden = v; b.textContent = v ? 'Ver gráfico' : 'Ver tabela'; b.setAttribute('aria-pressed', v); };
  return area;
}
function eixos(svg, { L, A, m, max, passo, formato }) {
  for (let v = 0; v <= max; v += passo) { const y = A - m.b - ((A - m.t - m.b) * v) / max; no('line', { x1: m.l, x2: L - m.r, y1: y, y2: y, class: v ? 'g-linha' : 'g-base' }, svg); no('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'eixo' }, svg).textContent = formato(v); }
}
// Setas, mouse e toque escolhem o ponto mais próximo no eixo horizontal.
function percorrer(area, n, xDe, ativar, limpar, hrefs) {
  let k = -1; const ir = (i, y) => { k = Math.max(0, Math.min(n - 1, i)); ativar(k, y); };
  area.onpointermove = (e) => { const x = e.clientX - area.getBoundingClientRect().left; let melhor = 0; for (let i = 1; i < n; i++) if (Math.abs(xDe(i) - x) < Math.abs(xDe(melhor) - x)) melhor = i; ir(melhor, e.clientY); };
  area.onpointerleave = area.onblur = () => { k = -1; limpar(); };
  area.onkeydown = (e) => { if (e.key === 'ArrowRight') ir(k + 1); else if (e.key === 'ArrowLeft') ir(k < 0 ? n - 1 : k - 1); else if (e.key === 'Enter' && k >= 0 && hrefs) abrirRegistros(hrefs[k]); else return; e.preventDefault(); };
  area.classList.toggle('clicavel', !!hrefs); area.onclick = hrefs ? (e) => { area.onpointermove(e); abrirRegistros(hrefs[k]); } : null;
}

/* Linhas no tempo, em um só eixo. series: [{ id, nome, cor: '--g1' }]; pontos: [{ rotulo, curto, [id]: n }] */
let quantos = 0;
export function linhas(el, { titulo, pontos, series, formato = num, altura = 232, dicas }) {
  const area = moldura(el, { legenda: series.length > 1 ? series.map((s) => ({ ...s, forma: 'traco' })) : null, titulo, cabecalho: ['Período', ...series.map((s) => s.nome)], linhas: pontos.map((p) => [p.rotulo, ...series.map((s) => formato(p[s.id]))]), hrefs: pontos[0]?.href ? pontos.map((p) => p.href) : null });
  const hrefs = pontos[0]?.href ? pontos.map((p) => p.href) : null, rampa = 'rampa-' + ++quantos; let entra = anima();
  const A = altura, maior = Math.max(...pontos.flatMap((p) => series.map((s) => p[s.id])), 0), passo = passoBom(maior), max = Math.max(passo * 2, Math.ceil(maior / passo) * passo);
  aoMudarLargura(area, (L) => {
    const m = { t: 12, r: 16, b: 28, l: 12 + 8 * formato(max).length }, x = (i) => (pontos.length < 2 ? (L + m.l - m.r) / 2 : m.l + ((L - m.l - m.r) * i) / (pontos.length - 1)), y = (v) => A - m.b - ((A - m.t - m.b) * v) / max;
    const svg = no('svg', { width: L, height: A, viewBox: `0 0 ${L} ${A}`, 'aria-hidden': 'true' }); area.replaceChildren(svg);
    if (entra) svg.classList.add('entra'); entra = false; // só na primeira vez; ao mudar a largura, não repete
    const gr = no('linearGradient', { id: rampa, x1: 0, y1: 0, x2: 0, y2: 1 }, no('defs', {}, svg)); no('stop', { offset: 0, style: `stop-color:var(${series[0].cor});stop-opacity:.24` }, gr); no('stop', { offset: 1, style: `stop-color:var(${series[0].cor});stop-opacity:0` }, gr);
    eixos(svg, { L, A, m, max, passo, formato });
    const cada = Math.max(1, Math.ceil(pontos.length / Math.max(2, Math.floor((L - m.l) / 76))));
    pontos.forEach((p, i) => { if ((pontos.length - 1 - i) % cada === 0) no('text', { x: x(i), y: A - 8, 'text-anchor': i === pontos.length - 1 && pontos.length > 1 ? 'end' : i === 0 && pontos.length > 1 ? 'start' : 'middle', class: 'eixo' }, svg).textContent = p.curto; });
    const guia = no('line', { y1: m.t, y2: A - m.b, class: 'guia', visibility: 'hidden' }, svg);
    series.forEach((s, k) => {
      const d = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[s.id]).toFixed(1)}`).join('');
      if (!k) no('path', { d: `${d}L${x(pontos.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`, style: `fill:url(#${rampa})`, class: 'area' }, svg);
      no('path', { d, pathLength: 1, class: 'risco', style: `fill:none;stroke:var(${s.cor});stroke-width:2;stroke-linejoin:round;stroke-linecap:round` }, svg);
      if (pontos.length === 1) no('circle', { cx: x(0), cy: y(pontos[0][s.id]), r: 4, style: `fill:var(${s.cor})` }, svg);
    });
    const bolas = series.map((s) => no('circle', { r: 4.5, class: 'bola', style: `fill:var(${s.cor})`, visibility: 'hidden' }, svg));
    percorrer(area, pontos.length, x, (i, cy) => {
      guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.setAttribute('visibility', 'visible');
      bolas.forEach((b, k) => { b.setAttribute('cx', x(i)); b.setAttribute('cy', y(pontos[i][series[k].id])); b.setAttribute('visibility', 'visible'); });
      const r = area.getBoundingClientRect(); mostrar(r.left + x(i), cy ?? r.top + 60, pontos[i].rotulo, dicas ? dicas(pontos[i]) : series.map((s) => ({ nome: s.nome.toLowerCase(), valor: formato(pontos[i][s.id]), cor: `var(${s.cor})` })), !!hrefs);
    }, () => { guia.setAttribute('visibility', 'hidden'); bolas.forEach((b) => b.setAttribute('visibility', 'hidden')); esconder(); }, hrefs);
  });
}

/* Colunas de uma série. pontos: [{ rotulo, curto, valor }] */
export function colunas(el, { titulo, nome, pontos, formato = num, eixo = formato, altura = 220, cor = '--g1', vazio = 'Nenhum recebimento confirmado nos últimos 12 meses.' }) {
  const maior = Math.max(...pontos.map((p) => p.valor), 0);
  if (!maior) { observados.get(el)?.disconnect(); return por(el, h`<p class="g-vazio">${vazio}</p>`); }
  const area = moldura(el, { titulo, cabecalho: ['Período', nome], linhas: pontos.map((p) => [p.rotulo, formato(p.valor)]), hrefs: pontos[0]?.href ? pontos.map((p) => p.href) : null });
  const hrefs = pontos[0]?.href ? pontos.map((p) => p.href) : null; let entra = anima();
  const A = altura, passo = passoBom(maior), max = Math.ceil(maior / passo) * passo;
  aoMudarLargura(area, (L) => {
    const m = { t: 12, r: 8, b: 28, l: 16 + 7.2 * eixo(max).length }, faixa = (L - m.l - m.r) / pontos.length, larg = Math.min(24, faixa - 4), x = (i) => m.l + faixa * (i + 0.5), alt = (v) => ((A - m.t - m.b) * v) / max;
    const svg = no('svg', { width: L, height: A, viewBox: `0 0 ${L} ${A}`, 'aria-hidden': 'true' }); area.replaceChildren(svg); if (entra) svg.classList.add('entra'); entra = false; eixos(svg, { L, A, m, max, passo, formato: eixo });
    const cadaRotulo = Math.max(1, Math.ceil(48 / faixa));
    const marcas = pontos.map((p, i) => {
      if ((pontos.length - 1 - i) % cadaRotulo === 0) no('text', { x: Math.min(x(i), L - 19), y: A - 8, 'text-anchor': 'middle', class: 'eixo' }, svg).textContent = p.curto;
      const a = alt(p.valor), r = Math.min(4, a), e = x(i) - larg / 2, topo = A - m.b - a;
      return p.valor ? no('path', { d: `M${e} ${A - m.b}V${topo + r}q0 ${-r} ${r} ${-r}h${larg - 2 * r}q${r} 0 ${r} ${r}V${A - m.b}Z`, class: 'coluna', style: `fill:var(${cor});--i:${i}` }, svg) : null;
    });
    percorrer(area, pontos.length, x, (i, cy) => { marcas.forEach((c, k) => c?.classList.toggle('ativa', k === i)); const r = area.getBoundingClientRect(); mostrar(r.left + x(i), cy ?? r.top + 60, pontos[i].rotulo, [{ nome: nome.toLowerCase(), valor: formato(pontos[i].valor) }], !!hrefs); }, () => { marcas.forEach((c) => c?.classList.remove('ativa')); esconder(); }, hrefs);
  });
  return el;
}

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (m) => MES[Number(m.slice(5, 7)) - 1] + (m.slice(5, 7) === '01' ? '/' + m.slice(2, 4) : '');
export const mesLongo = (m) => `${MES[Number(m.slice(5, 7)) - 1]}. de ${m.slice(0, 4)}`;
/* Dá nome a cada intervalo e o endereço da lista com os registros dele. tipo: criado, contato ou fechado. */
export const intervalos = ({ passo, pontos }, tipo, segmento) => pontos.map((p) => { const [a, m, d] = p.inicio.split('-'); return { ...p, curto: passo === 'mes' ? mesCurto(p.inicio) : `${d}/${m}`, rotulo: passo === 'mes' ? mesLongo(p.inicio) : `${passo === 'semana' ? 'Semana de ' : ''}${d}/${m}/${a}`, href: '/leads?' + consulta({ periodo: `${tipo}|${p.de}|${p.fim}`, segmento }) }; });
export function evolucao(el, dados, segmento) {
  linhas(el, { titulo: 'Evolução de contatos', series: [{ id: 'contatos', nome: 'Empresas contatadas', cor: '--g1' }, { id: 'fechados', nome: 'Contratos fechados', cor: '--g2' }], pontos: intervalos(dados, 'contato', segmento) });
}
