/* CRM em lista e funil. Atende cada segmento, a visão global, os favoritos e o funil geral. */
import { $, $$, h, ic, por, api, E, pode, segmento, consulta, mudou, tentar, aviso, copiar, num, nota, dataBr, hoje, lugar, plural, foto, opcoes, esqueletoLista, vazio, semProtocolo } from './nucleo.js';
import { abrirLead, novoLead, textoLead } from './detalhe.js';
import { abrirImportacao } from './importar.js';
import { entrar, numeros, movimento } from './movimento.js';

const VAZIO = { q: '', loc: '', st: '', opp: '', site: '', ct: '', fav: '', nota: '', aval: '', prox: '', proj: '', segmento: '', periodo: '', importacao: '' };
const AVANCADOS = ['nota', 'aval', 'prox', 'proj'];
const ORDENS = [['opp', 'oportunidade'], ['rev', 'mais avaliações'], ['rate', 'maior nota'], ['name', 'nome'], ['city', 'estado e cidade'], ['date', 'próximo contato'], ['recent', 'cadastro recente'], ['orig', 'planilha']];
export const corStatus = (id) => E.base.status.find((s) => s.id === id)?.cor;
const COR_OPP = { Alta: 'var(--opp-a)', Média: 'var(--opp-m)', Baixa: 'var(--opp-b)' };
export const oportunidade = (x) => h`<span class="opp num" style="--o:${COR_OPP[x.faixa]}">${x.faixa} · ${x.pontos}</span>`;
export const seletorStatus = (x) => h`<select class="st" style="--c:${corStatus(x.status)}" data-st="${x.id}" aria-label="Status de ${x.nome}" ${!pode('comercial') && h`disabled`}>${opcoes(E.base.status.map((s) => [s.id, s.nome]), x.status)}</select>`;
const proximo = (x) => x.proximo_contato && h`<div class="sub ${x.proximo_contato <= hoje() && 'atraso'}">Contato em ${dataBr(x.proximo_contato)}</div>`;
const quem = (x) => h`<div class="who">${foto(x)}<div><button class="name" type="button" data-abrir="${x.id}">${x.nome}</button><div class="sub" title="${lugar(x)}${x.pais && ', ' + x.pais}">${lugar(x)}${x.pais && ', ' + x.pais}</div></div></div>`;
export const etiquetaSite = (x) => (x.site ? h`<a class="tag ok" href="${x.site}" target="_blank" rel="noopener noreferrer" title="Abrir ${semProtocolo(x.site)}">Tem site${x.qualidade_site != null && ' · ' + x.qualidade_site}</a>` : x.site_conhecido === 2 ? h`<span class="tag" title="Alguém da equipe confirmou que a empresa não tem site próprio">Sem site</span>` : x.site_conhecido ? h`<span class="tag" title="A planilha não trouxe site próprio. Confirme antes de afirmar que não existe.">Sem site informado</span>` : h`<span class="tag nd" title="A planilha não tinha esta informação">Não verificado</span>`);
const telefoneBotao = (x) => (x.telefone ? h`<button class="mini num" type="button" data-copy="${x.telefone}" data-msg="Telefone copiado" title="Copiar telefone" aria-label="Copiar telefone ${x.telefone}">${ic('copy')}${x.telefone}</button>` : h`<span class="sub">Sem telefone</span>`);
const favorito = (x) => h`<button class="fav" type="button" data-fav="${x.id}" aria-pressed="${x.favorito ? 'true' : 'false'}" aria-label="Favoritar ${x.nome}" ${!pode('comercial') && h`disabled`}>${ic('star')}</button>`;
const icone = (k, simbolo, u, t, x) => (u ? h`<a class="ico i-${k}" href="${u}" target="_blank" rel="noopener noreferrer" title="${t}" aria-label="${t}: ${x.nome}">${ic(simbolo)}</a>` : h`<span class="ico off" aria-hidden="true"></span>`);
const icones = (x) => h`<div class="icons">${icone('wa', 'wa', x.whatsapp && 'https://wa.me/' + x.whatsapp, 'WhatsApp', x)}${icone('web', 'globe', x.site || x.outro_link, x.site ? 'Site' : x.outro_tipo, x)}${icone('ig', 'ig', x.instagram, 'Instagram', x)}${icone('fb', 'fb', x.facebook, 'Facebook', x)}${icone('map', 'map-pin', x.maps, 'Google Maps', x)}</div>`;

