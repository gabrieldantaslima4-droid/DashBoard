/*
  Importação de um ou vários arquivos. A mesma janela abre pelo cartão de um segmento, pelo CRM dele e pela tela de importações.
  O andamento mostrado é o do servidor: cada etapa avança quando ele informa quantos registros já processou.
*/
import { $, $$, h, ic, por, api, apiFluxo, E, Falha, pode, opcoes, tentar, aviso, confirmar, janela, mudou, num, quando, plural, nota, vazio, segmento } from './nucleo.js';
import { formSegmento } from './segmentos.js';
import { novoLead } from './detalhe.js';
import { entrar, numeros, calmo } from './movimento.js';

export const ACEITA = '.csv,.xlsx,.xls,.json,.tsv,.txt';
const MB = 1024 * 1024, MAX_ARQUIVOS = 20;
const ETAPAS = [['recebido', 'Arquivo recebido'], ['estrutura', 'Analisando estrutura'], ['empresas', 'Identificando empresas'], ['segmentos', 'Classificando segmentos'], ['duplicados', 'Verificando duplicados'], ['oportunidades', 'Calculando oportunidades'], ['confirmacao', 'Aguardando confirmação'], ['concluida', 'Importação concluída']];
const DESTINO = { nova: ['Nova', 'bom'], repetida: ['Repetida', ''], lixeira: ['Na lixeira', ''], invalida: ['Inválida', 'ruim'] };
const MODOS = [['completar', 'Completar o que falta'], ['atualizar', 'Trocar pelos dados do arquivo'], ['ignorar', 'Não alterar']];
const EXPLICA = { completar: 'Preenche campos vazios e renova nota e avaliações. O que já estava preenchido fica.', atualizar: 'O arquivo prevalece quando traz um valor diferente. Campo vazio não apaga nada.', ignorar: 'Só entram empresas novas.' };
let campos = null;

const areaSoltar = (texto) => h`<label class="soltar" data-soltar><input type="file" data-arquivos multiple accept="${ACEITA}">${ic('file-up')}<b>${texto}</b><span>CSV, XLSX, XLS, JSON, TSV ou TXT, até 20 MB cada. Pode ser mais de um por vez, com estruturas diferentes.</span></label>`;
/* Liga uma área que aceita arquivos arrastados. alvo(e) diz sobre qual elemento a pessoa está. */
export function receberArquivos(raiz, alvo, aoSoltar) {
  let atual = null; const marcar = (el) => { if (el === atual) return; atual?.classList.remove('over'); atual = el; el?.classList.add('over'); }, tem = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  for (const t of ['dragenter', 'dragover']) raiz.addEventListener(t, (e) => { if (!tem(e)) return; const el = alvo(e); marcar(el); if (el) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  raiz.addEventListener('dragleave', (e) => { if (!raiz.contains(e.relatedTarget)) marcar(null); });
  raiz.addEventListener('drop', (e) => { const el = tem(e) && alvo(e); marcar(null); if (el) { e.preventDefault(); aoSoltar([...e.dataTransfer.files], el); } });
}
// Envio com progresso em bytes, que o fetch não informa.
const enviar = (arquivo, aoEnviar) => new Promise((ok, falha) => {
  const x = new XMLHttpRequest(); x.open('POST', '/api/importar/ler?nome=' + encodeURIComponent(arquivo.name)); x.setRequestHeader('x-crm', '1'); x.setRequestHeader('content-type', 'application/octet-stream');
  x.upload.onprogress = (e) => aoEnviar(e.loaded); x.upload.onload = () => aoEnviar(arquivo.size); x.onerror = () => falha(new Falha('Sem conexão com o servidor do CRM.', 0));
  x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* resposta sem corpo */ } if (x.status === 401) dispatchEvent(new Event('sessao-encerrada')); if (x.status === 200) ok(d); else falha(new Falha(d.erro || 'O servidor não conseguiu ler o arquivo.', x.status, d)); };
  x.send(arquivo);
});

