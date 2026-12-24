/* Projetos da NexPage e sites das empresas cadastradas. */
import { $, $$, h, ic, por, api, E, pode, consulta, formulario, confirmar, opcoes, tentar, aviso, reais, dataBr, hoje, semProtocolo, link, foto, lugar, vazio, esqueletoLista, Falha } from './nucleo.js';
import { abrirLead } from './detalhe.js';

const nomeStatus = (id) => E.base.status_projeto.find((s) => s.id === id)?.nome;
export const etiquetaProjeto = (id) => h`<span class="etapa e-${id}">${nomeStatus(id)}</span>`;

/* Campo que procura e escolhe uma empresa. Grava o id em um input oculto chamado empresa_id. */
export function escolherEmpresa(form, { ao } = {}) {
  const q = $('[data-empresa]', form), l = $('.achados-form', form), id = form.elements.empresa_id; let espera, vez = 0;
  q.oninput = () => { id.value = ''; clearTimeout(espera); const v = ++vez; espera = setTimeout(async () => { if (q.value.trim().length < 2) { l.hidden = true; return; } const r = await tentar(() => api('GET', '/busca?q=' + encodeURIComponent(q.value))); if (!r || v !== vez) return; por(l, r.leads.length ? r.leads.map((x) => h`<button type="button" data-id="${x.id}" data-nome="${x.nome}">${x.nome}<small>${lugar(x)}</small></button>`) : h`<p>Nenhuma empresa encontrada.</p>`); l.hidden = false; }, 180); };
  l.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; id.value = b.dataset.id; q.value = b.dataset.nome; l.hidden = true; ao?.(b.dataset.id); };
  q.onblur = (e) => { if (!l.contains(e.relatedTarget)) setTimeout(() => { l.hidden = true; }, 150); };
}
export const campoEmpresa = h`<div class="campo largo com-achados"><label for="c-empresa">Empresa</label><input id="c-empresa" data-empresa autocomplete="off" placeholder="Digite o nome da empresa"><input type="hidden" name="empresa_id"><div class="achados-form" hidden></div></div>`;

export function formProjeto(p, novo, depois) {
  const campos = [{ id: 'nome', nome: 'Nome do projeto', exemplo: novo?.empresa ? 'Site ' + novo.empresa : 'Site da empresa' }, { id: 'status', nome: 'Status de desenvolvimento', tipo: 'select', opcoes: E.base.status_projeto.map((s) => [s.id, s.nome]) },
    { id: 'site_demo', nome: 'Site demonstrativo', modo: 'url' }, { id: 'apresentacao', nome: 'Link de apresentação', modo: 'url' }, { id: 'github', nome: 'Repositório GitHub', modo: 'url' }, { id: 'hospedagem', nome: 'Link de hospedagem', modo: 'url' }, { id: 'dominio', nome: 'Domínio', exemplo: 'empresa.com.br' }, { id: 'renovacao', nome: 'Data de renovação', tipo: 'date' },
    { id: 'proposta', nome: 'Valor da proposta (R$)', tipo: 'dinheiro', dica: 'Leva a empresa para Proposta enviada.' }, { id: 'proposta_status', nome: 'Situação da proposta', tipo: 'select', opcoes: [['aberta', 'Em aberto'], ['aceita', 'Aceita'], ['recusada', 'Recusada']] }, { id: 'contratado', nome: 'Valor contratado (R$)', tipo: 'dinheiro', dica: 'Aceita a proposta e leva a empresa para Contrato fechado.' }, { id: 'manutencao', nome: 'Mensalidade de manutenção (R$)', tipo: 'dinheiro' },
    { id: 'observacoes', nome: 'Observações técnicas', tipo: 'textarea', largo: true }];
  const edita = pode('comercial');
  const d = formulario({ titulo: p ? p.nome : 'Novo projeto', texto: p ? h`${p.empresa}. Site atual: ${p.site ? link(p.site, semProtocolo(p.site)) : 'nenhum'}` : novo?.empresa, campos, valores: p || {}, botao: p ? 'Salvar' : 'Criar projeto',
    salvar: async (v, f) => { const empresa_id = p?.empresa_id || novo?.empresa_id || f.elements.empresa_id.value; if (!empresa_id) throw new Falha('Escolha uma empresa da lista.', 400); await api(p ? 'PATCH' : 'POST', '/projetos' + (p ? '/' + p.id : ''), { ...v, empresa_id }); aviso(p ? 'Projeto salvo' : 'Projeto criado'); dispatchEvent(new Event('gravou')); await depois?.(); },
    aoMontar: (f) => {
      if (!p && !novo?.empresa_id) { $('.campos', f).insertAdjacentHTML('afterbegin', String(campoEmpresa)); $('[data-empresa]', f).autofocus = true; escolherEmpresa(f); }
      if (!edita) { for (const e of f.elements) if (e.type !== 'button') e.disabled = true; }
      if (p) { const links = [['Site demonstrativo', p.site_demo], ['Apresentação', p.apresentacao], ['GitHub', p.github], ['Hospedagem', p.hospedagem], ['Domínio', p.dominio && 'https://' + p.dominio]].filter(([, u]) => u); $('.campos', f).insertAdjacentHTML('beforebegin', String(h`<div class="contact atalhos">${links.map(([t, u]) => h`<a class="mini" href="${u}" target="_blank" rel="noopener noreferrer">${ic('external-link')}${t}</a>`)}<button class="mini" type="button" data-empresa-abrir>${ic('users')}Ver empresa</button></div>`)); }
      if (p && pode('admin')) $('.fim', f).insertAdjacentHTML('afterbegin', '<button class="btn del esquerda" type="button" data-excluir>Excluir projeto</button>');
    } });
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-empresa-abrir]')) { d.close(); abrirLead(p.empresa_id); }
    if (e.target.closest('[data-excluir]') && await confirmar('Excluir o projeto?', `${p.nome} e a proposta dele serão apagados. Os recebimentos já registrados continuam no Financeiro.`, 'Excluir projeto')) { if (await tentar(() => api('DELETE', '/projetos/' + p.id))) { d.close(); aviso('Projeto excluído'); dispatchEvent(new Event('gravou')); await depois?.(); } }
  });
}
export async function abrirProjeto(id) { const p = await tentar(() => api('GET', '/projetos/' + id)); if (p) formProjeto(p); }

