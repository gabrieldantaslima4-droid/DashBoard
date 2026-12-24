/* Peças comuns a todas as telas: modelos de HTML, chamadas ao servidor, avisos, janelas e formulários. */
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* Tudo que entra em h`...` é escapado, a não ser outro h`...`. Nome de empresa nunca vira HTML. */
class Seguro { constructor(t) { this.t = t; } toString() { return this.t; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const dar = (v) => (v instanceof Seguro ? v.t : Array.isArray(v) ? v.map(dar).join('') : v == null || v === false || v === true ? '' : esc(v));
export const h = (p, ...v) => new Seguro(p.reduce((a, t, i) => a + t + (i < v.length ? dar(v[i]) : ''), ''));
export const ic = (n, c = '') => h`<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true"><use href="/icones.svg#${n}"/></svg>`;
export const por = (el, html) => { el.innerHTML = dar(html); return el; };

/* ---------- Estado e servidor ---------- */
export const E = { base: null, revisao: 0 };
export const pode = (papel) => ({ leitura: 1, comercial: 2, admin: 3 })[E.base?.usuario.papel] >= ({ leitura: 1, comercial: 2, admin: 3 })[papel];
export const segmento = (id) => E.base.segmentos.find((s) => s.id === Number(id));
export class Falha extends Error { constructor(m, status, dados) { super(m); this.status = status; this.dados = dados || {}; } }
export async function api(metodo, rota, corpo) {
  const bin = corpo instanceof Blob; let r;
  try { r = await fetch('/api' + rota, { method: metodo, headers: metodo === 'GET' ? {} : { 'x-crm': '1', 'content-type': bin ? 'application/octet-stream' : 'application/json' }, body: metodo === 'GET' ? undefined : bin ? corpo : JSON.stringify(corpo ?? {}) }); }
  catch { throw new Falha('Sem conexão com o servidor do CRM. Confira se ele está ligado.', 0); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !['/entrar', '/senha'].includes(rota)) { dispatchEvent(new Event('sessao-encerrada')); throw new Falha('Sua sessão terminou.', 401); }
  if (!r.ok) throw new Falha(d.erro || 'O servidor não conseguiu atender.', r.status, d);
  return d;
}
/* Rotas demoradas respondem aos poucos: aoPasso recebe cada etapa no momento em que ela acontece no servidor. */
export async function apiFluxo(rota, corpo, aoPasso) {
  let r; try { r = await fetch('/api' + rota, { method: 'POST', headers: { 'x-crm': '1', 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); } catch { throw new Falha('Sem conexão com o servidor do CRM. Confira se ele está ligado.', 0); }
  if (!r.ok) { const d = await r.json().catch(() => ({})); if (r.status === 401) dispatchEvent(new Event('sessao-encerrada')); throw new Falha(d.erro || 'O servidor não conseguiu atender.', r.status, d); }
  const leitor = r.body.getReader(), dec = new TextDecoder(); let resto = '', fim;
  for (;;) {
    const { value, done } = await leitor.read().catch(() => { throw new Falha('A conexão caiu antes do fim. Confira o histórico de importações.', 0); }); resto += done ? dec.decode() : dec.decode(value, { stream: true });
    const l = resto.split('\n'); resto = l.pop();
    for (const x of l) if (x) { const o = JSON.parse(x); if (o.erro) throw new Falha(o.erro, o.status, o); if ('fim' in o) fim = o.fim; else aoPasso(o); }
    if (done) break;
  }
  if (fim === undefined) throw new Falha('A conexão caiu antes do fim. Confira o histórico de importações.', 0);
  return fim;
}
export const consulta = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== '' && v != null && v !== false) p.set(k, v === true ? '1' : v); return p.toString(); };
// Depois de gravar: atualiza contagens e segmentos sem recarregar a tela.
export async function mudou() { E.base = await api('GET', '/base'); E.revisao = E.base.revisao; dispatchEvent(new Event('base')); }
export async function tentar(fazer) { try { return await fazer(); } catch (e) { if (e.status !== 401) aviso(e.message || 'Algo deu errado.', true); if (!(e instanceof Falha)) console.error(e); return undefined; } }

/* ---------- Formatos ---------- */
export const num = (n) => Number(n).toLocaleString('pt-BR');
export const reais = (c, curto) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: curto || c % 100 === 0 ? 0 : 2, maximumFractionDigits: curto ? 0 : 2 });
export const nota = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1 });
export const dataBr = (d) => (d ? d.split('-').reverse().join('/') : '');
export const hoje = () => new Date().toLocaleDateString('sv-SE');
export const quando = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const lugar = (x) => (x.cidade ? `${x.cidade}${x.uf ? ' - ' + x.uf : ''}` : x.uf || 'Cidade não informada');
export const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
export const semProtocolo = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
export const link = (u, t, c = '') => h`<a class="${c}" href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
export const foneWa = (d) => (/^55\d{10,11}$/.test(d) ? `(${d.slice(2, 4)}) ${d.slice(4, -4)}-${d.slice(-4)}` : d ? '+' + d : '');
export const foto = (x, c = '') => h`<span class="pic ${c}" aria-hidden="true">${(x.nome.match(/\p{L}/u) || ['?'])[0].toUpperCase()}${x.foto ? h`<img src="${x.foto}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
// Foto que não carrega sai de cena e deixa a inicial da empresa.
document.addEventListener('error', (e) => { if (e.target.matches?.('.pic img, .photo')) e.target.remove(); }, true);

/* ---------- Avisos e área de transferência ---------- */
let relogio;
export function aviso(t, erro = false) {
  const el = $('#toast'); el.textContent = t; el.classList.toggle('erro', erro);
  if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); // reabre por cima de qualquer janela
  clearTimeout(relogio); relogio = setTimeout(() => el.hidePopover(), erro ? 6000 : 2600);
}
export async function copiar(t, m = 'Copiado') {
  let ok = false;
  try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; ($('dialog[open]') || document.body).append(a); a.select(); ok = document.execCommand('copy'); a.remove(); }
  aviso(ok ? m : 'O navegador bloqueou a cópia', !ok);
}
document.addEventListener('click', (e) => {
  const c = e.target.closest?.('[data-copy]'); if (c) copiar(c.dataset.copy, c.dataset.msg);
  for (const d of $$('details.solto[open]')) if (!d.contains(e.target) || e.target.closest('.menu button, .menu a')) d.open = false;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const d of $$('details.solto[open]')) { d.open = false; $('summary', d).focus(); } });

/* ---------- Janelas ---------- */
export function janela(classe, html, { aoFechar } = {}) {
  const d = document.createElement('dialog'); d.className = classe; por(d, html); document.body.append(d);
  d.addEventListener('close', () => { d.remove(); aoFechar?.(d.returnValue); });
  d.addEventListener('click', (e) => { if (e.target.closest('[data-fechar]')) d.close(); });
  d.showModal(); return d;
}
export const confirmar = (titulo, texto, botao, perigo = true) => new Promise((ok) => {
  const d = janela('caixa pequena', h`<form method="dialog"><h2>${titulo}</h2><p>${texto}</p><div class="fim"><button class="btn" value="">Cancelar</button><button class="btn ${perigo ? 'perigo' : 'pri'}" value="sim">${botao}</button></div></form>`, { aoFechar: (v) => ok(v === 'sim') });
  d.setAttribute('aria-label', titulo);
});

/* ---------- Formulários ---------- */
export const opcoes = (l, atual) => l.map(([v, t]) => h`<option value="${v}" ${String(v) === String(atual ?? '') && h`selected`}>${t}</option>`);
export const deReais = (t) => { t = String(t).replace(/[R$\s]/g, ''); if (!t) return null; const n = /,/.test(t) ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t; return /^\d+(\.\d{1,2})?$/.test(n) ? Math.round(Number(n) * 100) : NaN; };
export function campo(c, v) {
  const id = 'c-' + c.id, comum = h`id="${id}" name="${c.id}" ${c.obrigatorio && h`required`} ${c.dica && h`aria-describedby="${id}-d"`}`;
  const entrada = c.tipo === 'select' ? h`<select ${comum}>${opcoes(c.opcoes, v)}</select>` : c.tipo === 'textarea' ? h`<textarea ${comum} rows="${c.linhas || 3}" maxlength="10000">${v}</textarea>`
    : h`<input ${comum} type="${c.tipo === 'dinheiro' ? 'text' : c.tipo || 'text'}" ${c.tipo === 'dinheiro' && h`inputmode="decimal" placeholder="0,00"`} ${c.modo && h`inputmode="${c.modo}"`} ${c.exemplo && h`placeholder="${c.exemplo}"`} ${c.completar && h`autocomplete="${c.completar}"`} ${c.min != null && h`min="${c.min}"`} ${c.max != null && h`max="${c.max}"`} value="${c.tipo === 'dinheiro' && v != null && v !== '' ? (v / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : v}">`;
  return h`<div class="campo ${c.largo && 'largo'}"><label for="${id}">${c.nome}</label>${entrada}${c.dica && h`<small id="${id}-d">${c.dica}</small>`}<small class="falha" role="alert" hidden></small></div>`;
}
export function mostrarFalha(form, e) {
  for (const f of $$('.falha', form)) f.hidden = true;
  const alvo = e.dados?.campo && form.elements[e.dados.campo], f = alvo && alvo.closest('.campo')?.querySelector('.falha');
  if (f) { f.textContent = e.message; f.hidden = false; alvo.focus(); } else { const g = $('.falha-geral', form); if (g) { g.textContent = e.message; g.hidden = false; } else aviso(e.message, true); }
}
export function lerForm(form, campos) {
  const r = {};
  for (const c of campos) { const el = form.elements[c.id]; if (!el) continue; if (c.tipo === 'dinheiro') { r[c.id] = deReais(el.value); if (Number.isNaN(r[c.id])) throw new Falha('Valor inválido. Use o formato 1.500,00.', 400, { campo: c.id }); } else r[c.id] = el.value; }
  return r;
}
/* Janela com campos. salvar(dados) grava; se falhar, a janela continua aberta com o que foi digitado. */
export function formulario({ titulo, texto, campos, valores = {}, botao = 'Salvar', salvar, extra = '', aoMontar }) {
  const d = janela('caixa', h`<form novalidate><h2>${titulo}</h2>${texto && h`<p>${texto}</p>`}<div class="campos">${campos.map((c) => campo(c, valores[c.id] ?? c.padrao ?? ''))}</div>${extra}<p class="falha-geral" role="alert" hidden></p><div class="fim"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn pri">${botao}</button></div></form>`);
  const f = $('form', d), b = $('.btn.pri', f); d.setAttribute('aria-label', titulo); let sujo = false;
  f.addEventListener('input', () => { sujo = true; });
  // Esc não descarta em silêncio o que já foi digitado.
  d.addEventListener('cancel', async (e) => { if (!sujo) return; e.preventDefault(); if (await confirmar('Descartar as alterações?', 'O que você digitou nesta janela não foi salvo.', 'Descartar')) d.close(); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); $('.falha-geral', f).hidden = true;
    const vazio = campos.find((c) => c.obrigatorio && !f.elements[c.id].value.trim()); if (vazio) return mostrarFalha(f, new Falha('Preencha este campo.', 400, { campo: vazio.id }));
    b.disabled = true; b.classList.add('ocupado');
    try { const r = await salvar(lerForm(f, campos), f); if (r !== false) d.close(); } catch (x) { if (x.status !== 401) mostrarFalha(f, x); if (!(x instanceof Falha)) console.error(x); } finally { b.disabled = false; b.classList.remove('ocupado'); }
  });
  aoMontar?.(f); (f.querySelector('[autofocus]') || f.elements[campos[0]?.id])?.focus(); return d;
}

/* ---------- Esqueletos ---------- */
export const esqueleto = (linhas = 8) => h`<div class="esq" aria-hidden="true"><div class="kpis">${Array.from({ length: 5 }, () => h`<div class="kpi"><i style="width:55%"></i><i class="g" style="width:35%"></i><i style="width:70%"></i></div>`)}</div>${esqueletoLista(linhas)}</div><p class="so-leitor" role="status">Carregando</p>`;
export const esqueletoLista = (n = 8) => h`<div class="panel esq">${Array.from({ length: n }, (_, k) => h`<div class="esq-l"><i class="q"></i><i style="width:${22 + (k * 7) % 16}%"></i><i style="width:9%"></i><i style="width:12%"></i><i style="width:14%"></i></div>`)}</div>`;
export const vazio = (titulo, texto, acao = '') => h`<div class="empty"><b>${titulo}</b><p>${texto}</p>${acao}</div>`;
export const baixar = (nome, texto, tipo) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
