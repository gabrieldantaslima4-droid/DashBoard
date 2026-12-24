/* Estrutura do CRM: entrada, menu lateral, rotas, busca global e atualização automática. */
import { $, $$, h, ic, por, api, E, Falha, aviso, tentar, campo, lerForm, mostrarFalha, esqueleto, vazio, foto, lugar, mudou, pode } from './nucleo.js';
import { telaLeads } from './leads.js';
import { abrirLead, novoLead } from './detalhe.js';
import { telaPainel } from './painel.js';
import { telaSegmentos } from './segmentos.js';
import { telaProjetos, abrirProjeto } from './projetos.js';
import { telaFinanceiro } from './financeiro.js';
import { telaImportar } from './importar.js';
import { telaRelatorios } from './relatorios.js';
import { telaConfig } from './config.js';
import { movimento, calmo } from './movimento.js';

const MENU = [['/', 'layout-dashboard', 'Dashboard'], ['/segmentos', 'layers', 'Segmentos'], ['/leads', 'users', 'Todos os leads'], ['/funil', 'square-kanban', 'Funil comercial'], ['/favoritos', 'star', 'Favoritos'],
  ['/projetos', 'folder-git-2', 'Projetos e sites'], ['/financeiro', 'wallet', 'Financeiro'], ['/importacoes', 'file-up', 'Importações'], ['/relatorios', 'chart-column', 'Relatórios'], ['/configuracoes', 'settings', 'Configurações']];
const ROTAS = [
  [/^\/$/, telaPainel, 'Dashboard'], [/^\/segmentos$/, telaSegmentos, 'Segmentos'], [/^\/segmentos\/([\w-]+)$/, (c) => telaLeads(c, { tipo: 'segmento' }), 'Segmento'],
  [/^\/leads$/, (c) => telaLeads(c, { tipo: 'todos' }), 'Todos os leads'], [/^\/funil$/, (c) => telaLeads(c, { tipo: 'funil' }), 'Funil comercial'], [/^\/favoritos$/, (c) => telaLeads(c, { tipo: 'favoritos' }), 'Favoritos'],
  [/^\/projetos$/, telaProjetos, 'Projetos e sites'], [/^\/financeiro$/, telaFinanceiro, 'Financeiro'], [/^\/importacoes$/, telaImportar, 'Importações'], [/^\/relatorios$/, telaRelatorios, 'Relatórios'], [/^\/configuracoes$/, telaConfig, 'Configurações']
];
const guardar = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* sem armazenamento */ } return null; };

