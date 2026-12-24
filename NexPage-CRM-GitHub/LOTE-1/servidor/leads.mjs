/* Empresas: consulta, cadastro, alteração, histórico e detecção de duplicadas. */
import { Recusa, STATUS, EM_NEGOCIACAO, STATUS_ANTIGO, TIPOS_CONTATO, PONTUACAO_PADRAO, norm, limpo, url, data, telefone, primeiroTelefone, emails, classificarSite, local, pontuar, nomeStatus } from './regras.mjs';

const TEXTOS = ['nome', 'endereco', 'cidade', 'uf', 'pais', 'telefone', 'digitos', 'whatsapp', 'site', 'instagram', 'facebook', 'tiktok', 'outro_link', 'outro_tipo', 'maps', 'foto', 'avaliacoes_url', 'busca_url', 'cid', 'place_id', 'plus_code'];
const LISTAS = ['categorias', 'emails', 'horarios'], NUMEROS = ['nota', 'avaliacoes', 'latitude', 'longitude', 'reivindicado'];
const DADOS = [...TEXTOS, ...LISTAS, ...NUMEROS, 'site_conhecido', 'redes_conhecidas'];
// Contato = conversa registrada ou saída da etapa "Novo lead".
export const FOI_CONTATO = `(a.tipo IN (${TIPOS_CONTATO.map((t) => `'${t.id}'`)}) OR (a.tipo = 'status' AND a.de = 'novo'))`;
export const diaLocal = (ms) => new Date(ms).toLocaleDateString('sv-SE');
const lista = (t) => { try { return JSON.parse(t) || []; } catch { return []; } };