export async function telaLeads({ raiz, parte, consulta: url, vivo }, { tipo }) {
  const seg = tipo === 'segmento' ? E.base.segmentos.find((s) => s.slug === parte) : null;
  if (tipo === 'segmento' && !seg) { por(raiz, vazio('Segmento não encontrado', 'Ele pode ter sido renomeado ou excluído.', h`<a class="btn" href="/segmentos">Ver segmentos</a>`)); return {}; }
  const F = { ...VAZIO }; for (const k in F) if (url.has(k)) F[k] = url.get(k);
  let ordem = ORDENS.some(([o]) => o === url.get('ordem')) ? url.get('ordem') : 'opp', funil = tipo === 'funil' ? url.get('ver') !== 'lista' : url.get('ver') === 'funil';
  const fixos = { ...(seg ? { segmento: seg.id } : {}), ...(tipo === 'favoritos' ? { fav: '1' } : {}) }, fechados = new Set(), mostraSeg = !seg;
  const memoria = new Map(); let itens = [], grupos = [], total = 0, mais = false, pagina = 1, colunas = [], vez = 0, resumo;
  const pedido = () => ({ ...F, ...fixos, ordem }), usados = () => Object.entries(F).filter(([, v]) => v !== '');

  const TITULO = { todos: ['Todos os leads', 'Empresas de todos os segmentos'], funil: ['Funil comercial', 'Arraste os cartões entre as etapas ou troque o status no próprio cartão'], favoritos: ['Favoritos', 'Leads que você marcou com estrela'] }[tipo] || [`CRM: ${seg.nome}`, seg.descricao || 'Prospecção e acompanhamento deste segmento'];
  por(raiz, h`<header class="cab"><div class="titulo-seg">${seg && h`<span class="selo t-${seg.cor}" data-selo="${seg.slug}">${ic(seg.icone)}</span>`}<div><h1>${TITULO[0]}</h1><p class="lead">${TITULO[1]}</p></div></div><div class="actions">
      <button class="btn" type="button" data-copiar>Copiar leads visíveis</button>
      ${pode('comercial') && h`<details class="solto"><summary class="btn">${ic('download')}Exportar</summary><div class="menu"><p>Exporta os leads do filtro atual.</p>${[['csv', 'CSV'], ['xlsx', 'Excel (XLSX)'], ['json', 'JSON']].map(([f, n]) => h`<button class="btn" type="button" data-exportar="${f}">${n}</button>`)}</div></details>
      <button class="btn" type="button" data-importar>${ic('upload')}Importar</button>`}</div></header>
    <section class="kpis" data-kpis aria-label="Resumo"></section>
    <div class="filters">
      <input type="search" data-f="q" placeholder="Buscar nome, endereço, telefone..." aria-label="Buscar leads">
      ${mostraSeg && h`<select data-f="segmento" aria-label="Segmento">${opcoes([['', 'Todos os segmentos'], ...E.base.segmentos.map((s) => [s.id, s.nome])])}</select>`}
      <select data-f="loc" aria-label="Cidade"></select>
      <select data-f="st" aria-label="Status">${opcoes([['', 'Todos os status'], ...E.base.status.map((s) => [s.id, s.nome]), ['contatadas', 'Já contatados (todas as etapas)'], ['negociando', 'Em andamento (interessado a negociação)']])}</select>
      <select data-f="opp" aria-label="Oportunidade">${opcoes([['', 'Toda oportunidade'], ['Alta', 'Alta'], ['Média', 'Média'], ['Baixa', 'Baixa']])}</select>
      <select data-f="site" aria-label="Site">${opcoes([['', 'Com ou sem site'], ['n', 'Sem site informado'], ['s', 'Com site próprio'], ['d', 'Site não verificado'], ['c', 'Confirmado sem site']])}</select>
      <select data-f="ct" aria-label="Contato">${opcoes([['', 'Qualquer contato'], ['cel', 'Tem celular ou WhatsApp'], ['tel', 'Tem telefone'], ['soc', 'Tem rede social'], ['no', 'Sem telefone']])}</select>
      <button class="btn" type="button" data-avancados aria-expanded="false" aria-controls="avancados">${ic('sliders-horizontal')}Mais filtros</button><button class="btn" type="button" data-limpar>Limpar filtros</button>
      <div class="avancados" id="avancados" hidden>
        <label>Nota mínima<select data-f="nota">${opcoes([['', 'Qualquer'], ['3', '3,0 ou mais'], ['4', '4,0 ou mais'], ['4.5', '4,5 ou mais']])}</select></label>
        <label>Avaliações<select data-f="aval">${opcoes([['', 'Qualquer quantidade'], ['10', '10 ou mais'], ['50', '50 ou mais'], ['100', '100 ou mais'], ['500', '500 ou mais'], ['1000', '1.000 ou mais']])}</select></label>
        <label>Próximo contato<select data-f="prox">${opcoes([['', 'Qualquer data'], ['hoje', 'Hoje ou atrasado'], ['futuro', 'Agendado'], ['sem', 'Sem data marcada']])}</select></label>
        <label>Projeto<select data-f="proj">${opcoes([['', 'Com ou sem projeto'], ['s', 'Com projeto'], ['n', 'Sem projeto']])}</select></label></div></div>
    <div class="recortes" data-recortes hidden></div>
    <section class="panel" aria-label="Leads"><div class="bar"><p data-contagem aria-live="polite"></p><div>
      ${tipo !== 'favoritos' && h`<button class="btn" type="button" data-favoritos aria-pressed="false">Favoritos</button>`}
      <select data-ordem aria-label="Ordenar">${ORDENS.map(([v, t]) => h`<option value="${v}">Ordenar: ${t}</option>`)}</select>
      <span class="seg"><button type="button" data-ver="lista">Lista</button><button type="button" data-ver="funil">Funil</button></span></div></div><div data-main>${esqueletoLista()}</div></section>`);
  const main = $('[data-main]', raiz), avancados = $('#avancados', raiz);

  function pintarFiltros() {
    for (const e of $$('[data-f]', raiz)) { if (e !== document.activeElement || e.tagName === 'SELECT') e.value = F[e.dataset.f]; if (e.tagName === 'SELECT') e.classList.toggle('on', !!e.value); }
    $('[data-f=st]', raiz).hidden = funil; $('[data-ordem]', raiz).value = ordem; $('[data-favoritos]', raiz)?.setAttribute('aria-pressed', !!F.fav);
    for (const b of $$('[data-ver]', raiz)) b.setAttribute('aria-pressed', (b.dataset.ver === 'funil') === funil);
    // Recortes que vêm de um clique em gráfico ou do histórico de importações: aparecem como etiquetas que podem ser retiradas.
    const r = [], [tipo_, de, ate] = F.periodo.split('|'), NOME = { criado: 'Cadastradas', fechado: 'Contratos fechados', contato: 'Contatadas' }[tipo_];
    if (NOME) r.push(['periodo', de === ate ? `${NOME} em ${dataBr(de)}` : `${NOME} de ${dataBr(de)} a ${dataBr(ate)}`]); if (F.importacao) r.push(['importacao', `Da importação nº ${F.importacao}`]); if (F.st.includes(',')) r.push(['st', 'Etapas: ' + F.st.split(',').map((s) => E.base.status.find((x) => x.id === s)?.nome).filter(Boolean).join(', ')]);
    const caixa = $('[data-recortes]', raiz); caixa.hidden = !r.length; por(caixa, r.map(([k, t]) => h`<button class="recorte" type="button" data-tirar="${k}" aria-label="Retirar filtro: ${t}">${t}${ic('x')}</button>`));
    const n = AVANCADOS.filter((k) => F[k]).length; por($('[data-avancados]', raiz), h`${ic('sliders-horizontal')}Mais filtros${n > 0 && h` <span class="cnt">${n}</span>`}`); $('[data-limpar]', raiz).disabled = !usados().length;
    const s = consulta({ ...F, ordem: ordem === 'opp' ? '' : ordem, ver: tipo === 'funil' ? (funil ? '' : 'lista') : funil ? 'funil' : '' }); history.replaceState(null, '', location.pathname + (s && '?' + s));
  }
  async function pintarResumo() {
    const alvo = seg?.id || F.segmento, r = await api('GET', '/resumo?' + consulta({ segmento: alvo })); if (!vivo()) return; resumo = r; const k = r.indicadores;
    const numero = (n, c) => h`<b data-n="${n}" data-k="${c}">${num(n)}</b>`, primeira = !memoria.size;
    por($('[data-kpis]', raiz), [['Leads totais', numero(k.total, 'total'), seg ? 'neste segmento' : 'no filtro de segmento'], ['Alta oportunidade', numero(k.alta, 'alta'), `${E.base.pontuacao.alta} pontos ou mais`], ['Sem site informado', numero(k.sem_site, 'sem'), 'inclui quem só tem rede social'], ['Com telefone', numero(k.com_telefone, 'tel'), `${num(k.celulares)} com WhatsApp ou celular`],
      ['Nota média', k.nota == null ? 'Sem dado' : k.nota.toLocaleString('pt-BR', { maximumFractionDigits: 2 }), 'no Google Maps']].map(([a, b, c]) => h`<div class="kpi" data-pulsa><span>${a}</span>${typeof b === 'string' ? h`<b>${b}</b>` : b}<small>${c}</small></div>`));
    if (primeira) entrar($$('.kpi', raiz)); numeros($('[data-kpis]', raiz), memoria);
    const ufs = {}; for (const c of r.cidades) { const u = (ufs[c.uf || '-'] ??= { n: 0, c: [] }); u.n += c.n; if (c.cidade) u.c.push(c); }
    por($('[data-f=loc]', raiz), h`<option value="">Todas as cidades</option>${Object.keys(ufs).sort((a, b) => (a === '-') - (b === '-') || a.localeCompare(b)).map((u) => (u === '-' ? h`<option value="-">Sem estado (${ufs[u].n})</option>` : h`<optgroup label="${u}"><option value="${u}">Todo o estado: ${u} (${ufs[u].n})</option>${ufs[u].c.map((c) => h`<option value="${u}|${c.cidade}">${c.cidade} (${c.n})</option>`)}</optgroup>`))}`);
    $('[data-f=loc]', raiz).value = F.loc;
  }

  /* ---------- Lista ---------- */
  const linha = (x) => h`<tr data-linha="${x.id}"><td class="c-fav">${favorito(x)}</td><td class="c-who">${quem(x)}${mostraSeg && h`<div class="de-seg">${segmento(x.segmento_id)?.nome}</div>`}</td><td class="c-opp">${oportunidade(x)}</td>
    <td class="c-goo num">${x.nota != null ? h`<b>${ic('star', 'cheia')} ${nota(x.nota)}</b>${x.avaliacoes != null && h`<span class="sub">${num(x.avaliacoes)} aval.</span>`}` : h`<span class="sub">Sem nota</span>`}</td>
    <td class="c-site">${etiquetaSite(x)}</td><td class="c-tel">${telefoneBotao(x)}</td><td class="c-lnk">${icones(x)}</td><td class="c-st">${seletorStatus(x)}${proximo(x)}</td>
    <td class="c-act"><div class="acts"><button class="mini sq" type="button" data-completo="${x.id}" title="Copiar dados do lead" aria-label="Copiar dados de ${x.nome}">${ic('copy')}</button><button class="mini" type="button" data-abrir="${x.id}">Detalhes${x.tem_observacoes ? h`<i class="ponto" title="Tem observações"></i>` : ''}</button></div></td></tr>`;
  const NOMES = { Alta: ['Alta oportunidade', 'comece por aqui'], Média: ['Média oportunidade', ''], Baixa: ['Baixa oportunidade', 'a maioria já tem site'], due: ['Contatar hoje ou atrasado', ''], next: ['Agendados', ''], none: ['Sem data marcada', ''], '-': ['Sem estado', ''] };
  function pintarLista() {
    const filtrou = usados().length > 0; por($('[data-contagem]', raiz), h`<b>${num(total)}</b> ${total === 1 ? 'lead exibido' : 'leads exibidos'}${filtrou && resumo && resumo.indicadores.total > total && ` de ${num(resumo.indicadores.total)}`}`);
    if (!total) return por(main, filtrou ? vazio('Nenhum lead com esses filtros', 'Tente remover algum filtro ou buscar por outro termo.', h`<button class="btn" type="button" data-limpar>Limpar filtros</button>`)
      : tipo === 'favoritos' ? vazio('Nenhum favorito ainda', 'Clique na estrela de um lead para encontrá-lo rápido aqui.', h`<a class="btn" href="/leads">Ver todos os leads</a>`)
        : vazio(seg ? 'Este segmento ainda não tem empresas' : 'Nenhuma empresa cadastrada', 'Importe uma planilha do Google Maps ou cadastre a primeira empresa manualmente.', pode('comercial') && h`<div class="contact centro"><button class="btn pri" type="button" data-importar>Importar planilha</button><button class="btn" type="button" data-novo-lead>Cadastrar empresa</button></div>`));
    const chaves = { opp: ['Alta', 'Média', 'Baixa'], date: ['due', 'next', 'none'], city: grupos.map((g) => g.g).sort((a, b) => (a === '-') - (b === '-') || a.localeCompare(b)) }[ordem];
    const corpo = chaves ? chaves.map((k) => [k, grupos.find((g) => g.g === k)?.n || 0]).filter(([, n]) => n).map(([k, n]) => { const xs = itens.filter((x) => x.grupo === k), fechado = fechados.has(k); if (!fechado && !xs.length) return ''; const [t, obs] = NOMES[k] || [k, '']; return h`<tbody><tr class="grp"><td colspan="9"><button type="button" data-grupo="${k}" aria-expanded="${fechado ? 'false' : 'true'}">${ic('chevron-right')}${t} <span class="cnt num">${num(n)}</span><span class="sub">${obs}</span></button></td></tr>${!fechado && xs.map(linha)}</tbody>`; }) : h`<tbody>${itens.map(linha)}</tbody>`;
    por(main, h`<table class="leads"><thead><tr><th class="w-fav"><span class="so-leitor">Favorito</span></th><th>Lead</th><th class="w-opp">Oportunidade</th><th class="w-goo">Google</th><th class="w-site">Site</th><th class="w-tel">Telefone</th><th class="w-lnk">Links</th><th class="w-st">Status</th><th class="w-act">Ações</th></tr></thead>${corpo}</table>${mais && h`<div class="mais"><button class="btn" type="button" data-mais>Carregar mais</button></div>`}`);
    const b = $('[data-mais]', main); if (b) { olheiro.disconnect(); olheiro.observe(b); }
  }
  async function carregarLista(manter = false) {
    const v = ++vez, n = manter ? Math.min(200, Math.max(60, itens.length)) : 60; main.classList.add('carregando');
    try {
      const r = await api('GET', '/leads?' + consulta({ ...pedido(), por: n, ocultar: [...fechados].join(',') })); if (v !== vez || !vivo()) return;
      ({ total, grupos, itens } = r); mais = r.tem_mais; pagina = Math.ceil(n / 60); if (n % 60 && mais) { itens = itens.slice(0, Math.floor(n / 60) * 60); pagina = Math.floor(n / 60); } pintarLista();
    } finally { if (v === vez) main.classList.remove('carregando'); }
  }
  let buscando = false;
  async function carregarMais() {
    if (buscando || !mais || funil) return; buscando = true; const v = vez;
    const r = await tentar(() => api('GET', '/leads?' + consulta({ ...pedido(), por: 60, pagina: pagina + 1, ocultar: [...fechados].join(',') }))); buscando = false;
    if (!r || v !== vez || !vivo()) return; const ja = new Set(itens.map((x) => x.id)); itens.push(...r.itens.filter((x) => !ja.has(x.id))); pagina++; mais = r.tem_mais; pintarLista();
  }
  const olheiro = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) carregarMais(); }, { rootMargin: '600px' });

  /* ---------- Funil ---------- */
  const cartao = (x) => h`<article class="kc" draggable="${pode('comercial') ? 'true' : 'false'}" data-id="${x.id}">${quem(x)}${mostraSeg && h`<div class="de-seg">${segmento(x.segmento_id)?.nome}</div>`}<div>${oportunidade(x)}${proximo(x)}</div><div class="contact">${telefoneBotao(x)}${x.whatsapp && h`<a class="mini wa" href="https://wa.me/${x.whatsapp}" target="_blank" rel="noopener noreferrer">WhatsApp</a>`}</div>${seletorStatus(x)}</article>`;
  function pintarFunil() {
    por($('[data-contagem]', raiz), h`<b>${num(total)}</b> ${total === 1 ? 'lead no funil' : 'leads no funil'}`);
    const q = $('.board', main), rolagem = q ? [q.scrollLeft, $$('.lista-col', q).map((c) => c.scrollTop)] : null;
    por(main, h`<div class="board">${colunas.map((c) => { const s = E.base.status.find((y) => y.id === c.status); return h`<section class="col" data-col="${c.status}" style="--c:${s.cor}" aria-label="${s.nome}: ${c.total}"><h2><span class="dot"></span>${s.nome} <span class="sub num">${num(c.total)}</span></h2><div class="lista-col">${c.itens.map(cartao)}${c.total > c.itens.length && h`<button class="btn cheio" type="button" data-mais-col="${c.status}">Mostrar mais ${num(Math.min(30, c.total - c.itens.length))}</button>`}</div></section>`; })}</div>`);
    if (rolagem) { const b = $('.board', main); b.scrollLeft = rolagem[0]; $$('.lista-col', b).forEach((c, i) => { c.scrollTop = rolagem[1][i]; }); }
  }
  async function carregarFunil() {
    const v = ++vez; main.classList.add('carregando');
    try { const r = await api('GET', '/funil?' + consulta(pedido())); if (v !== vez || !vivo()) return; ({ colunas, total } = r); pintarFunil(); } finally { if (v === vez) main.classList.remove('carregando'); }
  }
  async function maisColuna(st) {
    const c = colunas.find((x) => x.status === st), r = await tentar(() => api('GET', '/leads?' + consulta({ ...pedido(), st, por: 30, pagina: Math.floor(c.itens.length / 30) + 1 }))); if (!r || !vivo()) return;
    const ja = new Set(c.itens.map((x) => x.id)); c.itens.push(...r.itens.filter((x) => !ja.has(x.id))); c.total = r.total; pintarFunil();
  }
  const carregar = (manter) => (funil ? carregarFunil() : carregarLista(manter));
  const recarregar = (manter) => { pintarFiltros(); return tentar(() => carregar(manter)); };

  /* ---------- Ações ---------- */
  const achar = (id) => itens.find((x) => x.id === Number(id)) || colunas.flatMap((c) => c.itens).find((x) => x.id === Number(id));
  // A tela muda na hora; se o servidor recusar, volta ao que era.
  async function trocarStatus(id, st) {
    const x = achar(id), de = x.status; if (de === st) return;
    const mover = (a, b) => { x.status = b; if (!funil) return; const o = colunas.find((c) => c.status === a), d = colunas.find((c) => c.status === b); o.itens = o.itens.filter((y) => y !== x); o.total--; d.itens.unshift(x); d.total++; };
    mover(de, st); if (funil) pintarFunil(); else { const s = $(`[data-st="${id}"]`, main); s.value = st; s.style.setProperty('--c', corStatus(st)); }
    try { await api('PATCH', '/leads/' + id, { status: st }); aviso('Status: ' + E.base.status.find((s) => s.id === st).nome); await mudou(); if (!funil && F.st) await carregarLista(true); }
    catch (e) { mover(st, de); if (funil) pintarFunil(); else pintarLista(); if (e.status !== 401) aviso(e.message, true); }
  }
  raiz.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.abrir) abrirLead(d.abrir);
    else if (d.fav) { const x = achar(d.fav), v = x.favorito ? 0 : 1; b.setAttribute('aria-pressed', !!v); x.favorito = v; if (await tentar(() => api('PATCH', '/leads/' + d.fav, { favorito: v }))) { await tentar(mudou); if (F.fav || tipo === 'favoritos') { await recarregar(true); await tentar(pintarResumo); } } else { x.favorito = v ? 0 : 1; b.setAttribute('aria-pressed', !v); } }
    else if (d.completo) { const x = await tentar(() => api('GET', '/leads/' + d.completo)); if (x) copiar(textoLead(x), 'Dados do lead copiados'); }
    else if (d.grupo) { if (!fechados.delete(d.grupo)) fechados.add(d.grupo); await tentar(() => carregarLista(true)); $(`[data-grupo="${CSS.escape(d.grupo)}"]`, main)?.focus(); }
    else if (d.ver) { const v = d.ver === 'funil'; if (v !== funil) { funil = v; por(main, esqueletoLista()); recarregar(); } }
    else if ('mais' in d) carregarMais(); else if (d.maisCol) maisColuna(d.maisCol);
    else if ('favoritos' in d) { F.fav = F.fav ? '' : '1'; recarregar(); }
    else if ('limpar' in d) { Object.assign(F, VAZIO); const q = $('[data-f=q]', raiz); q.value = ''; await Promise.all([recarregar(), tentar(pintarResumo)]); q.focus(); }
    else if (d.tirar) { F[d.tirar] = ''; recarregar(); }
    else if ('importar' in d) abrirImportacao({ segmento_id: seg?.id || '' });
    else if ('avancados' in d) { avancados.hidden = !avancados.hidden; b.setAttribute('aria-expanded', !avancados.hidden); }
    else if ('novoLead' in d) novoLead({ segmento_id: seg?.id || F.segmento });
    else if (d.exportar) { const a = document.createElement('a'); a.href = '/api/exportar?' + consulta({ ...pedido(), st: funil ? '' : F.st, formato: d.exportar }); a.download = ''; a.click(); aviso('Exportação iniciada'); }
    else if ('copiar' in d) {
      const l = funil ? colunas.flatMap((c) => c.itens) : itens.filter((x) => !fechados.has(x.grupo)); if (!l.length) return aviso('Nenhum lead nesta lista');
      if (l.length > 200) return aviso('São muitos leads para copiar. Use Exportar ou filtre a lista.', true);
      b.disabled = true; const r = await tentar(async () => { const s = []; for (let i = 0; i < l.length; i += 10) s.push(...await Promise.all(l.slice(i, i + 10).map((x) => api('GET', '/leads/' + x.id)))); return s; }); b.disabled = false; if (r) copiar(r.map(textoLead).join('\n\n'), plural(r.length, 'lead copiado', 'leads copiados'));
    }
  });
  raiz.addEventListener('change', (e) => { const d = e.target.dataset; if (d.st) trocarStatus(d.st, e.target.value); else if ('ordem' in d) { ordem = e.target.value; fechados.clear(); recarregar(); } else if (d.f && d.f !== 'q') { F[d.f] = e.target.value; if (d.f === 'segmento') { F.loc = ''; tentar(pintarResumo); } recarregar(); } });
  let espera; $('[data-f=q]', raiz).addEventListener('input', (e) => { F.q = e.target.value; clearTimeout(espera); espera = setTimeout(() => vivo() && recarregar(), 200); });

  /* Arrastar no funil. Perto das bordas o quadro rola sozinho. */
  let arrasto = null; const limpar = () => { for (const o of $$('.over', main)) o.classList.remove('over'); $('.arrastando', main)?.classList.remove('arrastando'); arrasto = null; };
  main.addEventListener('dragstart', (e) => { const k = e.target.closest?.('.kc'); if (!k) return; arrasto = k.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrasto); requestAnimationFrame(() => k.classList.add('arrastando')); });
  main.addEventListener('dragover', (e) => { if (!arrasto) return; const c = e.target.closest('.col'), q = $('.board', main), r = q.getBoundingClientRect(); if (e.clientX > r.right - 70) q.scrollLeft += 14; else if (e.clientX < r.left + 70) q.scrollLeft -= 14; for (const o of $$('.over', main)) if (o !== c) o.classList.remove('over'); if (c) { e.preventDefault(); c.classList.add('over'); } });
  main.addEventListener('drop', (e) => { const c = e.target.closest('.col'), id = arrasto; if (!c || !id) return; e.preventDefault(); limpar(); trocarStatus(id, c.dataset.col); });
  main.addEventListener('dragend', limpar);

  if (AVANCADOS.some((k) => F[k])) { avancados.hidden = false; $('[data-avancados]', raiz).setAttribute('aria-expanded', 'true'); }
  $('[data-f=q]', raiz).value = F.q; await pintarResumo(); if (!vivo()) return {}; pintarFiltros(); await carregar();
  return { titulo: TITULO[0], segmento: seg?.id, sair: () => { olheiro.disconnect(); clearTimeout(espera); }, atualizar: async () => { movimento.ligado = false; try { await pintarResumo(); await carregar(true); } finally { movimento.ligado = true; } } };
}