/* ---------- Entrada ---------- */
function telaEntrada({ configurar, local, codigo }) {
  E.base = null; for (const d of $$('dialog')) d.remove(); document.title = 'Entrar: NexPage CRM';
  const campos = configurar ? [{ id: 'nome', nome: 'Seu nome', completar: 'name', obrigatorio: true }, { id: 'login', nome: 'Usuário', completar: 'username', dica: 'Letras, números, ponto ou e-mail.', obrigatorio: true }, { id: 'senha', nome: 'Senha', tipo: 'password', completar: 'new-password', dica: 'Pelo menos 12 caracteres.', obrigatorio: true }, { id: 'repetir', nome: 'Repita a senha', tipo: 'password', completar: 'new-password', obrigatorio: true }, ...(local ? [] : [{ id: 'codigo', nome: 'Código de instalação', tipo: 'password', completar: 'off', dica: 'É o valor de CODIGO_INSTALACAO, no painel da hospedagem.', obrigatorio: true }])]
    : [{ id: 'login', nome: 'Usuário', completar: 'username', obrigatorio: true }, { id: 'senha', nome: 'Senha', tipo: 'password', completar: 'current-password', obrigatorio: true }];
  por($('#app'), h`<main class="entrada"><div class="marca"><img src="/imagens/marca.svg" alt="" width="30" height="30"><b>NexPage</b><span>CRM</span></div>
    ${configurar && !local && !codigo ? h`<h1>CRM ainda não configurado</h1><p>A primeira conta precisa ser criada no computador onde o CRM está instalado, em http://localhost.</p>` : h`<form novalidate><h1>${configurar ? 'Crie a conta de administrador' : 'Entre no CRM'}</h1><p>${configurar ? 'É o primeiro acesso. Esta conta gerencia usuários, segmentos e cópias de segurança.' : 'Use a conta criada para você.'}</p>${campos.map((c) => campo(c, ''))}<p class="falha-geral" role="alert" hidden></p><button class="btn pri">${configurar ? 'Criar conta e entrar' : 'Entrar'}</button></form>`}</main>`);
  const f = $('form'); if (!f) return; f.elements[0].focus();
  f.onsubmit = async (e) => {
    e.preventDefault(); const b = $('.btn', f); $('.falha-geral', f).hidden = true; b.disabled = true;
    try {
      const d = lerForm(f, campos); const falta = campos.find((c) => !d[c.id].trim()); if (falta) throw new Falha('Preencha este campo.', 400, { campo: falta.id });
      if (configurar && d.senha !== d.repetir) throw new Falha('As senhas não são iguais.', 400, { campo: 'repetir' });
      await api('POST', configurar ? '/configurar' : '/entrar', d); await comecar();
    } catch (x) { mostrarFalha(f, x); if (!configurar && x.status === 401) f.elements.senha.select(); } finally { b.disabled = false; }
  };
}

/* ---------- Estrutura ---------- */
function estrutura() {
  const u = E.base.usuario;
  por($('#app'), h`<a class="pular" href="#tela">Ir para o conteúdo</a>
  <aside class="lateral" id="lateral" aria-label="Menu principal"><a class="marca" href="/" aria-label="NexPage CRM, início"><img src="/imagens/marca.svg" alt="" width="28" height="28"><b>NexPage</b><span>CRM</span></a>
    <nav><ul>${MENU.map(([u2, i, n]) => h`<li><a href="${u2}" data-rota="${u2}" title="${n}">${ic(i)}<span>${n}</span></a></li>`)}</ul></nav>
    <button class="recolher" type="button" aria-controls="lateral">${ic('panel-left-close')}<span>Recolher menu</span></button></aside>
  <div class="cortina" hidden></div>
  <div class="corpo"><header class="topo"><button class="icone so-celular" type="button" data-menu aria-label="Abrir menu" aria-expanded="false">${ic('menu')}</button>
    <div class="global"><label class="so-leitor" for="global">Pesquisar em todo o CRM</label>${ic('search')}<input id="global" type="search" placeholder="Pesquisar empresas, segmentos e projetos" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="achados" aria-autocomplete="list"><kbd>Ctrl K</kbd><div id="achados" role="listbox" aria-label="Resultados" hidden></div></div>
    <div class="topo-acoes">${pode('comercial') && h`<button class="btn" type="button" data-novo>${ic('plus')}<span>Novo lead</span></button>`}<button class="icone" type="button" data-tema aria-label="Alternar tema claro e escuro" title="Tema claro ou escuro">${ic('moon', 'lua')}${ic('sun', 'sol')}</button>
    <details class="solto"><summary class="icone conta" aria-label="Conta de ${u.nome}" title="${u.nome}">${u.nome[0].toUpperCase()}</summary><div class="menu"><p><b>${u.nome}</b><br>${{ admin: 'Administrador', comercial: 'Comercial', leitura: 'Somente leitura' }[u.papel]}</p><a class="btn" href="/configuracoes?aba=conta">Trocar senha</a><button class="btn" type="button" data-sair>${ic('log-out')}Sair</button></div></details></div></header>
    <main id="tela" class="wrap" tabindex="-1"></main></div>`);
  // Em telas médias o menu começa recolhido, para a tabela caber inteira. A escolha da pessoa fica guardada.
  const lat = guardar('nexpage-menu'); recolher(lat ? lat === '1' : innerWidth < 1440, false);
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('montado'))); // a partir daqui o menu abre e fecha com movimento
  $('.recolher').onclick = () => recolher(!document.body.classList.contains('recolhido'), true);
  $('[data-menu]').onclick = () => menuCelular(true); $('.cortina').onclick = () => menuCelular(false);
  $('[data-tema]').onclick = () => globalThis.trocarTema(); $('[data-novo]')?.addEventListener('click', () => novoLead({ segmento_id: tela?.segmento }));
  $('[data-sair]').onclick = async () => { await tentar(() => api('POST', '/sair')); telaEntrada({ configurar: false }); };
  busca();
}
function recolher(sim, salvar) {
  document.body.classList.toggle('recolhido', sim); const b = $('.recolher'); b.setAttribute('aria-expanded', !sim); b.title = sim ? 'Expandir menu' : 'Recolher menu';
  por(b, h`${ic(sim ? 'panel-left-open' : 'panel-left-close')}<span>Recolher menu</span>`); if (salvar) guardar('nexpage-menu', sim ? '1' : '0');
}
function menuCelular(abrir) { document.body.classList.toggle('menu-aberto', abrir); $('.cortina').hidden = !abrir; $('[data-menu]').setAttribute('aria-expanded', abrir); if (abrir) $('.lateral nav a').focus(); }

