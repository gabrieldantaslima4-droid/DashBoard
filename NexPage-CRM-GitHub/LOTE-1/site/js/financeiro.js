/* Financeiro: propostas, contratos, recebimentos e renovações. */
import { $, h, ic, por, api, pode, formulario, confirmar, opcoes, tentar, aviso, reais, dataBr, hoje, plural, vazio, Falha } from './nucleo.js';
import { colunas, mesCurto, mesLongo, esconder } from './graficos.js';
import { cartaoKpi } from './painel.js';
import { abrirProjeto, campoEmpresa, escolherEmpresa } from './projetos.js';
import { abrirLead } from './detalhe.js';

const TIPO = { projeto: 'Projeto', manutencao: 'Manutenção', outro: 'Outro' };
function formLancamento(l) {
  const campos = [{ id: 'tipo', nome: 'Tipo', tipo: 'select', opcoes: Object.entries(TIPO) }, { id: 'projeto_id', nome: 'Projeto', tipo: 'select', opcoes: [['', 'Sem projeto']] }, { id: 'valor', nome: 'Valor (R$)', tipo: 'dinheiro', obrigatorio: true }, { id: 'vencimento', nome: 'Vencimento', tipo: 'date', obrigatorio: true }, { id: 'pago_em', nome: 'Recebido em', tipo: 'date', dica: 'Deixe vazio enquanto não receber.' }, { id: 'descricao', nome: 'Descrição', exemplo: 'Entrada, parcela 2...' }];
  formulario({ titulo: l ? 'Editar recebimento' : 'Novo recebimento', texto: l?.empresa, campos, valores: l || { vencimento: hoje() }, salvar: async (d, f) => {
    const empresa_id = l?.empresa_id || f.elements.empresa_id.value; if (!empresa_id) throw new Falha('Escolha uma empresa da lista.', 400);
    await api(l ? 'PATCH' : 'POST', '/lancamentos' + (l ? '/' + l.id : ''), { ...d, empresa_id, projeto_id: d.projeto_id || null }); aviso('Recebimento salvo'); dispatchEvent(new Event('gravou'));
  }, aoMontar: (f) => {
    const projetos = async (id) => { const r = await tentar(() => api('GET', '/leads/' + id)); if (r) por(f.elements.projeto_id, opcoes([['', 'Sem projeto'], ...r.projetos.map((p) => [p.id, p.nome])], l?.projeto_id || '')); };
    if (l) projetos(l.empresa_id); else { $('.campos', f).insertAdjacentHTML('afterbegin', String(campoEmpresa)); $('[data-empresa]', f).autofocus = true; escolherEmpresa(f, { ao: projetos }); }
  } });
}

