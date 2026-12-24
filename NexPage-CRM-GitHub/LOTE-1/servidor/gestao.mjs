/* Segmentos, projetos, propostas, recebimentos, painel e relatórios. Valores em centavos. */
import { Recusa, STATUS, STATUS_PROJETO, EM_NEGOCIACAO, CORES, TIPOS_CONTATO, limpo, slug, url, data } from './regras.mjs';
import { diaLocal, FOI_CONTATO } from './leads.mjs';

const lista = (l) => l.map((x) => `'${x}'`).join(',');
const NEGOCIACAO = lista(EM_NEGOCIACAO);

export function criarGestao({ db, leads, agora }) {
  const hoje = () => diaLocal(agora());
  const dinheiro = (v, nome) => { if (v === '' || v == null) return null; const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1e11) throw new Recusa(400, `${nome}: valor inválido.`); return n; };

  /* ---------- Segmentos ---------- */
  const segmentos = () => db.todos(`SELECT s.*, COUNT(e.id) AS total, COALESCE(SUM(e.site = '' AND e.site_conhecido > 0), 0) AS sem_site, COALESCE(SUM(e.site <> ''), 0) AS com_site, COALESCE(SUM(e.site = '' AND e.site_conhecido = 0), 0) AS site_desconhecido, COALESCE(SUM(e.faixa = 'Alta'), 0) AS alta,
    COALESCE(SUM(e.status <> 'novo'), 0) AS contatadas, COALESCE(SUM(e.status IN (${NEGOCIACAO})), 0) AS negociacao, COALESCE(SUM(e.status = 'fechado'), 0) AS fechados
    FROM segmentos s LEFT JOIN empresas e ON e.segmento_id = s.id AND e.excluido IS NULL GROUP BY s.id ORDER BY s.ordem, s.id`);
  function conferirSegmento(d) {
    const nome = limpo(d.nome).slice(0, 60), icone = String(d.icone || ''), cor = String(d.cor || '');
    if (!nome || !slug(nome)) throw new Recusa(400, 'Informe o nome do segmento.', { campo: 'nome' });
    if (!/^[a-z0-9-]{2,40}$/.test(icone)) throw new Recusa(400, 'Escolha um ícone.');
    if (!CORES.includes(cor)) throw new Recusa(400, 'Escolha uma cor.');
    return { nome, icone, cor, descricao: limpo(d.descricao).slice(0, 200) };
  }
  // O endereço da página não pode coincidir com o de outro segmento.
  function slugLivre(nome, id = 0) { const base = slug(nome); let s = base, n = 2; while (db.um('SELECT 1 FROM segmentos WHERE slug = ? AND id <> ?', s, id)) s = `${base}-${n++}`; return s; }
  const repetido = (nome, id = 0) => { if (db.um('SELECT 1 FROM segmentos WHERE norm(nome) = norm(?) AND id <> ?', nome, id)) throw new Recusa(409, 'Já existe um segmento com este nome.', { campo: 'nome' }); };
  function criarSegmento(d) {
    const s = conferirSegmento(d); repetido(s.nome);
    const id = db.rodar('INSERT INTO segmentos (nome, slug, icone, cor, descricao, ordem, criado) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(ordem), 0) + 1 FROM segmentos), ?)', s.nome, slugLivre(s.nome), s.icone, s.cor, s.descricao, agora()).lastInsertRowid;
    return segmentos().find((x) => x.id === Number(id));
  }
  function alterarSegmento(id, d) {
    const atual = db.um('SELECT * FROM segmentos WHERE id = ?', Number(id)); if (!atual) throw new Recusa(404, 'Segmento não encontrado.');
    const s = conferirSegmento({ ...atual, ...d }); repetido(s.nome, atual.id);
    db.rodar('UPDATE segmentos SET nome = ?, slug = ?, icone = ?, cor = ?, descricao = ? WHERE id = ?', s.nome, s.nome === atual.nome ? atual.slug : slugLivre(s.nome, atual.id), s.icone, s.cor, s.descricao, atual.id);
    return segmentos().find((x) => x.id === atual.id);
  }
  // Um segmento com empresas só sai depois de dizer para onde elas vão.
  function excluirSegmento(id, destino) {
    const s = db.um('SELECT * FROM segmentos WHERE id = ?', Number(id)); if (!s) throw new Recusa(404, 'Segmento não encontrado.');
    return db.transacao(() => {
      const n = db.um('SELECT COUNT(*) AS n FROM empresas WHERE segmento_id = ?', s.id).n;
      if (n) {
        if (!destino || Number(destino) === s.id) throw new Recusa(409, `Este segmento tem ${n} ${n === 1 ? 'empresa' : 'empresas'}, contando a lixeira. Escolha para onde movê-las.`, { empresas: n });
        db.rodar('UPDATE empresas SET segmento_id = ? WHERE segmento_id = ?', leads.segmento(destino).id, s.id);
      }
      db.rodar('DELETE FROM segmentos WHERE id = ?', s.id);
      return { ok: true, movidas: n };
    });
  }

  /* ---------- Projetos e propostas ---------- */
  const PROJETO = `SELECT p.*, r.valor AS proposta, r.status AS proposta_status, e.nome AS empresa, e.site, e.qualidade_site, e.status AS empresa_status, e.foto, e.cidade, e.uf, e.segmento_id, s.nome AS segmento
    FROM projetos p JOIN empresas e ON e.id = p.empresa_id JOIN segmentos s ON s.id = e.segmento_id LEFT JOIN propostas r ON r.projeto_id = p.id WHERE e.excluido IS NULL`;
  function projetos({ q, status, segmento } = {}) {
    const c = [], v = [];
    if (status) { c.push('p.status = ?'); v.push(String(status)); } if (segmento) { c.push('e.segmento_id = ?'); v.push(Number(segmento)); }
    if (limpo(q)) { c.push("instr(norm(p.nome || ' ' || e.nome || ' ' || p.dominio), norm(?)) > 0"); v.push(limpo(q)); }
    return db.todos(`${PROJETO}${c.map((x) => ' AND ' + x).join('')} ORDER BY p.atualizado DESC LIMIT 1000`, ...v);
  }
  const projeto = (id) => { const p = db.um(`${PROJETO} AND p.id = ?`, Number(id)); if (!p) throw new Recusa(404, 'Projeto não encontrado.'); return p; };
  function salvarProjeto(id, d, usuario) {
    const atual = id ? projeto(id) : null, e = leads.existente(atual ? atual.empresa_id : d.empresa_id), pega = (k) => (Object.hasOwn(d, k) ? d[k] : atual?.[k] ?? '');
    const p = { nome: limpo(pega('nome')).slice(0, 160) || `Site ${e.nome}`.slice(0, 160), status: pega('status') || 'nao_iniciado', dominio: limpo(pega('dominio')).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').slice(0, 200), observacoes: String(pega('observacoes')).slice(0, 10000) };
    if (!STATUS_PROJETO.some((s) => s.id === p.status)) throw new Recusa(400, 'Status de projeto desconhecido.');
    if (p.dominio && !/^[^\s.]+(\.[^\s.]+)+$/.test(p.dominio)) throw new Recusa(400, 'Domínio inválido. Use algo como empresa.com.br.', { campo: 'dominio' });
    for (const [k, nome] of [['site_demo', 'Site demonstrativo'], ['apresentacao', 'Link de apresentação'], ['github', 'Repositório GitHub'], ['hospedagem', 'Link de hospedagem']]) { p[k] = url(pega(k)); if (limpo(pega(k)) && !p[k]) throw new Recusa(400, `${nome}: endereço inválido.`, { campo: k }); }
    p.contratado = dinheiro(pega('contratado'), 'Valor contratado'); p.manutencao = dinheiro(pega('manutencao'), 'Mensalidade');
    p.renovacao = data(pega('renovacao')); if (limpo(pega('renovacao')) && !p.renovacao) throw new Recusa(400, 'Data de renovação inválida.', { campo: 'renovacao' });
    const valor = dinheiro(pega('proposta'), 'Valor da proposta');
    let situacao = pega('proposta_status') || 'aberta'; if (!['aberta', 'aceita', 'recusada'].includes(situacao)) throw new Recusa(400, 'Situação da proposta desconhecida.');
    if (p.contratado && situacao === 'aberta') situacao = 'aceita'; // com valor contratado, a proposta deixa de estar em aberto
    return db.transacao(() => {
      const t = agora(), campos = { ...p, atualizado: t }; let pid = atual?.id;
      if (atual) db.rodar(`UPDATE projetos SET ${Object.keys(campos).map((k) => k + ' = ?')} WHERE id = ?`, ...Object.values(campos), pid);
      else { Object.assign(campos, { empresa_id: e.id, criado: t }); pid = Number(db.rodar(`INSERT INTO projetos (${Object.keys(campos)}) VALUES (${Object.keys(campos).map(() => '?')})`, ...Object.values(campos)).lastInsertRowid); }
      if (valor) db.rodar('INSERT INTO propostas (empresa_id, projeto_id, valor, status, criado, atualizado) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (projeto_id) DO UPDATE SET valor = excluded.valor, status = excluded.status, atualizado = excluded.atualizado', e.id, pid, valor, situacao, t, t);
      else db.rodar('DELETE FROM propostas WHERE projeto_id = ?', pid);
      const nomeDe = (s) => STATUS_PROJETO.find((x) => x.id === s).nome;
      if (!atual) leads.registrar(e.id, 'projeto', usuario, { texto: `Projeto criado: ${p.nome} (${nomeDe(p.status)})` });
      else if (atual.status !== p.status) leads.registrar(e.id, 'projeto', usuario, { texto: `${p.nome}: ${nomeDe(atual.status)} → ${nomeDe(p.status)}` });
      if (valor && valor !== atual?.proposta) leads.registrar(e.id, 'proposta', usuario, { texto: `Proposta de R$ ${(valor / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` });
      // Valores do projeto e etapa do funil contam a mesma história. Só avança, nunca volta uma etapa.
      if (p.contratado && !atual?.contratado && e.status !== 'fechado') leads.alterar(e.id, { status: 'fechado' }, usuario);
      else if (valor && valor !== atual?.proposta && situacao === 'aberta' && ['novo', 'contatado', 'aguardando', 'interessado', 'reuniao'].includes(e.status)) leads.alterar(e.id, { status: 'proposta' }, usuario);
      return projeto(pid);
    });
  }
  function excluirProjeto(id, usuario) { const p = projeto(id); db.transacao(() => { db.rodar('DELETE FROM projetos WHERE id = ?', p.id); leads.registrar(p.empresa_id, 'projeto', usuario, { texto: `Projeto excluído: ${p.nome}` }); }); }

  /* ---------- Financeiro ---------- */
  const LANCAMENTO = 'SELECT l.*, e.nome AS empresa, p.nome AS projeto FROM lancamentos l JOIN empresas e ON e.id = l.empresa_id LEFT JOIN projetos p ON p.id = l.projeto_id WHERE e.excluido IS NULL';
  function salvarLancamento(id, d) {
    const atual = id ? db.um('SELECT * FROM lancamentos WHERE id = ?', Number(id)) : null; if (id && !atual) throw new Recusa(404, 'Recebimento não encontrado.');
    const x = { ...atual, ...d }, e = leads.existente(x.empresa_id), valor = dinheiro(x.valor, 'Valor'), venc = data(x.vencimento), pago = data(x.pago_em);
    if (!valor) throw new Recusa(400, 'Informe um valor maior que zero.', { campo: 'valor' });
    if (!venc) throw new Recusa(400, 'Informe a data de vencimento.', { campo: 'vencimento' });
    if (limpo(x.pago_em) && !pago) throw new Recusa(400, 'Data de recebimento inválida.');
    if (pago > hoje()) throw new Recusa(400, 'A data de recebimento não pode estar no futuro.', { campo: 'pago_em' });
    if (!['projeto', 'manutencao', 'outro'].includes(x.tipo)) throw new Recusa(400, 'Escolha o tipo do recebimento.');
    const pid = x.projeto_id ? Number(x.projeto_id) : null; if (pid && projeto(pid).empresa_id !== e.id) throw new Recusa(400, 'O projeto é de outra empresa.');
    const v = [e.id, pid, x.tipo, limpo(x.descricao).slice(0, 200), valor, venc, pago];
    if (atual) db.rodar('UPDATE lancamentos SET empresa_id = ?, projeto_id = ?, tipo = ?, descricao = ?, valor = ?, vencimento = ?, pago_em = ? WHERE id = ?', ...v, atual.id);
    else db.rodar('INSERT INTO lancamentos (empresa_id, projeto_id, tipo, descricao, valor, vencimento, pago_em, criado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...v, agora());
    return { ok: true };
  }
  function excluirLancamento(id) { if (!db.rodar('DELETE FROM lancamentos WHERE id = ?', Number(id)).changes) throw new Recusa(404, 'Recebimento não encontrado.'); return { ok: true }; }
  const doSegmento = (seg) => (seg ? ' AND e.segmento_id = ?' : ''), valores = (seg) => (seg ? [Number(seg)] : []);
  function receitas(seg, de = '', ate = '9999') {
    const s = doSegmento(seg), v = valores(seg);
    return {
      estimada: db.um(`SELECT COALESCE(SUM(r.valor), 0) AS n FROM propostas r JOIN empresas e ON e.id = r.empresa_id WHERE e.excluido IS NULL AND r.status = 'aberta' AND e.status <> 'sem_interesse'${s}`, ...v).n,
      contratada: db.um(`SELECT COALESCE(SUM(p.contratado), 0) AS n FROM projetos p JOIN empresas e ON e.id = p.empresa_id WHERE e.excluido IS NULL${s}`, ...v).n,
      realizada: db.um(`SELECT COALESCE(SUM(l.valor), 0) AS n FROM lancamentos l JOIN empresas e ON e.id = l.empresa_id WHERE e.excluido IS NULL AND l.pago_em <> '' AND l.pago_em BETWEEN ? AND ?${s}`, de, ate, ...v).n
    };
  }
  function receitaMensal(seg) {
    const meses = [], d = new Date(hoje().slice(0, 7) + '-15T12:00:00');
    for (let i = 11; i >= 0; i--) { const m = new Date(d); m.setMonth(d.getMonth() - i); meses.push(diaLocal(m).slice(0, 7)); }
    const porMes = Object.fromEntries(db.todos(`SELECT substr(l.pago_em, 1, 7) AS m, SUM(l.valor) AS n FROM lancamentos l JOIN empresas e ON e.id = l.empresa_id WHERE e.excluido IS NULL AND l.pago_em <> ''${doSegmento(seg)} GROUP BY m`, ...valores(seg)).map((x) => [x.m, x.n]));
    return meses.map((m) => ({ mes: m, valor: porMes[m] || 0 }));
  }
  function financeiro() {
    const h = hoje();
    const ate = diaLocal(agora() + 60 * 864e5);
    return {
      ...receitas(),
      a_receber: db.um("SELECT COALESCE(SUM(l.valor), 0) AS n FROM lancamentos l JOIN empresas e ON e.id = l.empresa_id WHERE e.excluido IS NULL AND l.pago_em = ''").n,
      atrasado: db.um("SELECT COALESCE(SUM(l.valor), 0) AS n FROM lancamentos l JOIN empresas e ON e.id = l.empresa_id WHERE e.excluido IS NULL AND l.pago_em = '' AND l.vencimento < ?", h).n,
      mensal: db.um("SELECT COALESCE(SUM(p.manutencao), 0) AS n FROM projetos p JOIN empresas e ON e.id = p.empresa_id WHERE e.excluido IS NULL AND p.status IN ('publicado', 'manutencao')").n,
      serie: receitaMensal(),
      lancamentos: db.todos(`${LANCAMENTO} ORDER BY l.pago_em <> '', CASE WHEN l.pago_em = '' THEN l.vencimento END, l.pago_em DESC LIMIT 1000`),
      renovacoes: db.todos(`${PROJETO} AND p.renovacao <> '' AND p.renovacao <= ? ORDER BY p.renovacao LIMIT 100`, ate),
      propostas: db.todos(`${PROJETO} AND r.status = 'aberta' AND e.status <> 'sem_interesse' ORDER BY r.valor DESC LIMIT 200`), hoje: h
    };
  }

  /* ---------- Painel e relatórios ---------- */
  const situacao = (seg) => db.um(`SELECT COUNT(*) AS total, COALESCE(SUM(e.site = '' AND e.site_conhecido > 0), 0) AS sem_site, COALESCE(SUM(e.site <> ''), 0) AS com_site, COALESCE(SUM(e.site = '' AND e.site_conhecido = 0), 0) AS site_desconhecido, COALESCE(SUM(e.faixa = 'Alta'), 0) AS alta, COALESCE(SUM(e.faixa = 'Média'), 0) AS media, COALESCE(SUM(e.faixa = 'Baixa'), 0) AS baixa,
    COALESCE(SUM(e.status <> 'novo'), 0) AS contatadas, COALESCE(SUM(e.status IN (${NEGOCIACAO})), 0) AS negociacao, COALESCE(SUM(e.status = 'fechado'), 0) AS fechados FROM empresas e WHERE e.excluido IS NULL${doSegmento(seg)}`, ...valores(seg));
  // Agrupa por dia, semana ou mês conforme o tamanho do período. Cada empresa conta uma vez por intervalo.
  function evolucao(de, ate, seg) {
    const s = doSegmento(seg), v = valores(seg), dias = Math.round((Date.parse(ate) - Date.parse(de)) / 864e5) + 1, passo = dias <= 31 ? 'dia' : dias <= 182 ? 'semana' : 'mes';
    const inicio = (dia) => { if (passo === 'dia') return dia; if (passo === 'mes') return dia.slice(0, 7) + '-01'; const d = new Date(dia + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
    const pontos = new Map(); for (let t = Date.parse(de); t <= Date.parse(ate); t += 864e5) { const k = inicio(new Date(t).toISOString().slice(0, 10)); if (!pontos.has(k)) pontos.set(k, { inicio: k, fim: k, contatos: new Set(), fechados: 0, novos: 0 }); pontos.get(k).fim = new Date(t).toISOString().slice(0, 10); }
    for (const a of db.todos(`SELECT DISTINCT a.dia, a.empresa_id AS id FROM atividades a JOIN empresas e ON e.id = a.empresa_id WHERE e.excluido IS NULL AND ${FOI_CONTATO} AND a.dia BETWEEN ? AND ?${s}`, de, ate, ...v)) pontos.get(inicio(a.dia))?.contatos.add(a.id);
    for (const f of db.todos(`SELECT e.fechado_em AS dia, COUNT(*) AS n FROM empresas e WHERE e.excluido IS NULL AND e.status = 'fechado' AND e.fechado_em BETWEEN ? AND ?${s} GROUP BY dia`, de, ate, ...v)) { const p = pontos.get(inicio(f.dia)); if (p) p.fechados += f.n; }
    const doDia = "strftime('%Y-%m-%d', e.criado / 1000, 'unixepoch', 'localtime')";
    let base = db.um(`SELECT COUNT(*) AS n FROM empresas e WHERE e.excluido IS NULL AND e.criado < ?${s}`, new Date(de + 'T00:00:00').getTime(), ...v).n;
    for (const n of db.todos(`SELECT ${doDia} AS dia, COUNT(*) AS n FROM empresas e WHERE e.excluido IS NULL AND e.criado >= ?${s} GROUP BY dia`, new Date(de + 'T00:00:00').getTime(), ...v)) { const p = pontos.get(inicio(n.dia)); if (p && n.dia <= ate) p.novos += n.n; }
    // O intervalo começa dentro do período escolhido, mesmo quando a semana ou o mês começou antes.
    return { passo, pontos: [...pontos.values()].map((p) => ({ ...p, de: p.inicio < de ? de : p.inicio, contatos: p.contatos.size, total: (base += p.novos) })) };
  }
  const etapas = (seg) => { const n = Object.fromEntries(db.todos(`SELECT e.status AS s, COUNT(*) AS n FROM empresas e WHERE e.excluido IS NULL${doSegmento(seg)} GROUP BY e.status`, ...valores(seg)).map((x) => [x.s, x.n])); return STATUS.map((x) => ({ id: x.id, nome: x.nome, total: n[x.id] || 0 })); };
  function painel({ segmento, dias } = {}) {
    const n = [7, 30, 90, 365].includes(Number(dias)) ? Number(dias) : 30, s = doSegmento(segmento), v = valores(segmento), segs = segmentos();
    return {
      dias: n, situacao: situacao(segmento), segmentos_total: segs.length, receita: receitas(segmento), etapas: etapas(segmento), evolucao: evolucao(diaLocal(agora() - (n - 1) * 864e5), hoje(), segmento),
      receita_mensal: receitaMensal(segmento),
      segmentos: segs.map(({ id, nome, slug: sl, total, alta, sem_site, contatadas, negociacao, fechados }) => ({ id, nome, slug: sl, total, alta, sem_site, contatadas, negociacao, fechados })),
      proximos: db.todos(`SELECT e.id, e.nome, e.cidade, e.uf, e.foto, e.status, e.proximo_contato FROM empresas e WHERE e.excluido IS NULL AND e.proximo_contato <> '' AND e.proximo_contato <= ? AND e.status NOT IN ('fechado', 'sem_interesse')${s} ORDER BY e.proximo_contato LIMIT 8`, diaLocal(agora() + 7 * 864e5), ...v),
      recentes: db.todos(`SELECT a.id, a.tipo, a.texto, a.de, a.para, a.usuario, a.quando, a.empresa_id, e.nome AS empresa FROM atividades a JOIN empresas e ON e.id = a.empresa_id WHERE e.excluido IS NULL AND a.tipo <> 'criacao'${s} ORDER BY a.quando DESC, a.id DESC LIMIT 8`, ...v), hoje: hoje()
    };
  }
  function relatorio({ de, ate, segmento } = {}) {
    ate = data(ate) || hoje(); de = data(de) || diaLocal(agora() - 29 * 864e5);
    if (de > ate) throw new Recusa(400, 'A data inicial precisa ser anterior à final.');
    if (Date.parse(ate) - Date.parse(de) > 3700 * 864e5) throw new Recusa(400, 'O período máximo é de dez anos.');
    const s = doSegmento(segmento), v = valores(segmento), um = (sql, ...x) => db.um(sql, ...x).n;
    const ini = new Date(de + 'T00:00:00').getTime(), fim = new Date(ate + 'T23:59:59.999').getTime(), a = 'FROM atividades a JOIN empresas e ON e.id = a.empresa_id WHERE e.excluido IS NULL AND a.dia BETWEEN ? AND ?';
    return {
      de, ate, etapas: etapas(segmento), evolucao: evolucao(de, ate, segmento), situacao: situacao(segmento),
      periodo: {
        cadastradas: um(`SELECT COUNT(*) AS n FROM empresas e WHERE e.excluido IS NULL AND e.criado BETWEEN ? AND ?${s}`, ini, fim, ...v),
        contatadas: um(`SELECT COUNT(DISTINCT a.empresa_id) AS n ${a} AND ${FOI_CONTATO}${s}`, de, ate, ...v),
        reunioes: um(`SELECT COUNT(DISTINCT a.empresa_id) AS n ${a} AND (a.tipo = 'reuniao' OR (a.tipo = 'status' AND a.para = 'reuniao'))${s}`, de, ate, ...v),
        propostas: um(`SELECT COUNT(DISTINCT a.empresa_id) AS n ${a} AND (a.tipo = 'proposta' OR (a.tipo = 'status' AND a.para = 'proposta'))${s}`, de, ate, ...v),
        fechados: um(`SELECT COUNT(*) AS n FROM empresas e WHERE e.excluido IS NULL AND e.status = 'fechado' AND e.fechado_em BETWEEN ? AND ?${s}`, de, ate, ...v), recebido: receitas(segmento, de, ate).realizada
      },
      segmentos: db.todos(`SELECT s.nome, s.slug, COUNT(e.id) AS leads, COALESCE(SUM(e.faixa = 'Alta'), 0) AS alta, COALESCE(SUM(e.status <> 'novo'), 0) AS contatadas, COALESCE(SUM(e.status IN (${NEGOCIACAO})), 0) AS negociacao, COALESCE(SUM(e.status = 'fechado'), 0) AS fechados,
        COALESCE((SELECT SUM(p.contratado) FROM projetos p JOIN empresas x ON x.id = p.empresa_id WHERE x.segmento_id = s.id AND x.excluido IS NULL), 0) AS contratado
        FROM segmentos s LEFT JOIN empresas e ON e.segmento_id = s.id AND e.excluido IS NULL ${segmento ? 'WHERE s.id = ?' : ''} GROUP BY s.id ORDER BY s.ordem, s.id`, ...v),
      canais: TIPOS_CONTATO.map((t) => ({ nome: t.nome, total: um(`SELECT COUNT(*) AS n ${a} AND a.tipo = ?${s}`, de, ate, t.id, ...v) })),
      cidades: db.todos(`SELECT e.cidade, e.uf, COUNT(*) AS leads, SUM(e.faixa = 'Alta') AS alta, SUM(e.status <> 'novo') AS contatadas, SUM(e.status = 'fechado') AS fechados FROM empresas e WHERE e.excluido IS NULL AND e.cidade <> ''${s} GROUP BY e.uf, e.cidade ORDER BY leads DESC, e.cidade LIMIT 15`, ...v),
      equipe: db.todos(`SELECT a.usuario, SUM(${FOI_CONTATO}) AS contatos, SUM(a.tipo = 'status' AND a.para = 'fechado') AS fechamentos ${a}${s} GROUP BY a.usuario HAVING contatos + fechamentos > 0 ORDER BY contatos DESC`, de, ate, ...v)
    };
  }
  function buscar(q) {
    const t = limpo(q); if (t.length < 2) return { leads: [], segmentos: [], projetos: [] };
    const nomes = Object.fromEntries(db.todos('SELECT id, nome FROM segmentos').map((s) => [s.id, s.nome]));
    return { leads: leads.listar({ q: t, por: 8 }).itens.map((l) => ({ id: l.id, nome: l.nome, cidade: l.cidade, uf: l.uf, foto: l.foto, segmento: nomes[l.segmento_id] })),
      segmentos: db.todos('SELECT nome, slug, icone FROM segmentos WHERE instr(norm(nome), norm(?)) > 0 ORDER BY ordem LIMIT 5', t), projetos: projetos({ q: t }).slice(0, 5).map(({ id, nome, empresa }) => ({ id, nome, empresa })) };
  }
  return { segmentos, criarSegmento, alterarSegmento, excluirSegmento, projetos, projeto, salvarProjeto, excluirProjeto, salvarLancamento, excluirLancamento, financeiro, painel, relatorio, buscar };
}