/* ---------- Rotas ---------- */
let tela = null, visita = 0;
export function ir(url, trocar = false) { history[trocar ? 'replaceState' : 'pushState'](null, '', url); return mostrar(); }
async function mostrar() {
  const caminho = location.pathname.replace(/(.)\/$/, '$1'), [re, montar, titulo] = ROTAS.find(([r]) => r.test(caminho)) || [], vez = ++visita;
  tela?.sair?.(); tela = null;
  for (const a of $$('[data-rota]')) { const r = a.dataset.rota; if (caminho === r || (r === '/segmentos' && caminho.startsWith(r))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (document.body.classList.contains('menu-aberto')) menuCelular(false);
  const raiz = document.createElement('div'); raiz.className = 'tela'; document.title = `${titulo || 'Página não encontrada'}: NexPage CRM`;
  // O selo do segmento acompanha a passagem do cartão para o CRM dele, e a volta.
  const selos = $$('#tela [data-selo]'), destino = caminho.match(/^\/segmentos\/([\w-]+)$/)?.[1] || (caminho === '/segmentos' && selos.length === 1 ? selos[0].dataset.selo : ''), marcar = (l) => { const s = destino && l.find((x) => x.dataset.selo === destino); if (s) s.style.viewTransitionName = 'selo'; };
  const trocar = () => { $('#tela').replaceChildren(raiz); marcar($$('[data-selo]', raiz)); scrollTo(0, 0); };
  if (!montar) { por(raiz, vazio('Página não encontrada', 'O endereço pode ter mudado.', h`<a class="btn" href="/">Voltar ao dashboard</a>`)); return trocar(); }
  por(raiz, esqueleto());
  if (document.startViewTransition && !calmo()) { marcar(selos); const vt = document.startViewTransition(trocar); vt.ready.catch(() => {}); vt.finished.catch(() => {}).then(() => { for (const s of $$('[data-selo]', raiz)) s.style.removeProperty('view-transition-name'); }); } else trocar();
  const ctx = { raiz, parte: caminho.match(re)[1], consulta: new URLSearchParams(location.search), vivo: () => vez === visita, ir };
  try { const t = await montar(ctx); if (ctx.vivo()) { tela = t || {}; if (tela.titulo) document.title = `${tela.titulo}: NexPage CRM`; } else t?.sair?.(); const id = ctx.consulta.get('lead'), pj = ctx.consulta.get('projeto'); if (ctx.vivo() && id) abrirLead(id); else if (ctx.vivo() && pj) abrirProjeto(pj); } catch (e) {
    if (!ctx.vivo() || e.status === 401) return; if (!(e instanceof Falha)) console.error(e);
    por(raiz, vazio('Não foi possível abrir esta tela', e.message, h`<button class="btn" type="button" data-denovo>Tentar de novo</button>`)); $('[data-denovo]', raiz).onclick = mostrar;
  }
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="/"]'); if (!a || a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey || e.button || e.defaultPrevented) return;
  e.preventDefault(); for (const d of $$('dialog[open]')) d.close(); ir(a.getAttribute('href'));
});
addEventListener('popstate', () => { if (E.base) mostrar(); });

