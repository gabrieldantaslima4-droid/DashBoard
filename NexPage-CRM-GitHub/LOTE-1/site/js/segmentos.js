/* Segmentos em cartões ou lista: buscar, ordenar, importar, criar, editar e excluir. */
import { $, $$, h, ic, por, api, E, pode, num, plural, formulario, janela, opcoes, tentar, aviso, mostrarFalha, mudou, vazio } from './nucleo.js';
import { abrirImportacao, receberArquivos } from './importar.js';
import { entrar, numeros, reorganizar, movimento } from './movimento.js';

const ICONES = ['croissant', 'pizza', 'hamburger', 'scissors', 'sparkles', 'building-2', 'dumbbell', 'shirt', 'smile', 'car', 'hotel', 'paw-print', 'store', 'shopping-bag', 'shopping-cart', 'utensils', 'coffee', 'cake', 'wine', 'beer', 'ice-cream-cone', 'glasses', 'stethoscope', 'heart-pulse', 'pill', 'baby', 'book-open', 'graduation-cap', 'camera', 'music', 'palette', 'hammer', 'wrench', 'paintbrush', 'plug', 'truck', 'bike', 'plane', 'briefcase', 'scale', 'landmark', 'church', 'flower-2', 'leaf', 'tractor', 'factory', 'gem', 'watch', 'gamepad-2', 'house', 'key', 'sofa', 'bed', 'bath', 'printer', 'monitor', 'smartphone', 'ticket', 'party-popper'];
const COR = { azul: 'Azul', laranja: 'Laranja', agua: 'Verde-água', amarelo: 'Amarelo', rosa: 'Rosa', verde: 'Verde', violeta: 'Violeta', vermelho: 'Vermelho' };
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

export function formSegmento(s, depois) {
  formulario({ titulo: s ? 'Editar segmento' : 'Novo segmento', valores: s || {}, botao: s ? 'Salvar' : 'Criar segmento', campos: [{ id: 'nome', nome: 'Nome', obrigatorio: true, largo: true }, { id: 'descricao', nome: 'Descrição', largo: true, exemplo: 'Opcional' }],
    extra: h`<fieldset class="escolha"><legend>Cor</legend><div class="cores">${E.base.cores.map((c, i) => h`<label title="${COR[c]}"><input type="radio" name="cor" value="${c}" ${(s ? s.cor === c : !i) && h`checked`}><span class="t-${c}"></span><span class="so-leitor">${COR[c]}</span></label>`)}</div></fieldset>
      <fieldset class="escolha"><legend>Ícone</legend><div class="icones-grade">${ICONES.map((n, i) => h`<label title="${n}"><input type="radio" name="icone" value="${n}" ${(s ? s.icone === n : n === 'store') && h`checked`}><span>${ic(n)}</span><span class="so-leitor">Ícone ${i + 1}: ${n}</span></label>`)}</div></fieldset>`,
    salvar: async (d, f) => { const r = await api(s ? 'PATCH' : 'POST', '/segmentos' + (s ? '/' + s.id : ''), { ...d, cor: f.elements.cor.value, icone: f.elements.icone.value }); if (depois) { await mudou(); depois(r); } else dispatchEvent(new Event('gravou')); aviso(s ? 'Segmento atualizado' : 'Segmento criado'); } });
}
async function excluir(s) {
  const outros = E.base.segmentos.filter((x) => x.id !== s.id);
  const d = janela('caixa pequena', h`<form><h2>Excluir ${s.nome}?</h2>${s.total ? h`<p>As ${plural(s.total, 'empresa deste segmento será movida', 'empresas deste segmento serão movidas')}. Nenhuma empresa é apagada.</p><div class="campo"><label for="destino">Mover para</label><select id="destino" name="destino">${opcoes(outros.map((x) => [x.id, x.nome]))}</select></div>` : h`<p>O segmento está vazio. Você pode criá-lo de novo quando quiser.</p>`}<p class="falha-geral" role="alert" hidden></p><div class="fim"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn perigo" ${s.total && !outros.length && h`disabled`}>${s.total ? 'Mover e excluir' : 'Excluir segmento'}</button></div></form>`);
  $('form', d).onsubmit = async (e) => {
    e.preventDefault(); const f = e.target, destino = f.elements.destino?.value;
    try { await api('DELETE', `/segmentos/${s.id}${destino ? '?destino=' + destino : ''}`); d.close(); aviso('Segmento excluído'); dispatchEvent(new Event('gravou')); }
    catch (x) {
      // Só há empresas na lixeira: elas também precisam de um destino.
      if (x.dados?.empresas && !destino) $('p', f).insertAdjacentHTML('afterend', String(h`<div class="campo"><label for="destino">Mover para</label><select id="destino" name="destino">${opcoes(outros.map((y) => [y.id, y.nome]))}</select></div>`));
      mostrarFalha(f, x);
    }
  };
}

