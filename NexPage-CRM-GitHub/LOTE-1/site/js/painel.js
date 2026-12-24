/* Dashboard: indicadores, gráficos, próximos contatos e atividade recente. Todo gráfico leva aos registros que o formam. */
import { $, $$, h, ic, por, api, E, consulta, num, reais, dataBr, quando, foto, lugar, plural, opcoes, tentar, pode } from './nucleo.js';
import { barras, evolucao, linhas, colunas, partes, funilConversao, empilhadas, intervalos, mesCurto, mesLongo, esconder } from './graficos.js';
import { abrirLead, iconeAtividade, textoAtividade } from './detalhe.js';
import { abrirImportacao } from './importar.js';
import { entrar, numeros } from './movimento.js';

export const cartaoKpi = (nome, valor, obs, href) => (href ? h`<a class="kpi" href="${href}"><span>${nome}</span><b>${valor}</b><small>${obs}</small></a>` : h`<div class="kpi"><span>${nome}</span><b>${valor}</b><small>${obs}</small></div>`);
export const pct = (a, b) => (b ? (a / b).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 }) : 'Sem dado');
const PERIODO = { 7: 'nos últimos 7 dias', 30: 'nos últimos 30 dias', 90: 'nos últimos 90 dias', 365: 'nos últimos 12 meses' };

// Curva pequena com a mesma série do gráfico grande. Sem movimento no período, não há o que desenhar.
function curva(valores) {
  const max = Math.max(...valores), min = Math.min(...valores); if (max === min || valores.length < 2) return '';
  const p = valores.map((v, i) => `${((100 * i) / (valores.length - 1)).toFixed(2)},${(26 - (24 * (v - min)) / (max - min)).toFixed(2)}`);
  return h`<svg class="curva" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,28 ${p.join(' ')} 100,28"/><polyline points="${p.join(' ')}"/></svg>`;
}
const cartao = ({ nome, n, f = 'num', texto, obs, href, serie }) => { const t = href ? 'a' : 'div', b = texto != null ? h`<b>${texto}</b>` : h`<b class="num" data-n="${n}" data-k="${nome}" data-f="${f}">${f === 'reais' ? reais(n, true) : f === 'pct' ? pct(n, 1) : num(n)}</b>`; return h`<${t} class="${serie ? 'kpi destaque' : 'celula'}" data-pulsa ${href && h`href="${href}"`}><span>${nome}</span>${b}<small>${obs}</small>${serie && curva(serie)}</${t}>`; };