export async function telaFinanceiro({ raiz, consulta: url, vivo }) {
  // O mês vem do clique em um gráfico, aqui ou no dashboard.
  let d, mes = /^\d{4}-\d\d$/.test(url.get('mes') || '') ? url.get('mes') : '', filtro = mes ? 'recebidos' : 'abertos';
  const dado = (t, v, c = '') => h`<td class="${c}" data-t="${t}">${v}</td>`;
  function lista() {
    const l = d.lancamentos.filter((x) => (filtro === 'abertos' ? !x.pago_em : filtro === 'recebidos' ? x.pago_em && (!mes || x.pago_em.startsWith(mes)) : true)), e = pode('comercial');
    return h`${mes && filtro === 'recebidos' && h`<div class="recortes dentro"><button class="recorte" type="button" data-tirar-mes aria-label="Retirar filtro de mês">Recebidos em ${mesLongo(mes + '-01')}${ic('x')}</button></div>`}${l.length ? h`<table class="dados"><thead><tr><th>Empresa</th><th>Tipo</th><th class="dir">Valor</th><th>Vencimento</th><th>Situação</th><th></th></tr></thead><tbody>${l.map((x) => h`<tr><td><button class="name" type="button" data-lead="${x.empresa_id}">${x.empresa}</button><div class="sub">${[x.projeto, x.descricao].filter(Boolean).join(', ')}</div></td>${dado('Tipo', TIPO[x.tipo])}${dado('Valor', reais(x.valor), 'dir num')}${dado('Vencimento', dataBr(x.vencimento))}
      ${dado('Situação', x.pago_em ? h`<span class="situacao bom">${ic('circle-check')}Recebido em ${dataBr(x.pago_em)}</span>` : x.vencimento < d.hoje ? h`<span class="situacao ruim">${ic('triangle-alert')}Atrasado</span>` : h`<span class="situacao">${ic('calendar')}A receber</span>`)}<td class="acoes-col">${e && h`<div class="acts">${!x.pago_em && h`<button class="mini" type="button" data-recebi="${x.id}">Marcar como recebido</button>`}<button class="mini sq" type="button" data-editar="${x.id}" aria-label="Editar recebimento de ${x.empresa}">${ic('pencil')}</button><button class="mini sq" type="button" data-apagar="${x.id}" aria-label="Excluir recebimento de ${x.empresa}">${ic('trash-2')}</button></div>`}</td></tr>`)}</tbody></table>`
      : vazio(filtro === 'recebidos' ? 'Nenhum recebimento confirmado' : filtro === 'abertos' ? 'Nada a receber' : 'Nenhum recebimento cadastrado', 'Cadastre parcelas e mensalidades para acompanhar a receita realizada.')}`;
  }
  async function carregar() {
    const r = await api('GET', '/financeiro'); if (!vivo()) return; d = r;
    por(raiz, h`<header class="cab"><div><h1>Financeiro</h1><p class="lead">Propostas, contratos e recebimentos. Os valores vêm dos projetos e do que você cadastrar aqui.</p></div>${pode('comercial') && h`<div class="actions"><button class="btn pri" type="button" data-novo>${ic('plus')}Novo recebimento</button></div>`}</header>
      <section class="kpis">${cartaoKpi('Receita estimada', reais(d.estimada), plural(d.propostas.length, 'proposta em aberto', 'propostas em aberto'))}${cartaoKpi('Valor contratado', reais(d.contratada), 'soma dos projetos')}${cartaoKpi('Receita realizada', reais(d.realizada), 'recebimentos confirmados')}${cartaoKpi('A receber', reais(d.a_receber), d.atrasado ? `${reais(d.atrasado)} em atraso` : 'nada em atraso')}${cartaoKpi('Mensalidades ativas', reais(d.mensal), 'publicados e em manutenção')}</section>
      <div class="grade"><section class="panel bloco largo"><h2>Recebido por mês</h2><div data-grafico></div></section>
        <section class="panel bloco"><h2>Renovações em 60 dias</h2>${d.renovacoes.length ? h`<ul class="itens-lista">${d.renovacoes.map((p) => h`<li><button class="item" type="button" data-projeto="${p.id}">${ic('calendar')}<span><b>${p.empresa}</b><small>${p.dominio || p.nome}</small></span><time class="${p.renovacao < d.hoje && 'atraso'}">${dataBr(p.renovacao)}</time></button></li>`)}</ul>` : h`<p class="g-vazio">Nenhuma renovação próxima. As datas vêm do cadastro de cada projeto.</p>`}</section></div>
      <section class="panel" id="recebimentos"><div class="bar"><h2>Recebimentos</h2><div><span class="seg">${[['abertos', 'A receber'], ['recebidos', 'Recebidos'], ['todos', 'Todos']].map(([k, t]) => h`<button type="button" data-filtro="${k}" aria-pressed="${filtro === k ? 'true' : 'false'}">${t}</button>`)}</span></div></div><div data-lista>${lista()}</div></section>
      ${d.propostas.length > 0 && h`<section class="panel separado"><div class="bar"><h2>Propostas em aberto</h2></div><ul class="itens-lista cheia">${d.propostas.map((p) => h`<li><button class="item" type="button" data-projeto="${p.id}">${ic('handshake')}<span><b>${p.empresa}</b><small>${p.nome}</small></span><b class="num">${reais(p.proposta)}</b></button></li>`)}</ul></section>`}`);
    colunas($('[data-grafico]', raiz), { titulo: 'Recebido por mês', nome: 'Recebido', formato: (v) => reais(v), eixo: (v) => (v >= 1e5 ? 'R$ ' + (v / 1e5).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : reais(v, true)), pontos: d.serie.map((s) => ({ rotulo: mesLongo(s.mes + '-01'), curto: mesCurto(s.mes + '-01'), valor: s.valor, href: '/financeiro?mes=' + s.mes })) });
  }
  raiz.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const s = b.dataset, l = d.lancamentos.find((x) => x.id === Number(s.editar || s.apagar || s.recebi));
    if ('novo' in s) formLancamento(); else if (s.lead) abrirLead(s.lead); else if (s.projeto) abrirProjeto(s.projeto); else if (s.editar) formLancamento(l);
    else if ('tirarMes' in s) { mes = ''; history.replaceState(null, '', '/financeiro'); por($('[data-lista]', raiz), lista()); }
    else if (s.filtro) { filtro = s.filtro; for (const x of raiz.querySelectorAll('[data-filtro]')) x.setAttribute('aria-pressed', x === b); por($('[data-lista]', raiz), lista()); }
    else if (s.recebi) { b.disabled = true; if (await tentar(() => api('PATCH', '/lancamentos/' + s.recebi, { pago_em: hoje() }))) { aviso('Recebimento confirmado com a data de hoje'); dispatchEvent(new Event('gravou')); } else b.disabled = false; }
    else if (s.apagar && await confirmar('Excluir recebimento?', `${reais(l.valor)} de ${l.empresa}. Não dá para desfazer.`, 'Excluir')) { if (await tentar(() => api('DELETE', '/lancamentos/' + l.id))) { aviso('Recebimento excluído'); dispatchEvent(new Event('gravou')); } }
  });
  await carregar(); if (mes) $('#recebimentos', raiz)?.scrollIntoView({ block: 'start' });
  return { atualizar: carregar, sair: esconder };
}
