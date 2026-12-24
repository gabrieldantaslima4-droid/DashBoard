/* Detalhes da empresa: acompanhamento, contatos, histórico, projetos, análise do site e edição. */
import { $, $$, h, ic, por, api, E, pode, segmento, tentar, aviso, copiar, janela, confirmar, formulario, num, nota, dataBr, quando, lugar, plural, reais, semProtocolo, link, foneWa, opcoes } from './nucleo.js';
import { seletorStatus, corStatus } from './leads.js';
import { formProjeto } from './projetos.js';

const nomeStatus = (id) => E.base.status.find((s) => s.id === id)?.nome || id;
const linksDe = (x) => [['Site', x.site], ['Instagram', x.instagram], ['Facebook', x.facebook], ['TikTok', x.tiktok], [x.outro_tipo || 'Outro link', x.outro_link]].filter(([, u]) => u);
export const textoLead = (x) => [x.nome, x.categorias.join(', '), x.telefone && 'Telefone: ' + x.telefone, x.emails.length && 'E-mail: ' + x.emails.join(', '), x.endereco && 'Endereço: ' + x.endereco, ...linksDe(x).map(([t, u]) => `${t}: ${u}`), x.maps && 'Google Maps: ' + x.maps,
  x.nota != null && `Nota: ${nota(x.nota)}${x.avaliacoes != null ? ` (${num(x.avaliacoes)} avaliações)` : ''}`, 'Segmento: ' + segmento(x.segmento_id)?.nome, 'Status: ' + nomeStatus(x.status), x.proximo_contato && 'Próximo contato: ' + dataBr(x.proximo_contato), x.observacoes && 'Observações: ' + x.observacoes].filter(Boolean).join('\n');

/* ---------- Cadastro e edição ---------- */
const CAMPOS = () => [
  { id: 'nome', nome: 'Nome comercial', obrigatorio: true, largo: true }, { id: 'segmento_id', nome: 'Segmento', tipo: 'select', obrigatorio: true, opcoes: E.base.segmentos.map((s) => [s.id, s.nome]) }, { id: 'categorias', nome: 'Categorias', dica: 'Separe por vírgula.' },
  { id: 'telefone', nome: 'Telefone', tipo: 'tel', exemplo: '(51) 99999-9999' }, { id: 'whatsapp', nome: 'WhatsApp', tipo: 'tel', dica: 'Se ficar vazio e o telefone for celular, usamos o telefone.' }, { id: 'emails', nome: 'E-mail', modo: 'email' }, { id: 'site', nome: 'Site próprio', modo: 'url', dica: 'Deixe vazio se não houver ou se você não souber.' },
  { id: 'endereco', nome: 'Endereço', largo: true }, { id: 'cidade', nome: 'Cidade' }, { id: 'uf', nome: 'Estado', exemplo: 'RS' }, { id: 'pais', nome: 'País' }, { id: 'maps', nome: 'Link do Google Maps', modo: 'url' },
  { id: 'instagram', nome: 'Instagram', modo: 'url' }, { id: 'facebook', nome: 'Facebook', modo: 'url' }, { id: 'nota', nome: 'Nota no Google', modo: 'decimal', exemplo: '4,7' }, { id: 'avaliacoes', nome: 'Número de avaliações', modo: 'numeric' },
  { id: 'foto', nome: 'Endereço da foto', modo: 'url', largo: true, dica: 'Link https de uma imagem real da empresa.' }
];
export function novoLead(valores = {}) {
  const inicial = { pais: 'Brasil', ...valores };
  formulario({ titulo: 'Novo lead', texto: 'Preencha só o que você sabe. Campos vazios aparecem como não informados.', campos: CAMPOS(), valores: inicial, botao: 'Cadastrar', salvar: async (d, f) => {
    let r; try { r = await api('POST', '/leads', d); } catch (e) {
      if (e.status !== 409 || !e.dados.existente) throw e;
      if (!(await confirmar('Esta empresa parece já existir', `${e.message} Se for outra unidade, você pode cadastrar mesmo assim.`, 'Cadastrar mesmo assim', false))) return false;
      r = await api('POST', '/leads', { ...d, forcar: true });
    }
    f.closest('dialog').close(); dispatchEvent(new Event('gravou')); aviso('Lead cadastrado'); abrirLead(r.id);
  } });
}
function editar(x, depois) {
  const campos = CAMPOS(), valores = { ...x, categorias: x.categorias.join(', '), emails: x.emails.join(', '), whatsapp: foneWa(x.whatsapp), nota: x.nota == null ? '' : nota(x.nota), avaliacoes: x.avaliacoes ?? '' };
  formulario({ titulo: 'Editar empresa', campos, valores, salvar: async (d) => {
    // Só vai para o servidor o que mudou: um dado não verificado não vira "não tem" por acidente.
    const novo = Object.fromEntries(Object.entries(d).filter(([k, v]) => String(v).trim() !== String(valores[k] ?? '')));
    if ('telefone' in novo && !('whatsapp' in novo)) novo.whatsapp = x.whatsapp && x.whatsapp !== x.digitos ? valores.whatsapp : '';
    if (!Object.keys(novo).length) return true; depois(await api('PATCH', '/leads/' + x.id, novo)); aviso('Alterações salvas'); return true;
  } });
}

