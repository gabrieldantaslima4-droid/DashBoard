/* Rotas da API. Cada rota declara o papel mínimo; sem sessão, só o necessário para entrar. */
import { Recusa, NAO_VERIFICADO, STATUS, STATUS_PROJETO, TIPOS_CONTATO, CORES, CRITERIOS, PONTUACAO_PADRAO, validarPontuacao, nomeStatus } from './regras.mjs';
import { criarAcesso, PAPEIS } from './acesso.mjs';
import { criarLeads } from './leads.mjs';
import { criarGestao } from './gestao.mjs';
import { criarCopias, TAMANHO_MAXIMO } from './copias.mjs';
import { criarImportacao } from './importar.mjs';
import { escreverCsv, escreverXlsx } from './planilha.mjs';
import { analisarSite } from './analise.mjs';

const MB = 1024 * 1024;

export function criarApi({ db, pasta, seguro = false, agora = Date.now, analisar = analisarSite, codigo = '' }) {
  const acesso = criarAcesso({ db, agora, seguro, codigo }), leads = criarLeads({ db, agora }), gestao = criarGestao({ db, leads, agora }), copias = criarCopias({ db, pasta, agora }), importacao = criarImportacao({ db, leads, gestao, copias, agora });
  let revisao = Date.now(); // muda a cada gravação; as telas abertas usam para saber quando se atualizar

  const dataBr = (d) => (d ? d.split('-').reverse().join('/') : ''), wa = (d) => (d ? `https://wa.me/${d}` : '');
  const COLUNAS = [['Nome', (e) => e.nome], ['Segmento', (e) => e.segmento], ['Status', (e) => nomeStatus(e.status)], ['Oportunidade', (e) => e.faixa], ['Pontos', (e) => e.pontos], ['Favorito', (e) => (e.favorito ? 'Sim' : '')],
    ['Próximo contato', (e) => dataBr(e.proximo_contato)], ['Observações', (e) => e.observacoes], ['Telefone', (e) => e.telefone], ['WhatsApp', (e) => wa(e.whatsapp)], ['E-mail', (e) => e.emails.join(', ')], ['Cidade', (e) => e.cidade], ['UF', (e) => e.uf], ['País', (e) => e.pais],
    ['Endereço', (e) => e.endereco], ['Categorias', (e) => e.categorias.join(', ')], ['Nota', (e) => e.nota], ['Avaliações', (e) => e.avaliacoes], ['Site', (e) => e.site || (e.site_conhecido ? '' : NAO_VERIFICADO)], ['Instagram', (e) => e.instagram || (e.redes_conhecidas ? '' : NAO_VERIFICADO)], ['Facebook', (e) => e.facebook || (e.redes_conhecidas ? '' : NAO_VERIFICADO)], ['TikTok', (e) => e.tiktok], ['Outro link', (e) => e.outro_link],
    ['Google Maps', (e) => e.maps], ['Foto', (e) => e.foto], ['Latitude', (e) => e.latitude], ['Longitude', (e) => e.longitude], ['Cid', (e) => e.cid], ['Place Id', (e) => e.place_id]];
  function exportar({ consulta: f, usuario }) {
    const l = leads.todos(f), nome = `leads-${f.segmento ? leads.segmento(f.segmento).slug : 'todos'}-${new Date(agora()).toLocaleDateString('sv-SE')}`, cab = COLUNAS.map((c) => c[0]);
    const arquivo = (tipo, ext, corpo) => ({ bruto: corpo, cabecalhos: { 'Content-Type': tipo, 'Content-Disposition': `attachment; filename="${nome}.${ext}"` } });
    acesso.auditar(usuario.login, `Exportou ${l.length} empresas (${f.formato || 'csv'})`);
    if (f.formato === 'json') return arquivo('application/json; charset=utf-8', 'json', JSON.stringify(l.map((e) => Object.fromEntries(COLUNAS.map(([k, v]) => [k, v(e) ?? null]))), null, 1));
    if (f.formato === 'xlsx') return arquivo('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx', escreverXlsx('Leads', cab, l.map((e) => COLUNAS.map(([, v]) => v(e)))));
    return arquivo('text/csv; charset=utf-8', 'csv', escreverCsv(cab, l.map((e) => COLUNAS.map(([k, v]) => (k === 'Nota' && e.nota != null ? String(e.nota).replace('.', ',') : v(e))))));
  }
  const base = (usuario) => ({ usuario, segmentos: gestao.segmentos(), status: STATUS, status_projeto: STATUS_PROJETO, tipos_contato: TIPOS_CONTATO, cores: CORES, pontuacao: leads.pontuacao(), criterios: CRITERIOS, favoritos: db.um('SELECT COUNT(*) AS n FROM empresas WHERE favorito = 1 AND excluido IS NULL').n, revisao });
  async function analisarEmpresa(id, usuario) {
    const e = leads.existente(id); if (!e.site) throw new Recusa(400, 'Esta empresa não tem site para analisar.');
    const r = await analisar(e.site); await db.livre();
    return db.transacao(() => {
      if (leads.existente(id).site !== e.site) throw new Recusa(409, 'O site mudou durante a análise. Tente de novo.');
      leads.alterar(id, { qualidade_site: r.nota }, usuario);
      db.rodar('UPDATE empresas SET qualidade_site = ?, analise_site = ? WHERE id = ?', r.nota, JSON.stringify({ origem: 'automatica', quando: agora(), itens: r.itens }), e.id);
      leads.recalcular(e.id);
      return leads.obter(id);
    });
  }

  const L = 'leitura', C = 'comercial', A = 'admin';
  const ROTAS = [
    ['GET', '/versao', L, () => ({ revisao })],
    ['GET', '/base', L, ({ usuario }) => base(usuario)],
    ['GET', '/painel', L, ({ consulta }) => gestao.painel(consulta)],
    ['GET', '/busca', L, ({ consulta }) => gestao.buscar(consulta.q)],
    ['GET', '/relatorio', L, ({ consulta }) => gestao.relatorio(consulta)],
    ['GET', '/financeiro', L, () => gestao.financeiro()],
    ['POST', '/lancamentos', C, ({ corpo }) => gestao.salvarLancamento(null, corpo)],
    ['PATCH', '/lancamentos/:id', C, ({ id, corpo }) => gestao.salvarLancamento(id, corpo)],
    ['DELETE', '/lancamentos/:id', C, ({ id }) => gestao.excluirLancamento(id)],

    ['POST', '/segmentos', A, ({ corpo }) => gestao.criarSegmento(corpo)],
    ['PATCH', '/segmentos/:id', A, ({ id, corpo }) => gestao.alterarSegmento(id, corpo)],
    ['DELETE', '/segmentos/:id', A, ({ id, consulta }) => gestao.excluirSegmento(id, consulta.destino)],

    ['GET', '/leads', L, ({ consulta }) => leads.listar(consulta)],
    ['GET', '/funil', L, ({ consulta }) => leads.funil(consulta)],
    ['GET', '/resumo', L, ({ consulta }) => ({ indicadores: leads.indicadores(consulta.segmento), cidades: leads.cidades(consulta.segmento) })],
    ['POST', '/leads', C, ({ corpo, eu }) => leads.criar(corpo, eu)],
    ['GET', '/leads/:id', L, ({ id }) => leads.obter(id)],
    ['PATCH', '/leads/:id', C, ({ id, corpo, eu }) => leads.alterar(id, corpo, eu)],
    ['DELETE', '/leads/:id', A, ({ id, eu }) => { leads.excluir(id, eu); return { ok: true }; }],
    ['POST', '/leads/:id/contato', C, ({ id, corpo, eu }) => leads.contato(id, corpo, eu)],
    ['POST', '/leads/:id/pessoas', C, ({ id, corpo }) => leads.pessoa(id, corpo)],
    ['DELETE', '/leads/:id/pessoas/:sub', C, ({ id, sub }) => leads.removerPessoa(id, sub)],
    ['POST', '/leads/:id/analise', C, ({ id, eu }) => analisarEmpresa(id, eu)],
    ['GET', '/lixeira', A, () => leads.lixeira()],
    ['POST', '/lixeira/:id', A, ({ id, eu }) => { leads.restaurar(id, eu); return leads.lixeira(); }],
    ['DELETE', '/lixeira/:id', A, ({ id, usuario }) => { const e = leads.cru(id); leads.apagar(id); acesso.auditar(usuario.login, `Apagou definitivamente ${e.nome}`); return leads.lixeira(); }],

    ['GET', '/projetos', L, ({ consulta }) => gestao.projetos(consulta)],
    ['GET', '/projetos/:id', L, ({ id }) => gestao.projeto(id)],
    ['POST', '/projetos', C, ({ corpo, eu }) => gestao.salvarProjeto(null, corpo, eu)],
    ['PATCH', '/projetos/:id', C, ({ id, corpo, eu }) => gestao.salvarProjeto(id, corpo, eu)],
    ['DELETE', '/projetos/:id', A, ({ id, eu }) => { gestao.excluirProjeto(id, eu); return { ok: true }; }],

    ['GET', '/importacoes', L, ({ usuario }) => ({ campos: importacao.campos, historico: importacao.historico(usuario) })],
    ['POST', '/importar/ler', C, ({ bytes, consulta, usuario }) => importacao.ler(consulta.nome || 'arquivo', bytes, usuario.id), 20 * MB],
    ['POST', '/importar/soltar', C, ({ corpo, usuario }) => importacao.soltar(corpo.ids, usuario.id)],
    ['POST', '/importar/analisar', C, ({ corpo, usuario }) => importacao.analisar(corpo, usuario)],
    ['POST', '/importar/gravar', C, ({ corpo, usuario }) => importacao.gravar(corpo, usuario)],
    ['POST', '/importacoes/:id/desfazer', C, ({ id, usuario }) => { const r = importacao.desfazer(id, usuario); acesso.auditar(usuario.login, `Desfez a importação ${id}`); return r; }],
    ['POST', '/importar/antigo', A, ({ corpo, eu }) => { copias.criar('antes-de-importar'); return leads.restaurarAntigo(corpo, eu); }, 20 * MB],
    ['GET', '/exportar', C, exportar],

    ['PUT', '/pontuacao', A, ({ corpo }) => { const c = validarPontuacao(corpo); db.transacao(() => { db.rodar('UPDATE config SET valor = ? WHERE chave = ?', JSON.stringify(c), 'pontuacao'); leads.recalcularTudo(); }); return c; }],
    ['GET', '/pontuacao/padrao', L, () => PONTUACAO_PADRAO],
    ['GET', '/copias', A, () => copias.listar()],
    ['POST', '/copias', A, () => { copias.criar('manual'); return copias.listar(); }],
    ['POST', '/copias/enviar', A, ({ bytes }) => { copias.receber(bytes); return copias.listar(); }, TAMANHO_MAXIMO],
    ['GET', '/copias/:nome', A, ({ nome, usuario }) => { const b = copias.ler(nome); acesso.auditar(usuario.login, `Baixou a cópia ${nome}`); return { bruto: b, cabecalhos: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"` } }; }],
    ['POST', '/copias/:nome/restaurar', A, ({ nome, usuario }) => { const r = copias.restaurar(nome); leads.recalcularTudo(); acesso.auditar(usuario.login, `Restaurou a cópia ${nome}`); return r; }],
    ['DELETE', '/copias/:nome', A, ({ nome }) => { copias.apagar(nome); return copias.listar(); }],

    ['GET', '/usuarios', A, () => ({ usuarios: acesso.usuarios(), auditoria: acesso.auditoria() })],
    ['POST', '/usuarios', A, async ({ corpo, usuario }) => { await acesso.novoUsuario(corpo, usuario); return { usuarios: acesso.usuarios(), auditoria: acesso.auditoria() }; }],
    ['PATCH', '/usuarios/:id', A, async ({ id, corpo, usuario }) => { await acesso.alterarUsuario(id, corpo, usuario); return { usuarios: acesso.usuarios(), auditoria: acesso.auditoria() }; }],
    ['POST', '/senha', L, ({ corpo, usuario, ip }) => acesso.trocarSenha(usuario, corpo, ip)]
  ].map(([metodo, caminho, papel, fazer, limite]) => ({ metodo, papel, fazer, limite: limite || MB, re: new RegExp('^/api' + caminho.replace(/:nome/, '(?<nome>[\\w.-]+)').replace(/:id/, '(?<id>\\d+)').replace(/:sub/, '(?<sub>\\d+)') + '$') }));

  const responder = (r, status = 200) => (r?.bruto ? { status, corpo: r.bruto, cabecalhos: r.cabecalhos } : r?.cabecalhos ? { status, corpo: JSON.stringify(r.corpo), cabecalhos: { 'Content-Type': 'application/json', ...r.cabecalhos } } : { status, corpo: JSON.stringify(r), cabecalhos: { 'Content-Type': 'application/json' } });
  async function receber(q, limite) {
    const partes = []; let n = 0;
    if (Number(q.headers['content-length']) > limite) throw new Recusa(413, `O arquivo é grande demais. O limite é de ${limite / MB} MB.`);
    for await (const p of q) { n += p.length; if (n > limite) throw new Recusa(413, `O arquivo é grande demais. O limite é de ${limite / MB} MB.`); partes.push(p); }
    return Buffer.concat(partes);
  }
  const lerJson = (b) => { try { const o = JSON.parse(b.toString('utf8') || '{}'); if (o && typeof o === 'object') return o; } catch { /* abaixo */ } throw new Recusa(400, 'Pedido inválido.'); };

  // Resposta em linhas JSON: cada passo do trabalho vira uma linha na hora em que acontece; a última traz o resultado ou o erro.
  const emLinhas = ({ fluxo, altera }) => async (escrever) => {
    const linha = (o) => escrever(JSON.stringify(o) + '\n');
    try { const r = await fluxo(linha); if (altera) revisao++; linha({ fim: r }); }
    catch (e) { if (!(e instanceof Recusa)) console.error(e); linha(e instanceof Recusa ? { erro: e.message, status: e.status, ...e.dados } : { erro: 'Algo deu errado no servidor. Nada foi gravado; tente de novo.', status: 500 }); }
  };

  async function atender(q, url, { ip, local }) {
    try {
      const rota = url.pathname, altera = !['GET', 'HEAD'].includes(q.method);
      // Uma página de outro endereço não consegue enviar este cabeçalho sem autorização do servidor.
      if (altera) {
        const origem = q.headers.origin;
        if (q.headers['x-crm'] !== '1' || (origem && new URL(origem).host !== q.headers.host)) throw new Recusa(403, 'Pedido recusado por segurança.');
      }
      if (rota === '/api/saude') return responder({ ok: true });
      if (rota === '/api/sessao') return responder({ usuario: acesso.quem(q), configurar: acesso.vazio(), local, codigo: !!codigo });
      if (q.method === 'POST' && rota === '/api/entrar') return responder(await acesso.entrar(lerJson(await receber(q, 10000)), ip));
      if (q.method === 'POST' && rota === '/api/configurar') return responder(await acesso.configurar(lerJson(await receber(q, 10000)), local, ip));
      if (q.method === 'POST' && rota === '/api/sair') return responder(acesso.sair(q));
      const usuario = acesso.quem(q); if (!usuario) throw new Recusa(401, 'Entre para continuar.');
      let achou = null, m; for (const r of ROTAS) if (r.metodo === q.method && (m = rota.match(r.re))) { achou = r; break; }
      if (!achou) throw new Recusa(404, 'Endereço não encontrado.');
      if (PAPEIS[usuario.papel] < PAPEIS[achou.papel]) throw new Recusa(403, 'Sua conta não tem permissão para esta ação.');
      const dados = altera ? await receber(q, achou.limite) : null, binario = /octet-stream/.test(q.headers['content-type'] || '');
      await db.livre(); // uma importação em andamento termina antes
      const r = await achou.fazer({ ...m.groups, consulta: Object.fromEntries(url.searchParams), corpo: dados && !binario ? lerJson(dados) : {}, bytes: binario ? dados : Buffer.alloc(0), usuario, eu: usuario.nome, ip });
      if (r?.fluxo) return { status: 200, cabecalhos: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' }, fluxo: emLinhas(r) };
      if (altera && !/\/importar\/(ler|soltar)$/.test(rota)) revisao++;
      return responder(r);
    } catch (e) {
      if (e instanceof Recusa) return responder({ erro: e.message, ...e.dados }, e.status);
      console.error(e); return responder({ erro: 'Algo deu errado no servidor. Nada foi perdido; tente de novo.' }, 500);
    }
  }
  return { atender, copias, importacao, leads, gestao, acesso };
}