export function criarLeads({ db, agora }) {
  const pontuacao = () => ({ ...PONTUACAO_PADRAO, ...JSON.parse(db.um('SELECT valor FROM config WHERE chave = ?', 'pontuacao')?.valor || '{}') });
  const abrir = (r) => r && { ...r, categorias: lista(r.categorias), emails: lista(r.emails), horarios: lista(r.horarios), analise_site: r.analise_site ? JSON.parse(r.analise_site) : null };
  const cru = (id) => abrir(db.um('SELECT * FROM empresas WHERE id = ?', Number(id)));
  const existente = (id) => { const e = cru(id); if (!e || e.excluido) throw new Recusa(404, 'Empresa não encontrada.'); return e; };

  function registrar(empresa, tipo, usuario, { texto = '', de = null, para = null } = {}) {
    const t = agora();
    db.rodar('INSERT INTO atividades (empresa_id, tipo, texto, de, para, usuario, dia, quando) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', empresa, tipo, texto, de, para, usuario, diaLocal(t), t);
  }
  // Campos calculados: pontuação e o texto usado na busca.
  function recalcular(id, config = pontuacao()) {
    const e = cru(id), p = pontuar(e, config);
    const busca = norm([e.nome, e.endereco, e.cidade, e.uf, e.telefone, e.digitos, e.categorias.join(' '), e.emails.join(' '), e.observacoes].join(' '));
    db.rodar('UPDATE empresas SET pontos = ?, faixa = ?, busca = ? WHERE id = ?', p.pontos, p.faixa, busca, id);
  }
  const recalcularTudo = () => db.transacao(() => { const c = pontuacao(); for (const { id } of db.todos('SELECT id FROM empresas')) recalcular(id, c); });
  const segmento = (id) => { const s = db.um('SELECT * FROM segmentos WHERE id = ?', Number(id)); if (!s) throw new Recusa(400, 'Escolha um segmento.'); return s; };

  /* ---------- Consulta ---------- */
  function filtro(f = {}) {
    const c = ['e.excluido IS NULL'], v = [], add = (sql, ...x) => { c.push(sql); v.push(...x); };
    if (f.segmento) add('e.segmento_id = ?', Number(f.segmento));
    for (const p of norm(f.q || '').split(/\s+/).filter(Boolean).slice(0, 8)) add("e.busca LIKE ? ESCAPE '\\'", '%' + p.replace(/[\\%_]/g, '\\$&') + '%');
    if (f.loc) { const [uf, cidade] = String(f.loc).split('|'); if (uf === '-') add("e.uf = ''"); else add('e.uf = ?', uf); if (cidade) add('e.cidade = ?', cidade); }
    if (f.st === 'contatadas') add("e.status <> 'novo'"); else if (f.st === 'negociando') add(`e.status IN (${EM_NEGOCIACAO.map(() => '?')})`, ...EM_NEGOCIACAO);
    else if (f.st) { const s = String(f.st).split(',').filter((x) => STATUS.some((y) => y.id === x)); if (s.length) add(`e.status IN (${s.map(() => '?')})`, ...s); }
    if (f.opp) add('e.faixa = ?', String(f.opp));
    if (f.site === 's') add("e.site <> ''"); else if (f.site === 'n') add("e.site = '' AND e.site_conhecido > 0"); else if (f.site === 'c') add("e.site = '' AND e.site_conhecido = 2"); else if (f.site === 'd') add("e.site = '' AND e.site_conhecido = 0");
    const ct = { cel: "e.whatsapp <> ''", tel: "e.digitos <> ''", soc: "(e.instagram <> '' OR e.facebook <> '' OR e.tiktok <> '')", no: "e.digitos = ''" }[f.ct];
    if (ct) add(ct);
    if (f.fav) add('e.favorito = 1');
    if (Number(f.nota) > 0) add('e.nota >= ?', Number(f.nota));
    if (Number(f.aval) > 0) add('e.avaliacoes >= ?', Number(f.aval));
    if (f.prox === 'hoje') add("e.proximo_contato <> '' AND e.proximo_contato <= ?", diaLocal(agora())); else if (f.prox === 'futuro') add('e.proximo_contato > ?', diaLocal(agora())); else if (f.prox === 'sem') add("e.proximo_contato = ''");
    if (f.proj === 's') add('EXISTS (SELECT 1 FROM projetos p WHERE p.empresa_id = e.id)'); else if (f.proj === 'n') add('NOT EXISTS (SELECT 1 FROM projetos p WHERE p.empresa_id = e.id)');
    // Recorte por data, usado ao clicar nos gráficos: "criado|2026-12-01|2026-12-31".
    if (f.periodo) {
      const [tipo, de, ate] = String(f.periodo).split('|'), ok = data(de) && data(ate);
      if (ok && tipo === 'criado') add('e.criado BETWEEN ? AND ?', new Date(de + 'T00:00:00').getTime(), new Date(ate + 'T23:59:59.999').getTime());
      else if (ok && tipo === 'fechado') add("e.status = 'fechado' AND e.fechado_em BETWEEN ? AND ?", de, ate);
      else if (ok && tipo === 'contato') add(`EXISTS (SELECT 1 FROM atividades a WHERE a.empresa_id = e.id AND a.dia BETWEEN ? AND ? AND ${FOI_CONTATO})`, de, ate);
      else throw new Recusa(400, 'Período inválido.');
    }
    if (f.importacao) add('e.id IN (SELECT empresa_id FROM importacao_itens WHERE importacao_id = ?)', Number(f.importacao));
    return { onde: c.join(' AND '), valores: v };
  }
  const ORDENS = {
    opp: 'e.pontos DESC, e.avaliacoes DESC, e.id', rev: 'e.avaliacoes DESC, e.id', rate: 'e.nota DESC, e.avaliacoes DESC, e.id', name: 'norm(e.nome), e.id',
    city: "e.uf = '', e.uf, norm(e.cidade), e.id", date: "e.proximo_contato = '', e.proximo_contato, e.id", orig: 'e.id', recent: 'e.criado DESC, e.id DESC'
  };
  const COLUNAS = `e.id, e.segmento_id, e.nome, e.cidade, e.uf, e.pais, e.pontos, e.faixa, e.nota, e.avaliacoes, e.site, e.site_conhecido, e.qualidade_site, e.analise_site, e.telefone, e.digitos, e.whatsapp,
    e.instagram, e.facebook, e.outro_link, e.outro_tipo, e.maps, e.foto, e.status, e.favorito, e.proximo_contato, e.observacoes <> '' AS tem_observacoes`;
  const resumo = (r) => ({ ...r, analise_site: r.analise_site ? JSON.parse(r.analise_site) : null });

  function listar(f = {}) {
    const { onde, valores } = filtro(f), ordem = ORDENS[f.ordem] ? f.ordem : 'opp', por = Math.min(200, Math.max(1, Number(f.por) || 60)), pagina = Math.max(1, Math.trunc(Number(f.pagina)) || 1);
    const hoje = diaLocal(agora());
    const chave = { opp: 'e.faixa', city: "CASE WHEN e.uf = '' THEN '-' ELSE e.uf END", date: `CASE WHEN e.proximo_contato = '' THEN 'none' WHEN e.proximo_contato <= '${hoje}' THEN 'due' ELSE 'next' END` }[ordem];
    const total = db.um(`SELECT COUNT(*) AS n FROM empresas e WHERE ${onde}`, ...valores).n;
    const grupos = chave ? db.todos(`SELECT ${chave} AS g, COUNT(*) AS n FROM empresas e WHERE ${onde} GROUP BY g`, ...valores) : [];
    const fora = chave ? String(f.ocultar || '').split(',').filter(Boolean).slice(0, 60) : [];
    const mais = fora.length ? ` AND ${chave} NOT IN (${fora.map(() => '?')})` : '', visiveis = total - grupos.filter((g) => fora.includes(g.g)).reduce((a, g) => a + g.n, 0);
    const itens = db.todos(`SELECT ${COLUNAS}${chave ? `, ${chave} AS grupo` : ''} FROM empresas e WHERE ${onde}${mais} ORDER BY ${ORDENS[ordem]} LIMIT ? OFFSET ?`, ...valores, ...fora, por, (pagina - 1) * por).map(resumo);
    return { total, grupos, itens, pagina, tem_mais: pagina * por < visiveis };
  }
  function funil(f = {}) {
    const { onde, valores } = filtro({ ...f, st: '' }), ordem = ORDENS[f.ordem] || ORDENS.opp, por = 30;
    const n = Object.fromEntries(db.todos(`SELECT e.status AS s, COUNT(*) AS n FROM empresas e WHERE ${onde} GROUP BY e.status`, ...valores).map((x) => [x.s, x.n]));
    const colunas = STATUS.map((s) => ({ status: s.id, total: n[s.id] || 0, itens: n[s.id] ? db.todos(`SELECT ${COLUNAS} FROM empresas e WHERE ${onde} AND e.status = ? ORDER BY ${ordem} LIMIT ?`, ...valores, s.id, por).map(resumo) : [] }));
    return { total: colunas.reduce((a, c) => a + c.total, 0), por, colunas };
  }
  // Para exportar: todos os registros do filtro, completos.
  const todos = (f) => { const { onde, valores } = filtro(f); return db.todos(`SELECT e.*, s.nome AS segmento FROM empresas e JOIN segmentos s ON s.id = e.segmento_id WHERE ${onde} ORDER BY ${ORDENS[f.ordem] || ORDENS.opp}`, ...valores).map(abrir); };
  const cidades = (seg) => db.todos(`SELECT uf, cidade, COUNT(*) AS n FROM empresas WHERE excluido IS NULL ${seg ? 'AND segmento_id = ?' : ''} GROUP BY uf, cidade ORDER BY uf, norm(cidade)`, ...(seg ? [Number(seg)] : []));
  const indicadores = (seg) => db.um(`SELECT COUNT(*) AS total, COALESCE(SUM(faixa = 'Alta'), 0) AS alta, COALESCE(SUM(site = '' AND site_conhecido > 0), 0) AS sem_site, COALESCE(SUM(digitos <> ''), 0) AS com_telefone, COALESCE(SUM(whatsapp <> ''), 0) AS celulares, AVG(nota) AS nota
    FROM empresas WHERE excluido IS NULL ${seg ? 'AND segmento_id = ?' : ''}`, ...(seg ? [Number(seg)] : []));

  function obter(id) {
    const e = existente(id), p = pontuar(e, pontuacao());
    delete e.busca; delete e.original;
    return { ...e, motivos: p.motivos, cobertura: p.cobertura,
      contatos: db.todos('SELECT * FROM contatos WHERE empresa_id = ? ORDER BY id', e.id),
      atividades: db.todos('SELECT * FROM atividades WHERE empresa_id = ? ORDER BY quando DESC, id DESC LIMIT 200', e.id),
      projetos: db.todos('SELECT p.*, r.valor AS proposta, r.status AS proposta_status FROM projetos p LEFT JOIN propostas r ON r.projeto_id = p.id WHERE p.empresa_id = ? ORDER BY p.id DESC', e.id) };
  }

  /* ---------- Gravação ---------- */
  const paraBanco = (k, v) => (LISTAS.includes(k) ? JSON.stringify(v || []) : NUMEROS.includes(k) ? v ?? null : k === 'site_conhecido' ? Math.min(2, Number(v) || 0) : k === 'redes_conhecidas' ? (v ? 1 : 0) : v || '');
  function inserir(e, seg, usuario, { original = null, origem = 'Cadastro manual' } = {}, config) {
    const t = agora(), st = e.status || 'novo';
    const extra = { segmento_id: seg, status: st, favorito: e.favorito ? 1 : 0, observacoes: e.observacoes || '', proximo_contato: e.proximo_contato || '', fechado_em: st === 'fechado' ? diaLocal(t) : '', original: original && JSON.stringify(original), criado: t, atualizado: t };
    const campos = [...DADOS, ...Object.keys(extra)];
    const id = Number(db.rodar(`INSERT INTO empresas (${campos}) VALUES (${campos.map(() => '?')})`, ...DADOS.map((k) => paraBanco(k, e[k])), ...Object.values(extra)).lastInsertRowid);
    registrar(id, 'criacao', usuario, { texto: origem, para: st });
    recalcular(id, config);
    return id;
  }
  // O que a importação mudaria. "completar" preenche o que falta e renova só nota e avaliações, que mudam sozinhas no Google.
  function diferencas(atual, e, modo = 'atualizar') {
    const novos = {}, vazio = (k, v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (/_conhecid[oa]s?$/.test(k) && !v);
    for (const k of DADOS) {
      const v = e[k]; if (vazio(k, v) || String(paraBanco(k, v)) === String(paraBanco(k, atual[k]))) continue;
      if (k === 'site_conhecido' && atual[k] >= v) continue; // "confirmado que não tem" vale mais que uma célula vazia
      if (modo === 'completar' && !vazio(k, atual[k]) && !['nota', 'avaliacoes', 'site_conhecido'].includes(k)) continue;
      novos[k] = paraBanco(k, v);
    }
    // Telefone, dígitos e WhatsApp andam juntos: não se mistura o número de um com o do outro.
    if (modo === 'completar' && atual.digitos) { delete novos.telefone; delete novos.digitos; }
    if (novos.outro_link === undefined) delete novos.outro_tipo;
    if (novos.cid && db.um('SELECT 1 FROM empresas WHERE cid = ? AND id <> ?', novos.cid, atual.id)) delete novos.cid;
    return novos;
  }
  // Nunca apaga um dado nem mexe em status, favoritos e observações. Devolve o antes e o depois, para poder desfazer.
  function atualizarDeImportacao(atual, e, usuario, { original, origem, modo }, config) {
    const novos = diferencas(atual, e, modo), chaves = Object.keys(novos);
    if (!chaves.length) return null;
    if (novos.site) { novos.qualidade_site = null; novos.analise_site = null; }
    if (!atual.original) novos.original = JSON.stringify(original); // a primeira linha recebida nunca é trocada
    const linha = db.um('SELECT * FROM empresas WHERE id = ?', atual.id), antes = Object.fromEntries(Object.keys(novos).map((k) => [k, linha[k]])), depois = { ...novos };
    novos.atualizado = agora();
    db.rodar(`UPDATE empresas SET ${Object.keys(novos).map((k) => k + ' = ?')} WHERE id = ?`, ...Object.values(novos), atual.id);
    registrar(atual.id, 'importacao', usuario, { texto: `${origem}: ${chaves.length} ${chaves.length === 1 ? 'campo atualizado' : 'campos atualizados'}` });
    recalcular(atual.id, config);
    return { antes, depois };
  }

  // Confere o que veio do formulário. Só trata os campos enviados.
  function conferir(d) {
    const e = {}, tem = (k) => Object.hasOwn(d, k), t = (k, max) => limpo(d[k]).slice(0, max);
    if (tem('nome')) { e.nome = t('nome', 200); if (!e.nome) throw new Recusa(400, 'Informe o nome da empresa.', { campo: 'nome' }); }
    for (const [k, max] of [['endereco', 500], ['cidade', 120], ['uf', 40], ['pais', 60]]) if (tem(k)) e[k] = t(k, max);
    if (e.uf && /^[a-z]{2}$/i.test(e.uf)) e.uf = e.uf.toUpperCase();
    if (e.endereco) { const l = local(e.endereco); for (const k of ['cidade', 'uf', 'pais']) if (tem(k) && !e[k]) e[k] = l[k]; }
    if (tem('categorias')) e.categorias = (Array.isArray(d.categorias) ? d.categorias : t('categorias', 1000).split(',')).map((c) => limpo(c)).filter(Boolean).slice(0, 30);
    if (tem('telefone')) { const f = primeiroTelefone(d.telefone); if (t('telefone', 60) && !f) throw new Recusa(400, 'Telefone inválido. Use DDD e número, como (51) 99999-9999.', { campo: 'telefone' }); e.telefone = f?.texto || ''; e.digitos = f?.digitos || ''; if (f?.celular && !limpo(d.whatsapp)) e.whatsapp = f.digitos; }
    if (tem('whatsapp') && limpo(d.whatsapp)) { const f = telefone(d.whatsapp) || telefone('+' + limpo(d.whatsapp)); if (!f) throw new Recusa(400, 'WhatsApp inválido. Use DDD e número.', { campo: 'whatsapp' }); e.whatsapp = f.digitos; } else if (tem('whatsapp')) e.whatsapp ??= '';
    if (tem('emails')) { const bruto = Array.isArray(d.emails) ? d.emails.join(',') : limpo(d.emails); e.emails = emails(bruto); if (bruto.trim() && !e.emails.length) throw new Recusa(400, 'E-mail inválido.', { campo: 'emails' }); }
    for (const [k, nome] of [['site', 'Site'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['outro_link', 'Outro link'], ['maps', 'Google Maps'], ['foto', 'Foto']]) if (tem(k)) {
      e[k] = url(d[k]); if (limpo(d[k]) && !e[k]) throw new Recusa(400, `${nome}: endereço inválido. Confira o link.`, { campo: k });
    }
    if (e.site && classificarSite(e.site) !== 'site') throw new Recusa(400, 'Este link é de rede social ou página de links, não de site próprio. Use o campo correspondente.', { campo: 'site' });
    if (tem('outro_link')) e.outro_tipo = !e.outro_link ? '' : classificarSite(e.outro_link) === 'site' ? 'Outro link' : classificarSite(e.outro_link);
    if (tem('site') || tem('site_conhecido')) e.site_conhecido = tem('site_conhecido') && !e.site ? Math.max(0, Math.min(2, Math.trunc(Number(d.site_conhecido)) || 0)) : 1;
    if (e.instagram || e.facebook || e.tiktok) e.redes_conhecidas = 1;
    if (tem('nota')) { const n = limpo(d.nota) === '' ? null : Number(limpo(d.nota).replace(',', '.')); if (n != null && !(n >= 1 && n <= 5)) throw new Recusa(400, 'A nota do Google vai de 1 a 5.', { campo: 'nota' }); e.nota = n; }
    if (tem('avaliacoes')) { const n = limpo(d.avaliacoes) === '' ? null : Number(limpo(d.avaliacoes)); if (n != null && !(Number.isInteger(n) && n >= 0 && n < 1e9)) throw new Recusa(400, 'Número de avaliações inválido.', { campo: 'avaliacoes' }); e.avaliacoes = n; }
    if (tem('observacoes')) e.observacoes = String(d.observacoes ?? '').slice(0, 10000);
    if (tem('proximo_contato')) { e.proximo_contato = data(d.proximo_contato); if (limpo(d.proximo_contato) && !e.proximo_contato) throw new Recusa(400, 'Data inválida.', { campo: 'proximo_contato' }); }
    if (tem('favorito')) e.favorito = d.favorito ? 1 : 0;
    if (tem('status')) { if (!STATUS.some((s) => s.id === d.status)) throw new Recusa(400, 'Status desconhecido.', { campo: 'status' }); e.status = d.status; }
    if (tem('segmento_id')) e.segmento_id = segmento(d.segmento_id).id;
    if (tem('qualidade_site')) { const q = d.qualidade_site === '' || d.qualidade_site == null ? null : Number(d.qualidade_site); if (q != null && !(Number.isInteger(q) && q >= 0 && q <= 100)) throw new Recusa(400, 'A qualidade do site vai de 0 a 100.', { campo: 'qualidade_site' }); e.qualidade_site = q; e.analise_site = q == null ? null : { origem: 'manual', quando: agora() }; }
    return e;
  }
  function criar(d, usuario) {
    const e = conferir({ nome: '', ...d }), seg = segmento(d.segmento_id);
    if (!d.forcar) { const igual = indice().achar({ ...e, cid: '', place_id: '' }); if (igual) throw new Recusa(409, `${igual.nome} já está cadastrada${igual.excluido ? ' e está na lixeira' : ''}.`, { existente: igual.id, excluida: !!igual.excluido }); }
    return obter(db.transacao(() => inserir(e, seg.id, usuario)));
  }
  function alterar(id, d, usuario) {
    const atual = existente(id), e = conferir(d);
    if (Object.hasOwn(e, 'qualidade_site') && !(e.site ?? atual.site)) throw new Recusa(400, 'Esta empresa não tem site para analisar.');
    return db.transacao(() => {
      const mudou = Object.entries(e).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(atual[k]));
      if (!mudou.length) return obter(id);
      const novos = Object.fromEntries(mudou.map(([k, v]) => [k, Array.isArray(v) || (k === 'analise_site' && v) ? JSON.stringify(v) : v]));
      if ('site' in novos && !('qualidade_site' in novos)) { novos.qualidade_site = null; novos.analise_site = null; }
      if (novos.status) {
        novos.fechado_em = novos.status === 'fechado' ? diaLocal(agora()) : '';
        registrar(atual.id, 'status', usuario, { de: atual.status, para: novos.status });
      }
      if (novos.segmento_id) registrar(atual.id, 'edicao', usuario, { texto: `Movida para ${segmento(novos.segmento_id).nome}` });
      const editados = mudou.map(([k]) => k).filter((k) => ['nome', 'endereco', 'cidade', 'telefone', 'whatsapp', 'site', 'instagram', 'facebook', 'emails', 'nota', 'avaliacoes', 'qualidade_site'].includes(k));
      if (editados.length) registrar(atual.id, 'edicao', usuario, { texto: 'Dados alterados: ' + editados.map((k) => ({ endereco: 'endereço', site: 'site', emails: 'e-mail', whatsapp: 'WhatsApp', avaliacoes: 'avaliações', qualidade_site: 'qualidade do site', instagram: 'Instagram', facebook: 'Facebook' })[k] || k).join(', ') });
      novos.atualizado = agora();
      db.rodar(`UPDATE empresas SET ${Object.keys(novos).map((k) => k + ' = ?')} WHERE id = ?`, ...Object.values(novos), atual.id);
      recalcular(atual.id);
      return obter(id);
    });
  }
  // Registrar um contato com um lead novo já o leva para "Contatado".
  function contato(id, { tipo, texto }, usuario) {
    const e = existente(id), t = String(texto || '').trim().slice(0, 2000);
    if (tipo !== 'nota' && !TIPOS_CONTATO.some((x) => x.id === tipo)) throw new Recusa(400, 'Escolha o tipo de contato.');
    if (tipo === 'nota' && !t) throw new Recusa(400, 'Escreva a anotação.');
    return db.transacao(() => {
      registrar(e.id, tipo, usuario, { texto: t });
      db.rodar('UPDATE empresas SET atualizado = ? WHERE id = ?', agora(), e.id);
      return tipo !== 'nota' && e.status === 'novo' ? alterar(id, { status: 'contatado' }, usuario) : obter(id);
    });
  }
  function pessoa(id, d) {
    const e = existente(id), nome = limpo(d.nome).slice(0, 120), f = limpo(d.telefone) ? telefone(d.telefone) : null, m = limpo(d.email) ? emails(d.email)[0] : '';
    if (!nome) throw new Recusa(400, 'Informe o nome da pessoa.');
    if (limpo(d.telefone) && !f) throw new Recusa(400, 'Telefone inválido.');
    if (limpo(d.email) && !m) throw new Recusa(400, 'E-mail inválido.');
    db.rodar('INSERT INTO contatos (empresa_id, nome, cargo, telefone, email) VALUES (?, ?, ?, ?, ?)', e.id, nome, limpo(d.cargo).slice(0, 80), f?.texto || '', m || '');
    return obter(id);
  }
  function removerPessoa(id, contatoId) { db.rodar('DELETE FROM contatos WHERE id = ? AND empresa_id = ?', Number(contatoId), existente(id).id); return obter(id); }

  const excluir = (id, usuario) => { const e = existente(id); db.rodar('UPDATE empresas SET excluido = ? WHERE id = ?', agora(), e.id); registrar(e.id, 'edicao', usuario, { texto: 'Enviada para a lixeira' }); };
  const restaurar = (id, usuario) => { const e = cru(id); if (!e?.excluido) throw new Recusa(404, 'Empresa não encontrada na lixeira.'); db.rodar('UPDATE empresas SET excluido = NULL WHERE id = ?', e.id); registrar(e.id, 'edicao', usuario, { texto: 'Restaurada da lixeira' }); };
  const apagar = (id) => { if (!cru(id)?.excluido) throw new Recusa(404, 'Empresa não encontrada na lixeira.'); db.rodar('DELETE FROM empresas WHERE id = ?', Number(id)); };
  const lixeira = () => db.todos('SELECT e.id, e.nome, e.cidade, e.uf, e.excluido, s.nome AS segmento FROM empresas e JOIN segmentos s ON s.id = e.segmento_id WHERE e.excluido IS NOT NULL ORDER BY e.excluido DESC LIMIT 500');

  /* ---------- Duplicadas ---------- */
  // Identificadores do Google decidem primeiro. Se os dois lados têm identificadores diferentes, são unidades diferentes, mesmo com nome ou telefone iguais.
  function indice() {
    const m = { cid: new Map(), place_id: new Map(), nome: new Map(), digitos: new Map() };
    const chaveNome = (e) => (e.nome && e.cidade ? `${norm(e.nome)}|${norm(e.cidade)}|${norm(e.uf)}` : '');
    const por = (mapa, k, e) => { if (k) { const l = mapa.get(k); if (l) l.push(e); else mapa.set(k, [e]); } };
    const incluir = (e) => { por(m.cid, e.cid, e); por(m.place_id, e.place_id, e); por(m.nome, chaveNome(e), e); por(m.digitos, e.digitos, e); };
    for (const e of db.todos('SELECT id, nome, cidade, uf, digitos, cid, place_id, segmento_id, excluido FROM empresas')) incluir(e);
    const compativel = (a, b) => !(a.cid && b.cid && a.cid !== b.cid) && !(a.place_id && b.place_id && a.place_id !== b.place_id);
    return { incluir, achar(e) {
      const exato = (e.cid && m.cid.get(e.cid)?.[0]) || (e.place_id && m.place_id.get(e.place_id)?.[0]);
      if (exato) return exato;
      return [...(m.nome.get(chaveNome(e)) || []), ...((e.digitos && m.digitos.get(e.digitos)) || [])].find((x) => compativel(x, e)) || null;
    } };
  }

  /* ---------- Backup do CRM antigo (status, notas, favoritos e datas por CID) ---------- */
  function restaurarAntigo(o, usuario) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Recusa(400, 'Este arquivo não é um backup do CRM antigo.');
    const chaves = Object.keys(o).filter((k) => /^\d{5,20}$/.test(k) && o[k] && typeof o[k] === 'object' && STATUS_ANTIGO[Number(o[k].s) || 0]);
    if (!chaves.length) throw new Recusa(400, 'Nenhum registro do CRM antigo foi encontrado neste arquivo.');
    let atualizadas = 0; const semEmpresa = [];
    db.transacao(() => {
      for (const cid of chaves) {
        const e = abrir(db.um('SELECT * FROM empresas WHERE cid = ? AND excluido IS NULL', cid)), a = o[cid];
        if (!e) { semEmpresa.push(cid); continue; }
        const [antigo, novo] = STATUS_ANTIGO[Number(a.s) || 0], d = {}, nota = String(a.n || '').trim();
        if (novo !== 'novo' && e.status === 'novo') d.status = novo; // o que já andou neste CRM não volta atrás
        if (a.f && !e.favorito) d.favorito = 1;
        if (data(a.d) && !e.proximo_contato) d.proximo_contato = data(a.d);
        if (nota && !e.observacoes.includes(nota)) d.observacoes = e.observacoes ? `${e.observacoes}\n${nota}` : nota;
        if (!Object.keys(d).length) continue;
        alterar(e.id, d, usuario);
        registrar(e.id, 'importacao', usuario, { texto: `Dados trazidos do CRM antigo (status anterior: ${antigo})` });
        atualizadas++;
      }
    });
    return { encontradas: chaves.length, atualizadas, sem_empresa: semEmpresa.length };
  }

  return { listar, funil, todos, cidades, indicadores, obter, criar, alterar, contato, pessoa, removerPessoa, excluir, restaurar, apagar, lixeira, indice, inserir, diferencas, atualizarDeImportacao, recalcular, recalcularTudo, restaurarAntigo, registrar, existente, cru, segmento, pontuacao, nomeStatus };
}