/* ---------- Histórico ---------- */
const TIPOS = { status: 'circle-dot', criacao: 'plus', nota: 'sticky-note', importacao: 'file-up', edicao: 'pencil', projeto: 'folder-git-2', proposta: 'handshake', whatsapp: 'message-circle', ligacao: 'phone', email: 'mail', instagram: 'ig', reuniao: 'calendar', visita: 'map-pin' };
export const iconeAtividade = (a) => TIPOS[a.tipo] || 'info';
export function textoAtividade(a) {
  if (a.tipo === 'status') return `${nomeStatus(a.de)} → ${nomeStatus(a.para)}`;
  if (a.tipo === 'criacao') return `Empresa cadastrada. ${a.texto}`;
  const t = E.base.tipos_contato.find((x) => x.id === a.tipo)?.nome; return t ? `${t}${a.texto && ': ' + a.texto}` : a.texto;
}

/* ---------- Janela de detalhes ---------- */
const aberto = { id: null };
export async function abrirLead(id) {
  id = Number(id); if (aberto.id === id) return; const lido = await tentar(() => api('GET', '/leads/' + id)); if (!lido || aberto.id) return;
  let x = lido, gravou = false, espera, pendente = null, fila = Promise.resolve(); aberto.id = id; const edita = pode('comercial');
  const d = janela('gaveta', '', { aoFechar: async () => { aberto.id = null; clearTimeout(espera); await salvarNota(); await fila; if (gravou) dispatchEvent(new Event('gravou')); } });
  d.setAttribute('aria-labelledby', 'dt'); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  // Uma gravação por vez, na ordem em que foram feitas.
  const gravar = (dados, msg) => { const p = fila.then(() => tentar(() => api('PATCH', '/leads/' + id, dados))).then((r) => { if (r) { x = r; gravou = true; if (msg) aviso(msg); } return r; }); fila = p; return p; };
  async function salvarNota() { if (pendente == null) return; const t = pendente; pendente = null; const r = await gravar({ observacoes: t }); if (!r) pendente ??= t; const s = $('[data-salvo]', d); if (s) s.textContent = r ? 'Salvo' : 'Não foi salvo'; }
  const aplicar = (r) => { x = r; gravou = true; pintar(); };

  const f = (l, v, b = '') => h`<div class="f"><span>${l}</span><div>${v}</div><div>${b}</div></div>`, cp = (t) => h`<button class="mini" type="button" data-copy="${t}">Copiar</button>`, sem = h`<span class="sub">Não informado</span>`;
  function secaoSite() {
    if (!x.site) return h`${f('Site próprio', x.site_conhecido === 2 ? h`<span class="tag">Sem site</span><small class="ajuda">Confirmado pela equipe.</small>` : x.site_conhecido ? h`<span class="tag">Sem site informado</span><small class="ajuda">A planilha não trouxe site próprio. Confira antes de abordar a empresa.</small>` : h`<span class="tag nd">Não verificado</span><small class="ajuda">A planilha não tinha esta informação.</small>`, x.site_conhecido < 2 && edita && h`<button class="mini" type="button" data-semsite>Confirmar que não tem</button>`)}`;
    const a = x.analise_site;
    return h`${f('Endereço', link(x.site, semProtocolo(x.site)), cp(x.site))}${f('Qualidade', x.qualidade_site == null ? h`<span class="sub">Ainda não analisada. Por isso não entra na pontuação.</span>` : h`<b class="num">${x.qualidade_site} de 100</b> <span class="sub">${a?.origem === 'manual' ? 'avaliação manual' : 'análise automática'} em ${quando(a?.quando)}</span>`, edita && h`<span class="contact"><button class="mini" type="button" data-analisar>${ic('gauge')}Analisar</button><button class="mini" type="button" data-avaliar>Avaliar</button></span>`)}
      ${a?.itens && h`<ul class="itens">${a.itens.map((i) => h`<li>${ic(i.ok ? 'circle-check' : 'triangle-alert', i.ok ? 'bom' : 'ruim')}<span>${i.nome}${i.texto && h` <span class="sub">${i.texto}</span>`}</span><span class="so-leitor">${i.ok ? 'atende' : 'não atende'}</span></li>`)}</ul>`}`;
  }
  function pintar() {
    const topo = d.scrollTop, dom = x.site && semProtocolo(x.site).split('/')[0];
    por(d, h`<div class="dh"><div><h2 id="dt">${x.nome}</h2><div class="sub">${lugar(x)}${x.pais && ', ' + x.pais} · ${segmento(x.segmento_id)?.nome}</div></div><div class="contact"><button class="fav" type="button" data-favorito aria-pressed="${x.favorito ? 'true' : 'false'}" aria-label="Favoritar" ${!edita && h`disabled`}>${ic('star')}</button><button class="btn" type="button" data-fechar>Fechar</button></div></div>
    <div class="db">${x.foto && h`<img class="photo" src="${x.foto}" alt="Foto de ${x.nome}" referrerpolicy="no-referrer">`}
      <div class="contact acoes">${x.whatsapp ? h`<a class="btn pri" href="https://wa.me/${x.whatsapp}" target="_blank" rel="noopener noreferrer">${ic('wa')}Abrir WhatsApp</a>` : x.digitos && h`<a class="btn pri" href="tel:${/^0/.test(x.digitos) || x.digitos.length < 10 ? '' : '+'}${x.digitos}">${ic('phone')}Ligar</a>`}<button class="btn" type="button" data-tudo>Copiar tudo</button>${edita && h`<button class="btn" type="button" data-editar>${ic('pencil')}Editar</button>`}${pode('admin') && h`<button class="btn del" type="button" data-excluir>${ic('trash-2')}Excluir</button>`}</div>
      <div class="crm"><label>Status${seletorStatus(x)}</label><label>Próximo contato<input type="date" data-prox value="${x.proximo_contato}" ${!edita && h`disabled`}></label><label class="full">Observações <span class="salvo" data-salvo role="status"></span><textarea rows="4" data-nota maxlength="10000" placeholder="Com quem falou, o que combinou..." ${!edita && h`readonly`}>${x.observacoes}</textarea></label></div>
      ${edita && h`<h3>Registrar contato</h3><form class="registro"><select name="tipo" aria-label="Tipo de contato">${opcoes([...E.base.tipos_contato.map((t) => [t.id, t.nome]), ['nota', 'Só anotação']])}</select><input name="texto" maxlength="2000" placeholder="O que foi conversado" aria-label="O que foi conversado"><button class="btn">Registrar</button></form>`}
      <h3>Histórico <span class="cnt num">${x.atividades.length}</span></h3><ol class="linha-tempo">${x.atividades.map((a, i) => h`<li ${i > 4 && h`hidden`}>${ic(iconeAtividade(a))}<div>${textoAtividade(a)}<small>${quando(a.quando)} · ${a.usuario}</small></div></li>`)}</ol>${x.atividades.length > 5 && h`<button class="texto" type="button" data-historico>Ver histórico completo</button>`}
      <h3>Oportunidade: ${x.faixa}, ${x.pontos} de 100</h3>${x.motivos.map((m) => h`<div class="f dois"><span>${m.nome}<small class="ajuda">${m.texto}</small></span><div class="num">${m.pontos == null ? h`<span class="sub">sem dado</span>` : `${m.pontos.toLocaleString('pt-BR')} de ${m.max}`}</div></div>`)}
      ${x.cobertura < 100 && h`<p class="ajuda">Calculada com ${x.cobertura}% dos critérios. Os que estão sem dado não somam pontos.</p>`}
      <h3>Projetos NexPage</h3>${x.projetos.length ? x.projetos.map((p) => h`<button class="item" type="button" data-projeto="${p.id}">${ic('folder-git-2')}<span><b>${p.nome}</b><small>${E.base.status_projeto.find((s) => s.id === p.status)?.nome}${p.proposta && ' · proposta de ' + reais(p.proposta)}${p.contratado && ' · contratado por ' + reais(p.contratado)}</small></span>${ic('chevron-right')}</button>`) : h`<p class="sub">Nenhum projeto para esta empresa.</p>`}${edita && h`<button class="mini" type="button" data-novo-projeto>${ic('plus')}Novo projeto</button>`}
      <h3>Site atual</h3>${secaoSite()}
      <h3>Contato</h3>${f('Telefone', x.telefone || sem, x.telefone && cp(x.telefone))}${f('WhatsApp', x.whatsapp ? link('https://wa.me/' + x.whatsapp, foneWa(x.whatsapp)) : sem, x.whatsapp && cp(foneWa(x.whatsapp)))}
      ${x.emails.length ? x.emails.map((e) => f('E-mail', h`<a href="mailto:${e}">${e}</a>${!(dom && e.endsWith('@' + dom)) && h`<span class="warn">Confira antes de usar: o domínio não é o do site deste lead.</span>`}`, cp(e))) : f('E-mail', sem)}${f('Endereço', x.endereco || sem, x.endereco && cp(x.endereco))}
      ${x.contatos.map((c) => f(c.cargo || 'Pessoa', h`<b>${c.nome}</b>${c.telefone && h`<br>${c.telefone}`}${c.email && h`<br><a href="mailto:${c.email}">${c.email}</a>`}`, edita && h`<button class="mini sq" type="button" data-tirar="${c.id}" aria-label="Remover ${c.nome}">${ic('x')}</button>`))}${edita && h`<button class="mini solta" type="button" data-pessoa>${ic('plus')}Adicionar pessoa</button>`}
      <h3>Links</h3>${linksDe(x).map(([t, u]) => f(t, link(u, semProtocolo(u)), cp(u)))}${x.maps && f('Google Maps', link(x.maps, 'Abrir no mapa'), cp(x.maps))}${x.avaliacoes_url && f('Avaliações', link(x.avaliacoes_url, 'Ver avaliações'), cp(x.avaliacoes_url))}${x.busca_url && f('Google', link(x.busca_url, 'Ver perfil na busca'), cp(x.busca_url))}${!linksDe(x).length && !x.maps && h`<p class="sub">Nenhum link cadastrado.</p>`}
      <h3>Sobre o negócio</h3>${f('Categorias', x.categorias.join(', ') || sem)}${f('Nota', x.nota != null ? `${nota(x.nota)}${x.avaliacoes != null ? ` em ${plural(x.avaliacoes, 'avaliação', 'avaliações')}` : ''}` : 'Sem avaliações')}${x.reivindicado != null && f('Perfil Google', x.reivindicado ? 'Reivindicado pelo dono' : 'Não reivindicado')}${x.plus_code && f('Plus Code', x.plus_code, cp(x.plus_code))}${x.latitude != null && x.longitude != null && f('Coordenadas', `${x.latitude.toFixed(6)}, ${x.longitude.toFixed(6)}`, cp(`${x.latitude}, ${x.longitude}`))}${x.place_id && f('Place ID', x.place_id, cp(x.place_id))}
      ${x.horarios.length > 0 && h`<h3>Horários</h3><p class="ajuda">Coletados na data da planilha; confirme antes de usar.</p><dl class="hours">${x.horarios.map(([a, b]) => h`<dt>${a}</dt><dd>${b}</dd>`)}</dl>`}</div>`);
    d.scrollTop = topo; $('.registro', d)?.addEventListener('submit', registrar);
    if (pendente != null) $('[data-nota]', d).value = pendente;
  }
  async function registrar(e) {
    e.preventDefault(); const form = e.target, tipo = form.tipo.value, texto = form.texto.value, antes = x.status, b = $('button', form); await salvarNota(); b.disabled = true;
    const r = await tentar(() => api('POST', `/leads/${id}/contato`, { tipo, texto })); b.disabled = false; if (!r) return;
    aplicar(r); aviso(r.status !== antes ? 'Contato registrado. Status: ' + nomeStatus(r.status) : 'Registrado no histórico'); $('.registro select', d)?.focus();
  }
  d.addEventListener('change', async (e) => { const t = e.target; if (t.dataset.st) { t.style.setProperty('--c', corStatus(t.value)); await salvarNota(); await gravar({ status: t.value }, 'Status: ' + nomeStatus(t.value)); pintar(); } else if ('prox' in t.dataset) { await gravar({ proximo_contato: t.value }, t.value ? 'Próximo contato em ' + dataBr(t.value) : 'Data removida'); } });
  d.addEventListener('input', (e) => { if (!('nota' in e.target.dataset)) return; pendente = e.target.value; $('[data-salvo]', d).textContent = 'Salvando...'; clearTimeout(espera); espera = setTimeout(salvarNota, 700); });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
    if ('favorito' in s) { if (await gravar({ favorito: x.favorito ? 0 : 1 })) b.setAttribute('aria-pressed', !!x.favorito); }
    else if ('tudo' in s) { await salvarNota(); copiar(textoLead(x), 'Dados do lead copiados'); }
    else if ('editar' in s) { await salvarNota(); editar(x, aplicar); }
    else if ('historico' in s) { for (const l of $$('.linha-tempo li', d)) l.hidden = false; b.remove(); }
    else if ('semsite' in s) { if (await gravar({ site_conhecido: 2 }, 'Confirmado: a empresa não tem site')) pintar(); }
    else if ('analisar' in s) { b.disabled = true; b.classList.add('ocupado'); const r = await tentar(() => api('POST', `/leads/${id}/analise`)); if (r) { aplicar(r); aviso(`Qualidade do site: ${r.qualidade_site} de 100`); } else { b.disabled = false; b.classList.remove('ocupado'); } }
    else if ('avaliar' in s) formulario({ titulo: 'Avaliar o site', texto: 'Dê uma nota depois de abrir o site. Quanto menor a qualidade, maior a oportunidade.', campos: [{ id: 'qualidade_site', nome: 'Qualidade, de 0 a 100', tipo: 'number', min: 0, max: 100, dica: 'Deixe vazio para retirar a avaliação.' }], valores: { qualidade_site: x.qualidade_site ?? '' }, salvar: async (v) => { aplicar(await api('PATCH', '/leads/' + id, v)); aviso('Avaliação salva'); } });
    else if ('pessoa' in s) formulario({ titulo: 'Adicionar pessoa', campos: [{ id: 'nome', nome: 'Nome', obrigatorio: true }, { id: 'cargo', nome: 'Cargo', exemplo: 'Gerente' }, { id: 'telefone', nome: 'Telefone', tipo: 'tel' }, { id: 'email', nome: 'E-mail', modo: 'email' }], salvar: async (v) => { aplicar(await api('POST', `/leads/${id}/pessoas`, v)); aviso('Pessoa adicionada'); } });
    else if (s.tirar) { const c = x.contatos.find((p) => p.id === Number(s.tirar)); if (await confirmar('Remover pessoa?', `${c.nome} sai dos contatos desta empresa.`, 'Remover')) { const r = await tentar(() => api('DELETE', `/leads/${id}/pessoas/${c.id}`)); if (r) aplicar(r); } }
    else if ('novoProjeto' in s) formProjeto(null, { empresa_id: id, empresa: x.nome }, async () => aplicar(await api('GET', '/leads/' + id)));
    else if (s.projeto) { const p = await tentar(() => api('GET', '/projetos/' + s.projeto)); if (p) formProjeto(p, null, async () => aplicar(await api('GET', '/leads/' + id))); }
    else if ('excluir' in s && await confirmar('Enviar para a lixeira?', `${x.nome} sai das listas e dos indicadores. Você pode restaurar em Configurações, Lixeira.`, 'Enviar para a lixeira')) { pendente = null; if (await tentar(() => api('DELETE', '/leads/' + id))) { gravou = true; d.close(); aviso('Empresa enviada para a lixeira'); } }
  });
  pintar(); $('[data-fechar]', d).focus();
}