export function abrirImportacao({ segmento_id = '', arquivos = [] } = {}) {
  if (!pode('comercial')) return aviso('Sua conta é de leitura. Peça a um administrador para importar.', true);
  let seg = segmento_id ? String(segmento_id) : '', existentes = 'completar', fase = 'inicio', fontes = [], recusados = [], previa = null, vez = 0, resultado = null, gravou = false;
  const decisoes = {}, passo = { atual: -1, feitas: {}, erro: false }, d = janela('caixa importar', h`<div class="imp-topo"><div><h2>Importar empresas</h2><p data-para></p></div><button class="icone" type="button" data-sair-imp aria-label="Fechar">${ic('x')}</button></div>
    <ol class="passos" aria-label="Etapas da importação" hidden>${ETAPAS.map(([id, n], i) => h`<li data-passo="${id}"><span class="passo-m">${ic('check')}<em>${i + 1}</em></span><b>${n}</b><small class="num"></small></li>`)}</ol>
    <div class="andamento" hidden><div class="trilho" role="progressbar" aria-label="Andamento" aria-valuemin="0" aria-valuemax="100"><i></i></div><p><span role="status" data-etapa></span><span class="num" data-conta></span></p></div>
    <div class="imp-corpo" data-corpo></div><div class="fim" data-fim></div>`, { aoFechar: () => { vez++; const ids = [...new Set(fontes.map((f) => f.id))]; if (ids.length && fase !== 'concluida') api('POST', '/importar/soltar', { ids }).catch(() => {}); if (gravou) dispatchEvent(new Event('gravou')); } });
  d.setAttribute('aria-label', 'Importar empresas'); const corpo = $('[data-corpo]', d), fim = $('[data-fim]', d);

  /* ---------- Etapas e barra ---------- */
  function etapa(id, { feitos, total, unidade = 'registros', texto, espera } = {}) {
    const i = ETAPAS.findIndex(([x]) => x === id), parte = total ? feitos / total : 1; passo.atual = i; $('.passos', d).hidden = $('.andamento', d).hidden = false;
    if (total !== undefined) passo.feitas[id] = texto || `${num(feitos)}${feitos < total ? ' de ' + num(total) : ''}`;
    for (const [n, li] of $$('[data-passo]', d).entries()) { li.className = n < i || (n === i && id === 'concluida') ? 'feito' : n === i ? (espera || id === 'confirmacao' ? 'espera' : 'agora') : ''; if (n === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); $('small', li).textContent = n <= i ? passo.feitas[ETAPAS[n][0]] || '' : ''; }
    const p = id === 'concluida' ? 100 : id === 'confirmacao' ? 100 : Math.round((100 * (i + parte)) / 6), t = $('.andamento .trilho', d); t.setAttribute('aria-valuenow', p); $('i', t).style.width = p + '%';
    const e = $('[data-etapa]', d); if (e.textContent !== ETAPAS[i][1]) e.textContent = ETAPAS[i][1]; $('[data-conta]', d).textContent = total !== undefined && i < 6 ? texto || `${num(feitos)} de ${num(total)} ${unidade}` : '';
  }
  // Um arquivo pequeno passa pelas etapas em milésimos: a tela mostra cada uma por um instante, sem segurar o trabalho do servidor.
  function fila() {
    let ultima = Promise.resolve(), antes = null;
    return { por: (o) => { const nova = o.etapa !== antes; antes = o.etapa; ultima = ultima.then(async () => { if (nova && !calmo()) await new Promise((ok) => setTimeout(ok, 130)); etapa(o.etapa, o); }); }, fim: () => ultima };
  }
  const cabecalho = () => { $('[data-para]', d).textContent = seg ? `Destino: ${segmento(seg)?.nome}` : 'Cada empresa vai para o segmento da própria categoria'; };
  const rodape = (html) => por(fim, html);

  /* ---------- Início ---------- */
  function inicio() {
    fase = 'inicio'; passo.feitas = {}; $('.passos', d).hidden = $('.andamento', d).hidden = true; cabecalho();
    por(corpo, h`${areaSoltar('Arraste os arquivos até aqui ou escolha no computador')}${recusas()}<p class="ajuda">As colunas são reconhecidas em português, inglês, francês e espanhol. Nada é gravado antes de você conferir.</p>`);
    rodape(h`<button class="btn" type="button" data-sair-imp>Cancelar</button>`);
  }
  const recusas = () => recusados.length > 0 && h`<ul class="recusas" role="alert">${recusados.map((r) => h`<li>${ic('triangle-alert')}<span><b>${r.nome}:</b> ${r.motivo}</span></li>`)}</ul>`;

  /* ---------- Leitura ---------- */
  async function receber(lista) {
    if (!lista.length || fase === 'gravando' || fase === 'lendo') return; const v = ++vez; recusados = [];
    if (lista.length > MAX_ARQUIVOS) { recusados.push({ nome: 'Arquivos demais', motivo: `O limite é de ${MAX_ARQUIVOS} por vez; os outros ficaram de fora.` }); lista = lista.slice(0, MAX_ARQUIVOS); }
    lista = lista.filter((f) => { const m = f.size > 20 * MB ? 'passa de 20 MB. Divida em partes menores.' : !/\.(csv|xlsx|xls|json|tsv|txt)$/i.test(f.name) ? 'não é CSV, XLSX, XLS, JSON, TSV ou TXT.' : ''; if (m) recusados.push({ nome: f.name, motivo: m }); return !m; });
    if (!lista.length) return fontes.length ? conferencia() : inicio();
    campos ||= (await tentar(() => api('GET', '/importacoes')))?.campos; if (!campos || v !== vez) return;
    fase = 'lendo'; previa = null; const total = lista.reduce((a, f) => a + f.size, 0), tam = (b) => (b >= MB ? (b / MB).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB' : Math.ceil(b / 1024) + ' KB'); let enviados = 0, lidos = 0;
    por(corpo, h`<ul class="arquivos">${lista.map((f, i) => h`<li data-arq="${i}">${ic('file-spreadsheet')}<span><b>${f.name}</b><small>${tam(f.size)}</small></span><em>Na fila</em></li>`)}</ul>`); entrar($$('.arquivos li', corpo)); rodape(h`<button class="btn" type="button" data-sair-imp>Cancelar</button>`);
    for (const [i, f] of lista.entries()) {
      const li = $(`[data-arq="${i}"]`, corpo), estado = (t, c = '') => { li.className = c; $('em', li).textContent = t; }; estado('Enviando', 'agora');
      try {
        const r = await enviar(f, (b) => { if (v !== vez) return; const n = enviados + Math.min(b, f.size); etapa('recebido', { feitos: n, total, texto: `${tam(n)}${n < total ? ' de ' + tam(total) : ''}` }); if (b >= f.size) { estado('Analisando estrutura', 'agora'); etapa('estrutura', { feitos: lidos, total: lista.length, unidade: 'arquivos' }); } });
        if (v !== vez) { if (r.id) api('POST', '/importar/soltar', { ids: [r.id] }).catch(() => {}); return; }
        if (r.antigo) { await antigo(f, r); if (v !== vez) return; estado('Backup do CRM antigo', 'feito'); }
        else {
          const varias = r.folhas.length > 1, comNome = r.folhas.some((x) => x.mapa.nome);
          for (const x of r.folhas) fontes.push({ id: r.id, folha: x.indice, arquivo: r.arquivo, formato: r.formato, info: x, mapa: { ...x.mapa }, conteudo: x.pelo_conteudo || [], titulo: varias ? `${r.arquivo}, planilha ${x.nome}` : r.arquivo, usar: !varias || !comNome || !!x.mapa.nome });
          estado(plural(r.folhas.reduce((a, x) => a + x.linhas, 0), 'linha', 'linhas'), 'feito');
        }
      } catch (e) { if (v !== vez) return; recusados.push({ nome: f.name, motivo: e.message }); estado('Não foi possível ler', 'falhou'); }
      enviados += f.size; lidos++; etapa('estrutura', { feitos: lidos, total: lista.length, unidade: 'arquivos', texto: plural(lidos, 'arquivo', 'arquivos') });
    }
    if (!fontes.length) return inicio(); analisar();
  }
  async function antigo(f, r) {
    if (!pode('admin')) return recusados.push({ nome: f.name, motivo: 'é um backup do CRM antigo. Só um administrador pode restaurá-lo.' });
    if (await confirmar('Backup do CRM antigo', `Encontramos status e anotações de ${plural(r.registros, 'lead', 'leads')}. Eles serão somados às empresas já cadastradas, sem apagar nada.`, 'Trazer dados', false)) await trazerAntigo(f);
  }

  /* ---------- Análise ---------- */
  const usadas = () => fontes.filter((f) => f.usar), semNome = () => usadas().filter((f) => !f.mapa.nome);
  const pedido = () => ({ fontes: usadas().map(({ id, folha, mapa }) => ({ id, folha, mapa: Object.fromEntries(Object.entries(mapa).filter(([, c]) => c)) })), segmento_id: seg || null, existentes });
  async function analisar() {
    const v = ++vez; cabecalho(); if (!usadas().length || semNome().length) { previa = null; fase = 'conferir'; etapa('estrutura', { feitos: 1, total: 1, texto: usadas().length ? 'Falta uma coluna' : 'Nenhuma planilha', espera: true }); return conferencia(); }
    fase = 'analisando'; corpo.classList.toggle('carregando', !!$('[data-resumo]', corpo)); $('[data-gravar]', d)?.setAttribute('disabled', '');
    const f = fila();
    try { const r = await apiFluxo('/importar/analisar', pedido(), (o) => { if (v === vez) f.por(o); }); await f.fim(); if (v !== vez) return; previa = r; }
    catch (e) { if (v !== vez || e.status === 401) return; corpo.classList.remove('carregando'); return falhou(e); }
    fase = 'conferir'; corpo.classList.remove('carregando'); passo.feitas.segmentos = seg ? 'Destino escolhido' : plural(new Set(previa.grupos.filter((g) => g.segmento_id).map((g) => g.segmento_id)).size, 'segmento', 'segmentos');
    passo.feitas.duplicados = plural(previa.contagem.existente + previa.contagem.repetida + previa.contagem.lixeira, 'encontrado', 'encontrados'); passo.feitas.oportunidades = plural(previa.faixas.Alta, 'alta', 'altas'); etapa('confirmacao');
    for (const g of previa.grupos) decisoes[g.chave] ||= { valor: g.segmento_id ? 's' + g.segmento_id : g.novo && pode('admin') ? 'novo' : '', certo: g.confianca === 'certa' };
    conferencia();
  }
  function falhou(e) {
    fase = 'erro'; por(corpo, h`<div class="aviso-imp" role="alert">${ic('triangle-alert')}<div><b>Não deu para continuar</b><p>${e.message}</p></div></div>`);
    rodape(h`<button class="btn" type="button" data-sair-imp>Fechar</button><button class="btn pri" type="button" data-recomecar>${e.status === 410 ? 'Enviar os arquivos de novo' : 'Tentar de novo'}</button>`); $('[data-recomecar]', d).dataset.recomecar = e.status === 410 ? 'tudo' : '';
  }

  /* ---------- Conferência ---------- */
  const destinoDe = (g) => { const x = decisoes[g.chave]; return x.valor === 'novo' ? { criar: g.novo } : x.valor === 'ignorar' ? { ignorar: true } : x.valor ? { segmento_id: Number(x.valor.slice(1)) } : null; };
  const nomeDestino = (chave) => { const g = previa.grupos.find((x) => x.chave === chave), v = g && destinoDe(g); return !v ? '' : v.ignorar ? 'Não importar' : v.criar ? v.criar.nome : segmento(v.segmento_id)?.nome; };
  const pendentes = () => (seg || !previa ? [] : previa.grupos.filter((g) => !decisoes[g.chave].certo || !decisoes[g.chave].valor));
  const novas = () => (seg ? previa.contagem.nova : previa.grupos.reduce((a, g) => a + (decisoes[g.chave].valor === 'ignorar' ? 0 : g.total), 0));
  const site = (x) => (x.site ? h`<span class="corta">${x.site.replace(/^https?:\/\/(www\.)?/, '')}</span>` : h`<span class="sub">${['Não verificado', 'Sem site informado', 'Sem site'][x.site_conhecido]}</span>`);
  function conferencia() {
    const c = previa?.contagem, abertos = new Set($$('details[open]', corpo).map((x) => x.dataset.fonte)), falta = semNome(), rolagem = corpo.scrollTop, primeira = !$('[data-resumo]', corpo);
    por(corpo, h`${recusas()}${falta.length > 0 && h`<div class="aviso-imp">${ic('triangle-alert')}<div><b>Qual coluna tem o nome da empresa?</b><p>Não foi possível identificar em ${falta.map((f) => f.titulo).join(', ')}. Escolha abaixo para continuar.</p></div></div>`}${!usadas().length && h`<div class="aviso-imp">${ic('info')}<div><b>Nenhuma planilha marcada</b><p>Marque abaixo o que deve ser importado.</p></div></div>`}
      ${previa && h`<section class="imp-kpis" data-resumo aria-label="Resumo">${[['Empresas encontradas', previa.total, plural(usadas().length, 'origem', 'origens')], ['Novas', c.nova, previa.faixas.Alta ? `${num(previa.faixas.Alta)} de alta oportunidade` : 'serão cadastradas'], ['Duplicadas', c.existente + c.repetida + c.lixeira, [c.existente && `${num(c.existente)} já no CRM`, c.repetida && plural(c.repetida, 'repetida', 'repetidas'), c.lixeira && `${num(c.lixeira)} na lixeira`].filter(Boolean).join(', ') || 'nenhuma'], ['Serão atualizadas', c.atualizar, 'mantêm status e notas'], ['Inválidas', c.invalida, c.com_avisos ? `${num(c.com_avisos)} com avisos` : 'sem nome'], ['Segmentos', seg ? 1 : new Set(previa.grupos.map((g) => g.segmento_id || (g.novo ? g.novo.nome : null)).filter(Boolean)).size, seg ? segmento(seg)?.nome : 'identificados']].map(([a, n, o]) => h`<div><span>${a}</span><b data-n="${n}" data-k="${a}">${num(n)}</b><small>${o}</small></div>`)}</section>`}
      <div class="campos"><div class="campo"><label for="i-seg">Destino das empresas novas</label><select id="i-seg" data-destino>${opcoes([['', 'Automático, pela categoria de cada empresa'], ...E.base.segmentos.map((s) => [s.id, s.nome])], seg)}</select></div><div class="campo"><label for="i-ex">Empresas que já estão no CRM</label><select id="i-ex" data-existentes aria-describedby="i-ex-d">${opcoes(MODOS, existentes)}</select><small id="i-ex-d">${EXPLICA[existentes]}</small></div></div>
      ${previa?.outros.length > 0 && h`<div class="aviso-imp">${ic('info')}<div><b>Parte das empresas parece ser de outro segmento</b><p>${previa.outros.map((o) => `${o.nome} (${num(o.total)})`).join(', ')}. Todas entrarão em ${segmento(seg)?.nome}, a não ser que você distribua pela categoria.</p></div><button class="btn" type="button" data-distribuir>Distribuir por categoria</button></div>`}
      ${previa && !seg && previa.grupos.length > 0 && h`<section class="imp-bloco"><div class="imp-sub"><h3>Segmentos identificados</h3><button class="texto" type="button" data-confirmar-todos hidden>Confirmar todas as sugestões</button></div><ul class="grupos">${previa.grupos.map(linhaGrupo)}</ul></section>`}
      <section class="imp-bloco"><h3>${fontes.length === 1 ? 'Colunas do arquivo' : 'Arquivos e colunas'}</h3>${fontes.map((f, i) => h`<details class="mapa" data-fonte="${i}" ${(abertos.has(String(i)) || (f.usar && !f.mapa.nome)) && h`open`}><summary>${fontes.length > 1 && h`<input type="checkbox" data-usar="${i}" ${f.usar && h`checked`} aria-label="Importar ${f.titulo}">`}<span><b>${f.titulo}</b><small>${f.formato}, ${plural(f.info.linhas, 'linha', 'linhas')}, ${num(Object.values(f.mapa).filter(Boolean).length)} de ${plural(f.info.colunas.length, 'coluna em uso', 'colunas em uso')}</small></span>${ic('chevron-down')}</summary><div class="campos tres">${campos.map((k) => h`<div class="campo"><label for="m-${i}-${k.id}">${k.nome}${k.obrigatorio && ' (obrigatório)'}</label><select id="m-${i}-${k.id}" data-mapa="${k.id}" data-de="${i}">${opcoes([['', 'Não importar'], ...f.info.colunas.map((x) => [x, x])], f.mapa[k.id])}</select>${f.mapa[k.id] && h`<small class="exemplo" title="${f.info.exemplos[f.mapa[k.id]]}">${f.info.exemplos[f.mapa[k.id]] ? 'Ex.: ' + f.info.exemplos[f.mapa[k.id]] : 'Coluna vazia'}${f.conteudo.includes(k.id) && ' (pelo conteúdo)'}</small>`}</div>`)}</div></details>`)}</section>
      ${previa && h`<section class="imp-bloco"><h3>${previa.total > previa.amostra.length ? `Amostra: ${previa.amostra.length} de ${num(previa.total)}, com o que pede atenção primeiro` : 'Empresas do arquivo'}</h3><div class="imp-tabela"><table class="dados"><thead><tr><th>Empresa</th><th>Segmento</th><th>Telefone</th><th>Site</th><th>Google</th><th>Oportunidade</th><th>Situação</th></tr></thead><tbody>${previa.amostra.map((x) => h`<tr><td><b>${x.nome || 'Sem nome'}</b><div class="sub">${[x.cidade, x.uf].filter(Boolean).join(' - ')}${x.cidade || x.uf ? ', ' : ''}linha ${x.linha}</div></td><td data-t="Segmento" ${x.destino === 'nova' && !seg && h`data-do-grupo="${x.grupo}"`}>${x.destino === 'nova' ? x.segmento : ''}</td><td class="num" data-t="Telefone">${x.telefone || h`<span class="sub">Sem telefone</span>`}</td><td data-t="Site">${site(x)}</td><td class="num" data-t="Google">${x.nota != null ? `${nota(x.nota)}${x.avaliacoes != null ? ` (${num(x.avaliacoes)})` : ''}` : h`<span class="sub">Sem nota</span>`}</td><td data-t="Oportunidade">${x.faixa ? h`<span class="opp o-${x.faixa}">${x.faixa} <span class="sub num">${x.pontos}</span></span>` : ''}</td><td data-t="Situação">${x.destino === 'existente' ? h`<span class="situacao">${x.muda ? 'Será atualizada' : 'Sem mudança'}</span>` : h`<span class="situacao ${DESTINO[x.destino][1]}">${DESTINO[x.destino][0]}</span>`}${x.motivo && x.destino !== 'invalida' && h`<div class="sub">${x.motivo}</div>`}${x.avisos.map((a) => h`<div class="warn">${a}</div>`)}</td></tr>`)}</tbody></table></div></section>`}`);
    rodape(h`<button class="btn esquerda" type="button" data-recomecar="tudo">Trocar arquivos</button><span class="sub" data-pendencia role="status"></span><button class="btn" type="button" data-sair-imp>Cancelar</button><button class="btn pri" type="button" data-gravar disabled>Importar</button>`);
    corpo.scrollTop = primeira ? 0 : rolagem; if (previa && primeira) { entrar($$('.imp-kpis>div,.grupos>li', corpo)); numeros(corpo); } liberar();
  }
  function linhaGrupo(g) {
    const x = decisoes[g.chave], s = g.segmento_id ? segmento(g.segmento_id) : g.novo, pede = !x.certo || !x.valor;
    return h`<li data-grupo="${g.chave}" class="${pede && 'pede'}"><span class="selo t-${s?.cor || 'azul'}">${ic(s?.icone || 'store')}</span><div class="grupo-t"><b>${s?.nome || 'Categoria não reconhecida'}</b><small>${g.categorias.length ? g.categorias.join(', ') : 'Sem categoria no arquivo'}. Ex.: ${g.exemplos.slice(0, 3).join(', ')}</small></div><b class="num grupo-n">${num(g.total)}</b>
      <div class="grupo-d"><select data-decidir="${g.chave}" aria-label="Destino de ${s?.nome || 'categoria não reconhecida'}, ${plural(g.total, 'empresa', 'empresas')}">${!x.valor && h`<option value="">Escolha o destino</option>`}${g.novo && pode('admin') && h`<option value="novo" ${x.valor === 'novo' && h`selected`}>Criar segmento ${g.novo.nome}</option>`}${opcoes(E.base.segmentos.map((y) => ['s' + y.id, y.nome]), x.valor)}${pode('admin') && h`<option value="outro">Criar outro segmento…</option>`}<option value="ignorar" ${x.valor === 'ignorar' && h`selected`}>Não importar</option></select>${pede && x.valor ? h`<button class="btn" type="button" data-certo="${g.chave}">Confirmar</button>` : h`<span class="grupo-ok">${x.valor && ic('circle-check', 'bom')}</span>`}</div></li>`;
  }
  function pintarGrupo(chave) { const li = $$('[data-grupo]', corpo).find((x) => x.dataset.grupo === chave), g = previa.grupos.find((x) => x.chave === chave); const t = document.createElement('ul'); por(t, linhaGrupo(g)); li.replaceWith(t.firstElementChild); liberar(); }
  function liberar() {
    const b = $('[data-gravar]', d), p = pendentes(), n = previa ? novas() + previa.contagem.atualizar : 0; if (!b) return; b.disabled = !previa || p.length > 0 || !n; b.textContent = previa && !n ? 'Nada para importar' : previa ? `Importar ${plural(n, 'empresa', 'empresas')}` : 'Importar';
    $('[data-pendencia]', d).textContent = p.length ? `${plural(p.length, 'segmento precisa', 'segmentos precisam')} de confirmação` : '';
    const t = $('[data-confirmar-todos]', corpo); if (t) t.hidden = p.filter((g) => decisoes[g.chave].valor).length < 2; if (previa) for (const c of $$('[data-do-grupo]', corpo)) c.textContent = nomeDestino(c.dataset.doGrupo) || 'A definir';
  }

  /* ---------- Gravação e conclusão ---------- */
  async function gravar() {
    const v = ++vez, destinos = seg ? {} : Object.fromEntries(previa.grupos.map((g) => [g.chave, destinoDe(g)])); fase = 'gravando'; corpo.classList.add('carregando'); rodape(h`<span class="sub">Gravando. Não feche esta janela.</span>`);
    const barra = $('.andamento .trilho', d), mostrar = (o) => { const p = o.etapa === 'gravando' ? Math.round((100 * o.feitos) / Math.max(1, o.total)) : 0; barra.setAttribute('aria-valuenow', p); $('i', barra).style.width = p + '%'; $('[data-etapa]', d).textContent = o.etapa === 'gravando' ? 'Gravando empresas' : 'Conferindo de novo antes de gravar'; $('[data-conta]', d).textContent = `${num(o.feitos)} de ${num(o.total)} registros`; };
    try { resultado = await apiFluxo('/importar/gravar', { ...pedido(), destinos }, mostrar); } catch (e) { corpo.classList.remove('carregando'); if (e.status === 401 || v !== vez) return; if (e.status === 409) { aviso(e.message, true); return analisar(); } return falhou(e); }
    fase = 'concluida'; gravou = true; corpo.classList.remove('carregando'); await tentar(mudou); passo.feitas.confirmacao = 'Confirmado'; etapa('concluida'); conclusao();
  }
  function conclusao() {
    const r = resultado; $('.andamento', d).hidden = true; $('[data-para]', d).textContent = [...new Set(usadas().map((f) => f.arquivo))].join(', ');
    por(corpo, h`<div class="pronto"><span class="pronto-m">${ic('check')}</span><h3>${r.novas || r.atualizadas ? 'Importação concluída' : 'Nenhuma mudança a fazer'}</h3><p>Dashboard, segmentos, funil e relatórios já mostram os novos números.</p></div>
      <section class="imp-kpis quatro" aria-label="Resultado">${[['Novas', r.novas], ['Atualizadas', r.atualizadas], ['Sem mudança', r.sem_mudanca], ['Ignoradas', r.ignoradas]].map(([a, n]) => h`<div><span>${a}</span><b data-n="${n}">${num(n)}</b></div>`)}</section>
      ${r.segmentos.length > 0 && h`<ul class="itens-lista destinos">${r.segmentos.map((s) => { const x = segmento(s.id); return h`<li><a class="item" href="/segmentos/${s.slug}"><span class="selo t-${x?.cor || 'azul'}">${ic(x?.icone || 'store')}</span><span><b>${s.nome}</b><small>${plural(s.novas, 'empresa nova', 'empresas novas')}${s.criado ? ', segmento criado agora' : ''}</small></span>${ic('arrow-right')}</a></li>`; })}</ul>`}`);
    rodape(h`${r.novas + r.atualizadas > 0 && h`<button class="btn esquerda" type="button" data-desfazer>${ic('undo-2')}Desfazer</button>`}<button class="btn" type="button" data-recomecar="tudo">Importar outros</button>${r.novas + r.atualizadas > 0 && h`<a class="btn" href="/leads?importacao=${r.id}">Ver empresas</a>`}<button class="btn pri" type="button" data-sair-imp>Concluir</button>`);
    corpo.scrollTop = 0; entrar($$('.imp-kpis>div,.destinos>li', corpo)); numeros(corpo); $('[data-sair-imp].pri', d).focus();
  }
  async function sair() {
    if (fase === 'gravando') return; if ((fase === 'conferir' || fase === 'analisando') && !(await confirmar('Descartar esta importação?', 'Nada foi gravado. Você pode enviar os arquivos de novo quando quiser.', 'Descartar'))) return; d.close();
  }

  d.addEventListener('cancel', (e) => { if (e.target !== d) return; e.preventDefault(); sair(); });
  d.addEventListener('click', async (e) => {
    if (e.target.matches('[data-usar]')) return e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if ('sairImp' in x) sair(); else if ('gravar' in x) gravar();
    else if ('recomecar' in x) { if (x.recomecar !== 'tudo') return analisar(); vez++; const ids = [...new Set(fontes.map((f) => f.id))]; if (fase !== 'concluida' && ids.length) api('POST', '/importar/soltar', { ids }).catch(() => {}); fontes = []; recusados = []; previa = null; for (const k in decisoes) delete decisoes[k]; inicio(); }
    else if ('distribuir' in x) { seg = ''; analisar(); } else if (x.certo) { decisoes[x.certo].certo = true; pintarGrupo(x.certo); }
    else if ('confirmarTodos' in x) { for (const g of pendentes()) if (decisoes[g.chave].valor) { decisoes[g.chave].certo = true; pintarGrupo(g.chave); } }
    else if ('desfazer' in x) { if (await desfazer(resultado.id, resultado)) d.close(); }
  });
  d.addEventListener('change', (e) => {
    const x = e.target.dataset, v = e.target.value;
    if ('arquivos' in x) { const l = [...e.target.files]; e.target.value = ''; receber(l); } else if ('destino' in x) { seg = v; analisar(); } else if ('existentes' in x) { existentes = v; analisar(); }
    else if (x.usar) { fontes[x.usar].usar = e.target.checked; analisar(); } else if (x.mapa) { fontes[x.de].mapa[x.mapa] = v; fontes[x.de].conteudo = fontes[x.de].conteudo.filter((k) => k !== x.mapa); analisar(); }
    else if (x.decidir) { const k = x.decidir; if (v === 'outro') { e.target.value = decisoes[k].valor; formSegmento(null, (s) => { decisoes[k] = { valor: 's' + s.id, certo: true }; conferencia(); }); } else { decisoes[k] = { valor: v, certo: true }; pintarGrupo(k); } }
  });
  receberArquivos(d, () => (['inicio', 'erro'].includes(fase) ? $('.soltar', d) || d : null), receber);
  if (arquivos.length) { cabecalho(); receber(arquivos); } else inicio(); return d;
}

/* ---------- Desfazer ---------- */
async function desfazer(id, { novas, atualizadas }) {
  const partes = [novas && `${novas === 1 ? 'a empresa nova sai' : `as ${num(novas)} empresas novas saem`} do CRM`, atualizadas && `${atualizadas === 1 ? 'a empresa atualizada volta' : `as ${num(atualizadas)} atualizadas voltam`} aos dados anteriores`].filter(Boolean).join(' e ');
  if (!(await confirmar('Desfazer esta importação?', `${partes[0].toUpperCase()}${partes.slice(1)}. Empresas que já receberam contato, nota, status ou projeto ficam como estão. Uma cópia de segurança é feita antes.`, 'Desfazer importação'))) return false;
  const r = await tentar(() => api('POST', `/importacoes/${id}/desfazer`)); if (!r) return false;
  aviso([r.removidas && plural(r.removidas, 'empresa retirada', 'empresas retiradas'), r.restauradas && plural(r.restauradas, 'restaurada', 'restauradas'), r.mantidas && plural(r.mantidas, 'mantida por ter sido trabalhada', 'mantidas por terem sido trabalhadas')].filter(Boolean).join(', ')); dispatchEvent(new Event('gravou')); return true;
}

/* ---------- Tela de importações ---------- */
export async function telaImportar({ raiz, consulta: url, vivo }) {
  const seg = url.get('segmento') || ''; let l = [];
  async function pintar() {
    const r = await api('GET', '/importacoes'); if (!vivo()) return; campos = r.campos; l = r.historico;
    por(raiz, h`<header class="cab"><div><h1>Importações</h1><p class="lead">Planilhas do Google Maps, listas de clientes ou exportações deste CRM</p></div>${pode('comercial') && h`<div class="actions"><button class="btn" type="button" data-manual>${ic('plus')}Cadastro manual</button></div>`}</header>
      ${pode('comercial') ? h`<section class="panel bloco">${areaSoltar('Arraste um ou vários arquivos até aqui')}<p class="ajuda">Cada empresa é encaminhada ao segmento da categoria dela. Você confere tudo antes de gravar.</p></section>` : vazio('Sua conta é de leitura', 'Peça a um administrador para importar planilhas.')}
      <section class="panel separado"><div class="bar"><h2>Histórico</h2></div>${l.length ? h`<table class="dados"><thead><tr><th>Arquivo</th><th>Segmentos</th><th class="dir">Novas</th><th class="dir">Atualizadas</th><th class="dir">Sem alteração</th><th>Quando</th><th><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.map((x) => h`<tr class="${x.desfeita && 'desfeita'}"><td><b>${x.arquivos.join(', ')}</b><div class="sub">por ${x.usuario}</div></td><td data-t="Segmentos">${x.segmentos.length ? x.segmentos.map((s) => `${s.nome} (${num(s.novas)})`).join(', ') : x.segmento}</td><td class="dir num" data-t="Novas">${num(x.novas)}</td><td class="dir num" data-t="Atualizadas">${num(x.atualizadas)}</td><td class="dir num" data-t="Sem alteração">${num(x.ignoradas)}</td><td data-t="Quando">${quando(x.quando)}</td>
        <td class="acoes-col">${x.desfeita ? h`<span class="situacao">Desfeita</span>${x.desfeito?.mantidas > 0 && h`<div class="sub">${plural(x.desfeito.mantidas, 'mantida', 'mantidas')}</div>`}` : x.pode_desfazer && h`<div class="acts"><a class="mini" href="/leads?importacao=${x.id}">Ver empresas</a><button class="mini" type="button" data-desfazer="${x.id}">${ic('undo-2')}Desfazer</button></div>`}</td></tr>`)}</tbody></table>` : vazio('Nenhuma importação ainda', 'O histórico mostra o que entrou em cada arquivo.')}</section>`);
  }
  raiz.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('manual' in b.dataset) novoLead({ segmento_id: seg }); else if (b.dataset.desfazer) desfazer(b.dataset.desfazer, l.find((x) => x.id === Number(b.dataset.desfazer))); });
  raiz.addEventListener('change', (e) => { if ('arquivos' in e.target.dataset) { const f = [...e.target.files]; e.target.value = ''; if (f.length) abrirImportacao({ segmento_id: seg, arquivos: f }); } });
  receberArquivos(raiz, () => $('[data-soltar]', raiz), (f) => abrirImportacao({ segmento_id: seg, arquivos: f }));
  await pintar(); return { atualizar: pintar };
}
export async function trazerAntigo(arquivo) {
  let o; try { o = JSON.parse(await arquivo.text()); } catch { return aviso('Este arquivo não é um backup válido.', true); }
  const r = await tentar(() => api('POST', '/importar/antigo', o)); if (!r) return;
  aviso(`${plural(r.atualizadas, 'lead atualizado', 'leads atualizados')}${r.sem_empresa ? `; ${r.sem_empresa} não estão neste CRM` : ''}`); dispatchEvent(new Event('gravou'));
}