const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ORDENS = { padrao: ['Ordem padrão', () => 0], nome: ['Nome', (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')], total: ['Mais empresas', (a, b) => b.total - a.total], sem_site: ['Mais sem site informado', (a, b) => b.sem_site - a.sem_site], alta: ['Mais alta oportunidade', (a, b) => b.alta - a.alta], contatadas: ['Mais contatadas', (a, b) => b.contatadas - a.contatadas], progresso: ['Maior progresso', (a, b) => pct(b.contatadas, b.total) - pct(a.contatadas, a.total)] };
const FILTROS = { todos: ['Todos', () => true], com: ['Com empresas', (s) => s.total], vazios: ['Sem empresas', (s) => !s.total], alta: ['Com alta oportunidade', (s) => s.alta], parados: ['Sem contato ainda', (s) => s.total && !s.contatadas], fechados: ['Com contrato fechado', (s) => s.fechados] };
const MODO = 'nexpage-segmentos'; let modo = 'cartoes'; try { modo = localStorage.getItem(MODO) || modo; } catch { /* vale só agora */ }

export async function telaSegmentos({ raiz, ir }) {
  let q = '', ordem = 'padrao', filtro = 'todos'; const memoria = new Map(), edita = pode('comercial');
  const visiveis = () => E.base.segmentos.filter((s) => semAcento(s.nome + ' ' + (s.descricao || '')).includes(semAcento(q.trim())) && FILTROS[filtro][1](s)).sort(ORDENS[ordem][1]);
  const n = (s, k) => h`<span data-n="${s[k]}" data-k="${s.id}-${k}">${num(s[k])}</span>`;
  const progresso = (s) => h`<div class="progresso"><div class="trilho" role="progressbar" aria-label="Progresso comercial de ${s.nome}: empresas contatadas" aria-valuenow="${pct(s.contatadas, s.total)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct(s.contatadas, s.total)}%"></i></div><small>${s.total ? `${pct(s.contatadas, s.total)}% contatadas` : 'Sem empresas'}</small></div>`;
  const menu = (s) => pode('admin') && h`<details class="solto"><summary class="icone" aria-label="Configurações de ${s.nome}" title="Configurações">${ic('ellipsis')}</summary><div class="menu"><button class="btn" type="button" data-editar="${s.id}">${ic('pencil')}Editar e personalizar</button><button class="btn del" type="button" data-excluir="${s.id}">${ic('trash-2')}Excluir</button></div></details>`;
  const acoes = (s, c) => h`${edita && h`<button class="${c}" type="button" data-importar="${s.id}" aria-label="Importar para ${s.nome}">${ic('upload')}Importar</button>`}<a class="${c}" href="/segmentos/${s.slug}" aria-label="Abrir CRM de ${s.nome}">Abrir CRM${ic('arrow-right')}</a>`;
  const cartoes = (l) => h`<ul class="segmentos">${l.map((s) => h`<li class="cartao" data-seg="${s.id}" data-pulsa><div class="cartao-topo"><span class="selo t-${s.cor}" data-selo="${s.slug}">${ic(s.icone)}</span><h2><a href="/segmentos/${s.slug}">${s.nome}</a></h2>${menu(s)}</div>
    <p class="cartao-total"><b class="num">${n(s, 'total')}</b> ${s.total === 1 ? 'empresa' : 'empresas'}</p>
    <dl class="cartao-dados"><div><dt>Sem site informado</dt><dd>${n(s, 'sem_site')}</dd></div><div><dt>Alta oportunidade</dt><dd>${n(s, 'alta')}</dd></div><div><dt>Contatadas</dt><dd>${n(s, 'contatadas')}</dd></div><div><dt>Contratos fechados</dt><dd>${n(s, 'fechados')}</dd></div></dl>
    ${progresso(s)}<div class="cartao-acoes">${acoes(s, 'btn')}</div></li>`)}</ul>`;
  const tabela = (l) => h`<div class="panel"><table class="dados segs"><thead><tr><th>Segmento</th><th class="dir">Empresas</th><th class="dir">Sem site informado</th><th class="dir">Alta oportunidade</th><th class="dir">Contatadas</th><th class="dir">Fechados</th><th>Progresso</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((s) => h`<tr data-seg="${s.id}" data-pulsa><td><div class="who"><span class="selo t-${s.cor}" data-selo="${s.slug}">${ic(s.icone)}</span><a class="seg-nome" href="/segmentos/${s.slug}">${s.nome}</a></div></td>${[['total', 'Empresas'], ['sem_site', 'Sem site informado'], ['alta', 'Alta oportunidade'], ['contatadas', 'Contatadas'], ['fechados', 'Fechados']].map(([k, t]) => h`<td class="dir num" data-t="${t}">${n(s, k)}</td>`)}<td data-t="Progresso">${progresso(s)}</td><td class="acoes-col"><div class="acts">${acoes(s, 'mini')}${menu(s)}</div></td></tr>`)}</tbody></table></div>`;
  function lista() {
    const l = visiveis(), caixa = $('[data-lista]', raiz); $('[data-achou]', raiz).textContent = l.length === E.base.segmentos.length ? '' : plural(l.length, 'segmento encontrado', 'segmentos encontrados');
    por(caixa, l.length ? (modo === 'lista' ? tabela(l) : cartoes(l)) : E.base.segmentos.length ? h`<div class="panel sem-borda">${vazio('Nenhum segmento com estes filtros', 'Mude a busca ou o filtro para ver os outros.', h`<button class="btn" type="button" data-limpar>Limpar filtros</button>`)}</div>` : vazio('Nenhum segmento', 'Crie o primeiro para começar a organizar as empresas.'));
    for (const b of $$('[data-modo]', raiz)) b.setAttribute('aria-pressed', b.dataset.modo === modo);
  }
  function resumo() { const l = E.base.segmentos; $('.lead', raiz).textContent = `Cada segmento tem o próprio CRM. ${plural(l.length, 'segmento', 'segmentos')}, ${plural(l.reduce((a, s) => a + s.total, 0), 'empresa', 'empresas')}.`; }
  function mudarLista() { movimento.ligado = true; reorganizar(raiz, '[data-seg]', 'seg', lista); numeros($('[data-lista]', raiz), memoria); }
  por(raiz, h`<header class="cab"><div><h1>Segmentos</h1><p class="lead"></p></div><div class="actions">${edita && h`<button class="btn" type="button" data-importar="">${ic('upload')}Importar arquivos</button>`}${pode('admin') && h`<button class="btn pri" type="button" data-criar>${ic('plus')}Novo segmento</button>`}</div></header>
    <div class="filters"><input type="search" data-q placeholder="Pesquisar segmentos" aria-label="Pesquisar segmentos"><select data-filtro aria-label="Filtrar segmentos">${opcoes(Object.entries(FILTROS).map(([k, [t]]) => [k, t]), filtro)}</select><select data-ordem aria-label="Ordenar segmentos">${opcoes(Object.entries(ORDENS).map(([k, [t]]) => [k, t]), ordem)}</select>
    <span class="seg" role="group" aria-label="Visualização"><button type="button" data-modo="cartoes">${ic('layout-grid')}Cartões</button><button type="button" data-modo="lista">${ic('list')}Lista</button></span><span class="so-leitor" role="status" data-achou></span></div><div data-lista></div>`);
  raiz.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset, s = E.base.segmentos.find((y) => y.id === Number(x.editar || x.excluir));
    if ('criar' in x) formSegmento(null, (m) => ir('/segmentos/' + m.slug)); else if (x.editar) formSegmento(s); else if (x.excluir) tentar(() => excluir(s)); else if ('importar' in x) abrirImportacao({ segmento_id: x.importar });
    else if (x.modo && x.modo !== modo) { modo = x.modo; try { localStorage.setItem(MODO, modo); } catch { /* vale só agora */ } lista(); entrar($$('[data-seg]', raiz), { atraso: 0.02, duracao: 0.3 }); }
    else if ('limpar' in x) { q = ''; filtro = 'todos'; $('[data-q]', raiz).value = ''; $('[data-filtro]', raiz).value = filtro; mudarLista(); }
  });
  raiz.addEventListener('input', (e) => { if ('q' in e.target.dataset) { q = e.target.value; mudarLista(); } });
  raiz.addEventListener('change', (e) => { const x = e.target.dataset; if ('filtro' in x) { filtro = e.target.value; mudarLista(); } else if ('ordem' in x) { ordem = e.target.value; mudarLista(); } });
  // Soltar arquivos em cima de um cartão importa direto para aquele segmento.
  if (edita) receberArquivos(raiz, (e) => e.target.closest?.('[data-seg]'), (arquivos, el) => abrirImportacao({ segmento_id: el.dataset.seg, arquivos }));
  resumo(); lista(); entrar($$('[data-seg]', raiz)); numeros($('[data-lista]', raiz), memoria);
  return { atualizar: () => { resumo(); lista(); numeros($('[data-lista]', raiz), memoria); } };
}