export async function telaPainel({ raiz, consulta: url, vivo }) {
  let dias = url.get('dias') || '30', seg = url.get('segmento') || '', vez = 0; const memoria = new Map();
  async function carregar() {
    const v = ++vez, corpo = $('[data-corpo]', raiz); corpo?.classList.add('carregando');
    const d = await api('GET', '/painel?' + consulta({ dias, segmento: seg })); if (!vivo() || v !== vez) return; const s = d.situacao, com = (o) => '/leads?' + consulta({ ...o, segmento: seg }), P = d.evolucao.pontos, soma = (k) => P.reduce((a, p) => a + p[k], 0);
    if (!corpo) por(raiz, h`<header class="cab"><div><h1>Dashboard</h1><p class="lead">Visão geral da prospecção da NexPage</p></div><div class="actions"><select data-seg aria-label="Segmento">${opcoes([['', 'Todos os segmentos'], ...E.base.segmentos.map((x) => [x.id, x.nome])], seg)}</select>
      <span class="seg" role="group" aria-label="Período dos gráficos">${[['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['365', '12 meses']].map(([n, t]) => h`<button type="button" data-dias="${n}">${t}</button>`)}</span>${pode('comercial') && h`<button class="btn" type="button" data-importar>${ic('upload')}Importar</button>`}</div></header><div data-corpo></div>`);
    for (const b of $$('[data-dias]', raiz)) b.setAttribute('aria-pressed', b.dataset.dias === dias);
    const c = $('[data-corpo]', raiz), quandoP = PERIODO[d.dias], novos = soma('novos'), receita = d.receita_mensal.map((x) => x.valor); c.classList.remove('carregando');
    por(c, h`<section class="destaques" aria-label="Indicadores principais">${[
      { nome: 'Total de leads', n: s.total, obs: novos ? `${num(novos)} ${quandoP}` : `nenhum novo ${quandoP}`, href: com({}), serie: P.map((p) => p.total) },
      { nome: 'Empresas contatadas', n: s.contatadas, obs: pct(s.contatadas, s.total) + ' da base', href: com({ st: 'contatadas' }), serie: P.map((p) => p.contatos) },
      { nome: 'Contratos fechados', n: s.fechados, obs: soma('fechados') ? `${num(soma('fechados'))} ${quandoP}` : `nenhum ${quandoP}`, href: com({ st: 'fechado' }), serie: P.map((p) => p.fechados) },
      { nome: 'Receita realizada', n: d.receita.realizada, f: 'reais', obs: 'recebimentos confirmados', href: '/financeiro', serie: receita }].map(cartao)}</section>
      <section class="faixa" aria-label="Outros indicadores">${[
      { nome: 'Segmentos', n: d.segmentos_total, obs: `${num(d.segmentos.filter((x) => x.total).length)} com empresas`, href: '/segmentos' },
      { nome: 'Sem site informado', n: s.sem_site, obs: s.site_desconhecido ? `mais ${num(s.site_desconhecido)} não verificadas` : 'inclui só rede social', href: com({ site: 'n' }) },
      { nome: 'Com site próprio', n: s.com_site, obs: pct(s.com_site, s.total) + ' da base', href: com({ site: 's' }) },
      { nome: 'Alta oportunidade', n: s.alta, obs: `${E.base.pontuacao.alta} pontos ou mais`, href: com({ opp: 'Alta' }) },
      { nome: 'Em negociação', n: s.negociacao, obs: 'de interessado a negociação', href: com({ st: 'negociando' }) },
      s.contatadas ? { nome: 'Taxa de conversão', n: s.fechados / s.contatadas, f: 'pct', obs: 'fechados sobre contatadas' } : { nome: 'Taxa de conversão', texto: 'Sem dado', obs: 'ninguém contatado ainda' },
      { nome: 'Receita estimada', n: d.receita.estimada, f: 'reais', obs: 'propostas em aberto', href: '/financeiro' }].map(cartao)}</section>
      <div class="grade"><section class="panel bloco largo"><h2>Evolução de leads</h2><div data-g="leads"></div></section>
        <section class="panel bloco dupla"><div><h2>Oportunidade</h2><div data-g="oportunidade"></div></div><div><h2>Site próprio</h2><div data-g="site"></div></div></section>
        <section class="panel bloco"><h2>Empresas por segmento</h2><div data-g="segmentos"></div></section>
        <section class="panel bloco"><h2>Funil de conversão</h2><div data-g="conversao"></div></section>
        <section class="panel bloco"><h2>Próximos contatos</h2>${d.proximos.length ? h`<ul class="itens-lista">${d.proximos.map((x) => h`<li><button class="item" type="button" data-lead="${x.id}">${foto(x)}<span><b>${x.nome}</b><small>${lugar(x)}</small></span><time class="${x.proximo_contato <= d.hoje && 'atraso'}">${x.proximo_contato === d.hoje ? 'Hoje' : dataBr(x.proximo_contato).slice(0, 5)}</time></button></li>`)}</ul>` : h`<p class="g-vazio">Nada marcado para os próximos 7 dias. Defina a data em "Próximo contato", nos detalhes do lead.</p>`}</section>
        <section class="panel bloco largo"><h2>Desempenho comercial por segmento</h2><div data-g="desempenho"></div></section>
        <section class="panel bloco"><h2>Leads por etapa do funil</h2><div data-g="etapas"></div></section>
        <section class="panel bloco largo"><h2>Evolução de contatos</h2><div data-g="contatos"></div></section>
        <section class="panel bloco"><h2>Contratos fechados</h2><div data-g="contratos"></div></section>
        <section class="panel bloco largo"><h2>Receita mensal</h2><div data-g="receita"></div></section>
        <section class="panel bloco"><h2>Atividade recente</h2>${d.recentes.length ? h`<ol class="linha-tempo">${d.recentes.slice(0, 5).map((a) => h`<li>${ic(iconeAtividade(a))}<div><button class="nome-link" type="button" data-lead="${a.empresa_id}">${a.empresa}</button> ${textoAtividade(a)}<small>${quando(a.quando)} · ${a.usuario}</small></div></li>`)}</ol>` : h`<p class="g-vazio">Mudanças de status, contatos e propostas aparecem aqui.</p>`}</section></div>`);
    const g = (n) => $(`[data-g="${n}"]`, c), empresas = (n) => ({ valor: num(n), nome: n === 1 ? 'empresa' : 'empresas' });
    linhas(g('leads'), { titulo: 'Evolução de leads', altura: 250, series: [{ id: 'total', nome: 'Empresas na base', cor: '--g1' }], pontos: intervalos(d.evolucao, 'criado', seg), dicas: (p) => [{ valor: num(p.total), nome: 'na base', cor: 'var(--g1)' }, { valor: num(p.novos), nome: p.novos === 1 ? 'nova' : 'novas' }] });
    partes(g('oportunidade'), [{ nome: 'Alta', valor: s.alta, cor: '--opp-a', href: com({ opp: 'Alta' }) }, { nome: 'Média', valor: s.media, cor: '--opp-m', href: com({ opp: 'Média' }) }, { nome: 'Baixa', valor: s.baixa, cor: '--opp-b', href: com({ opp: 'Baixa' }) }]);
    partes(g('site'), [{ nome: 'Com site próprio', valor: s.com_site, cor: '--g1', href: com({ site: 's' }) }, { nome: 'Sem site informado', valor: s.sem_site, cor: '--g2', href: com({ site: 'n' }) }, { nome: 'Não verificado', valor: s.site_desconhecido, cor: '--opp-b', href: com({ site: 'd' }) }]);
    const naLista = d.segmentos.filter((x) => (!seg || x.id === Number(seg)) && x.total).sort((a, b) => b.total - a.total), topo = naLista.slice(0, 11), resto = naLista.slice(11);
    barras(g('segmentos'), [...topo.map((x) => ({ nome: x.nome, valor: x.total, href: '/segmentos/' + x.slug, detalhes: [empresas(x.total), { valor: num(x.alta), nome: 'de alta oportunidade' }, { valor: num(x.sem_site), nome: 'sem site informado' }] })), ...(resto.length ? [{ nome: plural(resto.length, 'outro segmento', 'outros segmentos'), valor: resto.reduce((a, x) => a + x.total, 0), href: '/segmentos' }] : [])], { vazio: 'Importe uma planilha para ver a distribuição.' });
    // Quem está em uma etapa já passou pelas anteriores. "Sem interesse" conta como contatada.
    const em = Object.fromEntries(d.etapas.map((x) => [x.id, x.total])), ate = (l) => ({ valor: l.reduce((a, k) => a + em[k], 0), href: com({ st: l.join(',') }) });
    funilConversao(g('conversao'), [{ nome: 'Leads', valor: s.total, href: com({}) }, { nome: 'Contatadas', valor: s.contatadas, href: com({ st: 'contatadas' }) }, { nome: 'Interessadas', ...ate(['interessado', 'reuniao', 'proposta', 'negociacao', 'fechado']) }, { nome: 'Com proposta', ...ate(['proposta', 'negociacao', 'fechado']) }, { nome: 'Fechadas', ...ate(['fechado']) }], { vazio: 'O funil aparece quando houver leads.' });
    empilhadas(g('desempenho'), topo.map((x) => ({ nome: x.nome, href: '/segmentos/' + x.slug, fechadas: x.fechados, negociando: x.negociacao, contatadas: x.contatadas - x.negociacao - x.fechados, novas: x.total - x.contatadas, resumo: `${pct(x.contatadas, x.total)} contatadas` })), [{ id: 'fechadas', nome: 'Contrato fechado', cor: '--g3' }, { id: 'negociando', nome: 'Em negociação', cor: '--g2' }, { id: 'contatadas', nome: 'Contatadas', cor: '--g1' }, { id: 'novas', nome: 'Ainda não contatadas', cor: '--neutro' }], { vazio: 'Importe uma planilha para comparar os segmentos.' });
    barras(g('etapas'), d.etapas.map((x) => ({ nome: x.nome, valor: x.total, href: com({ st: x.id }), detalhes: [empresas(x.total), { valor: pct(x.total, s.total), nome: 'do total' }] })), { vazio: 'O funil aparece quando houver leads.' });
    evolucao(g('contatos'), d.evolucao, seg);
    colunas(g('contratos'), { titulo: 'Contratos fechados', nome: 'Contratos', cor: '--g3', pontos: intervalos(d.evolucao, 'fechado', seg).map((p) => ({ ...p, valor: p.fechados })), vazio: `Nenhum contrato fechado ${quandoP}.` });
    colunas(g('receita'), { titulo: 'Receita mensal', nome: 'Recebido', formato: reais, eixo: (n) => reais(n, true), pontos: d.receita_mensal.map((x) => ({ rotulo: mesLongo(x.mes + '-01'), curto: mesCurto(x.mes + '-01'), valor: x.valor, href: '/financeiro?mes=' + x.mes })) });
    if (!memoria.size) entrar($$('.kpi,.faixa,.grade>section', c), { atraso: 0.045 }); numeros(c, memoria);
  }
  raiz.addEventListener('click', (e) => { const b = e.target.closest('[data-dias],[data-lead],[data-importar]'); if (!b) return; if (b.dataset.lead) return abrirLead(b.dataset.lead); if ('importar' in b.dataset) return abrirImportacao({ segmento_id: seg }); dias = b.dataset.dias; guardar(); });
  raiz.addEventListener('change', (e) => { if ('seg' in e.target.dataset) { seg = e.target.value; guardar(); } });
  const guardar = () => { const q = consulta({ dias: dias === '30' ? '' : dias, segmento: seg }); history.replaceState(null, '', '/' + (q && '?' + q)); tentar(carregar); };
  await carregar();
  return { atualizar: carregar, sair: esconder };
}