export async function telaProjetos({ raiz, consulta: url, vivo }) {
  const F = { q: url.get('q') || '', status: url.get('status') || '', segmento: url.get('segmento') || '', ver: url.get('ver') === 'sites' ? 'sites' : 'projetos' }; let vez = 0, sites = [], pagina = 1;
  por(raiz, h`<header class="cab"><div><h1>Projetos e sites</h1><p class="lead">Sites desenvolvidos pela NexPage e sites atuais das empresas</p></div>${pode('comercial') && h`<div class="actions"><button class="btn pri" type="button" data-novo-projeto>${ic('plus')}Novo projeto</button></div>`}</header>
    <div class="filters"><span class="seg"><button type="button" data-ver="projetos">Projetos NexPage</button><button type="button" data-ver="sites">Sites das empresas</button></span><input type="search" data-f="q" placeholder="Buscar projeto, empresa ou domínio" aria-label="Buscar" value="${F.q}"><select data-f="segmento" aria-label="Segmento">${opcoes([['', 'Todos os segmentos'], ...E.base.segmentos.map((s) => [s.id, s.nome])], F.segmento)}</select><select data-f="status" aria-label="Status">${opcoes([['', 'Todos os status'], ...E.base.status_projeto.map((s) => [s.id, s.nome])], F.status)}</select></div>
    <section class="panel"><div class="bar"><p data-contagem aria-live="polite"></p></div><div data-main>${esqueletoLista()}</div></section>`);
  const main = $('[data-main]', raiz), dado = (t, v, c = '') => h`<td class="${c}" data-t="${t}">${v}</td>`, traco = h`<span class="sub">Não definido</span>`;
  async function carregar(mais = false) {
    const v = ++vez; for (const b of $$('[data-ver]', raiz)) b.setAttribute('aria-pressed', b.dataset.ver === F.ver); $('[data-f=status]', raiz).hidden = F.ver === 'sites'; const s = consulta({ ...F, ver: F.ver === 'sites' ? 'sites' : '' }); history.replaceState(null, '', location.pathname + (s && '?' + s)); main.classList.add('carregando');
    try {
      if (F.ver === 'sites') {
        pagina = mais ? pagina + 1 : 1; const r = await api('GET', '/leads?' + consulta({ site: 's', q: F.q, segmento: F.segmento, ordem: 'name', por: 60, pagina })); if (v !== vez || !vivo()) return; sites = mais ? [...sites, ...r.itens] : r.itens;
        por($('[data-contagem]', raiz), h`<b>${r.total}</b> ${r.total === 1 ? 'empresa com site próprio' : 'empresas com site próprio'}`);
        por(main, sites.length ? h`<table class="dados"><thead><tr><th>Empresa</th><th>Site atual</th><th>Qualidade</th><th>Segmento</th><th></th></tr></thead><tbody>${sites.map((x) => h`<tr><td><div class="who">${foto(x)}<div><button class="name" type="button" data-lead="${x.id}">${x.nome}</button><div class="sub">${lugar(x)}</div></div></div></td>${dado('Site atual', link(x.site, semProtocolo(x.site), 'corta'))}${dado('Qualidade', x.qualidade_site == null ? h`<span class="sub">Não analisado</span>` : h`<b class="num">${x.qualidade_site}</b> <span class="sub">de 100</span>`)}${dado('Segmento', E.base.segmentos.find((g) => g.id === x.segmento_id)?.nome)}<td class="acoes-col">${pode('comercial') && h`<button class="mini" type="button" data-analisar="${x.id}">${ic('gauge')}Analisar</button>`}</td></tr>`)}</tbody></table>${r.tem_mais && h`<div class="mais"><button class="btn" type="button" data-mais>Carregar mais</button></div>`}` : vazio('Nenhum site encontrado', 'Empresas com site próprio aparecem aqui para análise.'));
      } else {
        const l = await api('GET', '/projetos?' + consulta({ q: F.q, segmento: F.segmento, status: F.status })); if (v !== vez || !vivo()) return; por($('[data-contagem]', raiz), h`<b>${l.length}</b> ${l.length === 1 ? 'projeto' : 'projetos'}`);
        por(main, l.length ? h`<table class="dados"><thead><tr><th>Projeto</th><th>Status</th><th>Links</th><th class="dir">Proposta</th><th class="dir">Contratado</th><th class="dir">Mensalidade</th><th>Renovação</th></tr></thead><tbody>${l.map((p) => h`<tr><td><div class="who">${foto({ nome: p.empresa, foto: p.foto })}<div><button class="name" type="button" data-projeto="${p.id}">${p.nome}</button><div class="sub">${p.empresa}, ${p.segmento}</div></div></div></td>${dado('Status', etiquetaProjeto(p.status))}
          ${dado('Links', h`<div class="icons">${[['monitor-play', p.site_demo, 'Site demonstrativo'], ['file-up', p.apresentacao, 'Apresentação'], ['git-branch', p.github, 'GitHub'], ['globe', p.dominio ? 'https://' + p.dominio : p.hospedagem, p.dominio || 'Hospedagem']].map(([i, u, t]) => u && h`<a class="ico" href="${u}" target="_blank" rel="noopener noreferrer" title="${t}" aria-label="${t}: ${p.nome}">${ic(i)}</a>`)}${![p.site_demo, p.apresentacao, p.github, p.dominio, p.hospedagem].some(Boolean) && traco}</div>`)}
          ${dado('Proposta', p.proposta ? h`${reais(p.proposta)}<div class="sub">${{ aberta: 'em aberto', aceita: 'aceita', recusada: 'recusada' }[p.proposta_status]}</div>` : traco, 'dir num')}${dado('Contratado', p.contratado ? reais(p.contratado) : traco, 'dir num')}${dado('Mensalidade', p.manutencao ? reais(p.manutencao) : traco, 'dir num')}${dado('Renovação', p.renovacao ? h`<span class="${p.renovacao < hoje() && 'atraso'}">${dataBr(p.renovacao)}</span>` : traco)}</tr>`)}</tbody></table>`
          : vazio(F.q || F.status || F.segmento ? 'Nenhum projeto com esses filtros' : 'Nenhum projeto ainda', F.q || F.status || F.segmento ? 'Tente outro status ou segmento.' : 'Crie um projeto para guardar links, valores e prazos do site de um cliente.', pode('comercial') && h`<button class="btn" type="button" data-novo-projeto>Novo projeto</button>`));
      }
    } finally { if (v === vez) main.classList.remove('carregando'); }
  }
  raiz.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.ver) { F.ver = d.ver; tentar(carregar); } else if (d.projeto) abrirProjeto(d.projeto); else if (d.lead) abrirLead(d.lead); else if ('novoProjeto' in d) formProjeto(null, null); else if ('mais' in d) tentar(() => carregar(true));
    else if (d.analisar) { b.disabled = true; b.classList.add('ocupado'); const r = await tentar(() => api('POST', `/leads/${d.analisar}/analise`)); b.disabled = false; b.classList.remove('ocupado'); if (r) { aviso(`Qualidade do site: ${r.qualidade_site} de 100`); const c = b.closest('tr').querySelector('[data-t=Qualidade]'); por(c, h`<b class="num">${r.qualidade_site}</b> <span class="sub">de 100</span>`); } }
  });
  let espera; raiz.addEventListener('input', (e) => { if (e.target.dataset.f === 'q') { F.q = e.target.value; clearTimeout(espera); espera = setTimeout(() => vivo() && tentar(carregar), 200); } });
  raiz.addEventListener('change', (e) => { const k = e.target.dataset.f; if (k && k !== 'q') { F[k] = e.target.value; tentar(carregar); } });
  await carregar(); return { atualizar: () => carregar(), sair: () => clearTimeout(espera) };
}