/* ---------- Busca global ---------- */
function busca() {
  const q = $('#global'), l = $('#achados'); let espera, vez = 0, k = -1;
  const itens = () => $$('[role=option]', l), fechar = () => { l.hidden = true; k = -1; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); };
  const marcar = (i) => { const o = itens(); if (!o.length) return; k = (i + o.length) % o.length; o.forEach((x, n) => x.setAttribute('aria-selected', n === k)); q.setAttribute('aria-activedescendant', o[k].id); o[k].scrollIntoView({ block: 'nearest' }); };
  const escolher = (o) => { fechar(); q.value = ''; q.blur(); if (o.dataset.lead) abrirLead(o.dataset.lead); else if (o.dataset.projeto) abrirProjeto(o.dataset.projeto); else ir(o.dataset.ir); };
  async function procurar() {
    const t = q.value.trim(), v = ++vez; if (t.length < 2) return fechar();
    const r = await tentar(() => api('GET', '/busca?q=' + encodeURIComponent(t))); if (!r || v !== vez || document.activeElement !== q) return;
    let n = 0; const op = (atributo, corpo) => h`<div role="option" id="op-${n++}" aria-selected="false" ${atributo}>${corpo}</div>`;
    por(l, r.leads.length + r.segmentos.length + r.projetos.length ? h`${r.segmentos.length > 0 && h`<h3>Segmentos</h3>`}${r.segmentos.map((s) => op(h`data-ir="/segmentos/${s.slug}"`, h`${ic(s.icone)}<span>${s.nome}</span>`))}
      ${r.leads.length > 0 && h`<h3>Empresas</h3>`}${r.leads.map((x) => op(h`data-lead="${x.id}"`, h`${foto(x, 'mini-pic')}<span>${x.nome}<small>${lugar(x)}, ${x.segmento}</small></span>`))}${r.leads.length === 8 && op(h`data-ir="/leads?q=${encodeURIComponent(t)}"`, h`${ic('arrow-right')}<span>Ver todas as empresas com "${t}"</span>`)}
      ${r.projetos.length > 0 && h`<h3>Projetos</h3>`}${r.projetos.map((p) => op(h`data-projeto="${p.id}"`, h`${ic('folder-git-2')}<span>${p.nome}<small>${p.empresa}</small></span>`))}` : h`<p>Nada encontrado para "${t}".</p>`);
    l.hidden = false; q.setAttribute('aria-expanded', 'true'); k = -1;
  }
  q.oninput = () => { clearTimeout(espera); espera = setTimeout(procurar, 180); }; q.onfocus = () => { if (q.value.trim().length > 1) procurar(); }; q.onblur = () => setTimeout(fechar, 150);
  q.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); marcar(k + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(k - 1); } else if (e.key === 'Enter') { const o = itens()[Math.max(k, 0)]; if (o && !l.hidden) escolher(o); } else if (e.key === 'Escape') { q.value = ''; fechar(); q.blur(); } };
  l.onpointerdown = (e) => { const o = e.target.closest('[role=option]'); if (o) { e.preventDefault(); escolher(o); } };
}
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && $('#global')) { e.preventDefault(); if (!$('dialog[open]')) $('#global').focus(); } });

/* ---------- Atualização automática ---------- */
// Outra aba ou outra pessoa gravou algo: a tela atual se atualiza, a não ser que alguém esteja digitando nela.
async function atualizarTela() { movimento.ligado = false; try { await tela?.atualizar?.(); } finally { movimento.ligado = true; } }
async function conferir() {
  if (!E.base || document.hidden || $('dialog[open]') || $('#tela :is(input,textarea,select):focus') || document.querySelector('.arrastando')) return;
  try { const { revisao } = await api('GET', '/versao'); if (revisao !== E.revisao) { await mudou(); await atualizarTela(); } } catch { /* tenta de novo na próxima vez */ }
}
setInterval(conferir, 12000); document.addEventListener('visibilitychange', conferir);
// Janelas abertas de qualquer tela avisam por aqui que gravaram algo.
addEventListener('gravou', async () => { try { await mudou(); await atualizarTela(); } catch (e) { if (e.status !== 401) aviso(e.message, true); } });
addEventListener('sessao-encerrada', () => { if (E.base) { telaEntrada({ configurar: false }); aviso('Sua sessão terminou. Entre de novo.', true); } });

// Arquivo solto fora de uma área de importação não pode abrir no lugar do CRM.
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => { if (!e.defaultPrevented && [...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });

async function comecar() { E.base = await api('GET', '/base'); E.revisao = E.base.revisao; estrutura(); await mostrar(); }
(async () => {
  try { const s = await api('GET', '/sessao'); if (s.usuario) await comecar(); else telaEntrada(s); }
  catch (e) { por($('#app'), h`<main class="entrada"><h1>O CRM não respondeu</h1><p>${e.message}</p><button class="btn pri" type="button">Tentar de novo</button></main>`); $('.entrada .btn').onclick = () => location.reload(); }
})();
