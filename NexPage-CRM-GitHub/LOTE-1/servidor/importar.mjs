/*
  Importação de um ou vários arquivos: ler, analisar, confirmar e gravar, com andamento real e possibilidade de desfazer.
  Também traz os registros do CRM original.
*/
import crypto from 'node:crypto';
import fs from 'node:fs';
import { Recusa, CAMPOS, mapear, reconhecer, deLinha, pontuar } from './regras.mjs';
import { lerArquivo } from './planilha.mjs';
import { criarClassificador } from './categorias.mjs';

const VALIDADE = 60 * 60000, MAX_ABERTOS = 60, MAX_TOTAL = 60000, LOTE = 200, MODOS = ['completar', 'atualizar', 'ignorar'];
const pausa = () => new Promise(setImmediate);

export function criarImportacao({ db, leads, gestao, copias, agora }) {
  const abertos = new Map(); // os arquivos ficam só na memória até a gravação ou o prazo vencer
  const faxina = () => { for (const [k, a] of abertos) if (a.ate < agora()) abertos.delete(k); while (abertos.size > MAX_ABERTOS) abertos.delete(abertos.keys().next().value); };
  const pegar = (id, dono) => { faxina(); const a = abertos.get(String(id)); if (!a || a.dono !== dono) throw new Recusa(410, 'A leitura do arquivo expirou. Envie-o de novo.'); a.ate = agora() + VALIDADE; return a; };

  function ler(arquivo, bytes, dono) {
    const r = lerArquivo(arquivo, bytes);
    if (r.antigo) return { antigo: true, registros: Object.keys(r.antigo).length };
    const id = crypto.randomBytes(12).toString('hex'), a = { ...r, arquivo: String(arquivo).slice(0, 200), dono, ate: agora() + VALIDADE };
    abertos.set(id, a); faxina();
    return { id, arquivo: a.arquivo, formato: a.formato, folhas: a.folhas.map((f, i) => {
      const exemplos = Object.fromEntries(f.colunas.map((c) => [c, String(f.linhas.find((l) => String(l[c] ?? '').trim())?.[c] ?? '').slice(0, 80)]));
      return { indice: i, nome: f.nome, linhas: f.linhas.length, colunas: f.colunas, exemplos, ...reconhecer(f.colunas, f.linhas) };
    }) };
  }
  const soltar = (ids, dono) => { for (const id of ids || []) if (abertos.get(String(id))?.dono === dono) abertos.delete(String(id)); return { ok: true }; };

  function conferirMapa(folha, mapa) {
    const m = {};
    for (const c of CAMPOS) if (mapa?.[c.id]) { if (!folha.colunas.includes(mapa[c.id])) throw new Recusa(400, `A coluna "${String(mapa[c.id]).slice(0, 60)}" não existe no arquivo.`); m[c.id] = mapa[c.id]; }
    if (!m.nome) throw new Recusa(400, `Indique qual coluna de ${folha.nome} tem o nome da empresa.`);
    return m;
  }
  // Cada fonte é uma planilha de um dos arquivos enviados.
  function conferirFontes(fontes, dono) {
    if (!Array.isArray(fontes) || !fontes.length) throw new Recusa(400, 'Envie pelo menos um arquivo.');
    const vistas = new Set(), l = fontes.slice(0, 100).map(({ id, folha = 0, mapa }) => {
      const a = pegar(id, dono), f = a.folhas[Number(folha)], k = `${id}/${folha}`; if (!f || vistas.has(k)) throw new Recusa(400, 'Planilha não encontrada no arquivo.'); vistas.add(k);
      return { id: String(id), arquivo: a.arquivo, folha: f, varias: a.folhas.length > 1, mapa: conferirMapa(f, mapa) };
    });
    if (l.reduce((n, x) => n + x.folha.linhas.length, 0) > MAX_TOTAL) throw new Recusa(400, `O limite é de ${MAX_TOTAL.toLocaleString('pt-BR')} linhas por vez. Importe os arquivos em partes.`);
    return l;
  }

  /* ---------- As quatro etapas da análise ---------- */
  const interpretar = (fonte, i) => { const original = fonte.folha.linhas[i], { empresa, avisos } = deLinha(original, fonte.mapa); return { fonte, linha: (fonte.folha.primeira || 1) + i, empresa, avisos, original }; };
  const nomes = () => Object.fromEntries(db.todos('SELECT id, nome FROM segmentos').map((s) => [s.id, s.nome]));
  // Decide o que acontece com a linha: nova, já cadastrada, repetida no próprio envio, na lixeira ou inválida.
  function destinar(x, indice, nome) {
    const e = x.empresa; if (!e.nome) { x.destino = 'invalida'; x.motivo = 'Sem nome da empresa'; return; }
    const igual = indice.achar(e), onde = (o) => (o.fonte === x.fonte.arquivo ? `linha ${o.linha}` : `${o.fonte}, linha ${o.linha}`);
    if (!igual) { indice.incluir({ ...e, id: -1, visto: { fonte: x.fonte.arquivo, linha: x.linha } }); x.destino = 'nova'; }
    else if (igual.excluido) { x.destino = 'lixeira'; x.motivo = 'Está na lixeira'; }
    else if (igual.visto) { x.destino = 'repetida'; x.motivo = `Repetida (${onde(igual.visto)})`; }
    else { igual.visto = { fonte: x.fonte.arquivo, linha: x.linha }; x.destino = 'existente'; x.existente = igual.id; x.motivo = `Já cadastrada em ${nome[igual.segmento_id]}`; }
  }
  async function emLotes(l, etapa, avisar, fazer) {
    avisar({ etapa, feitos: 0, total: l.length });
    for (let i = 0; i < l.length; i++) { fazer(l[i], i); if ((i + 1) % LOTE === 0 && i + 1 < l.length) { avisar({ etapa, feitos: i + 1, total: l.length }); await pausa(); } }
    avisar({ etapa, feitos: l.length, total: l.length }); await pausa();
  }
  async function processar(fontes, { segmento_id, existentes }, avisar) {
    const posicoes = fontes.flatMap((f) => f.folha.linhas.map((_, i) => [f, i])), l = [], modo = MODOS.includes(existentes) ? existentes : 'completar';
    await emLotes(posicoes, 'empresas', avisar, ([f, i]) => l.push(interpretar(f, i)));
    const classificar = criarClassificador(gestao.segmentos());
    await emLotes(l, 'segmentos', avisar, (x) => { if (x.empresa.nome) x.classe = classificar(x.empresa, `${x.fonte.arquivo.replace(/\.\w+$/, '')} ${x.fonte.varias ? x.fonte.folha.nome : ''}`); });
    const indice = leads.indice(), nome = nomes();
    await emLotes(l, 'duplicados', avisar, (x) => destinar(x, indice, nome));
    const config = leads.pontuacao();
    await emLotes(l, 'oportunidades', avisar, (x) => {
      if (x.destino === 'nova') x.nota = pontuar(x.empresa, config);
      else if (x.destino === 'existente') { const atual = leads.cru(x.existente); x.muda = modo !== 'ignorar' && Object.keys(leads.diferencas(atual, x.empresa, modo)).length > 0; }
    });
    if (!segmento_id) agrupar(l);
    return { l, modo };
  }
  // Junta as novas por destino sugerido. Só o que é seguro segue sem perguntar.
  function agrupar(l) {
    const novas = l.filter((x) => x.destino === 'nova'), tamanho = new Map();
    for (const x of novas) if (x.classe.novo) tamanho.set(x.classe.chave, (tamanho.get(x.classe.chave) || 0) + 1);
    const cabem = new Set([...tamanho].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([k]) => k));
    for (const x of novas) { const c = x.classe; x.grupo = c.segmento ? `${c.chave}:${c.confianca}` : c.novo && cabem.has(c.chave) ? c.chave : 'x'; }
  }
  function resumir({ l, modo }, segmento_id) {
    const contagem = { nova: 0, existente: 0, repetida: 0, lixeira: 0, invalida: 0, com_avisos: 0, atualizar: 0, sem_site: 0 }, faixas = { Alta: 0, Média: 0, Baixa: 0 }, grupos = new Map(), outros = new Map();
    for (const x of l) {
      contagem[x.destino]++; if (x.avisos.length) contagem.com_avisos++; if (x.muda) contagem.atualizar++;
      if (x.destino !== 'nova') continue;
      faixas[x.nota.faixa]++; if (!x.empresa.site) contagem.sem_site++;
      if (segmento_id) { const s = x.classe.segmento; if (s && s.id !== Number(segmento_id) && x.classe.confianca === 'certa') outros.set(s.nome, (outros.get(s.nome) || 0) + 1); continue; }
      const c = x.classe, g = grupos.get(x.grupo) || { chave: x.grupo, segmento_id: x.grupo === 'x' ? null : c.segmento?.id ?? null, novo: x.grupo === 'x' ? null : c.novo || null, confianca: x.grupo === 'x' || !c.segmento ? 'nenhuma' : c.confianca, total: 0, cats: new Map(), exemplos: [] };
      g.total++; for (const k of x.empresa.categorias.slice(0, 1)) g.cats.set(k, (g.cats.get(k) || 0) + 1); if (g.exemplos.length < 4) g.exemplos.push(x.empresa.nome); grupos.set(x.grupo, g);
    }
    // A amostra mostra primeiro o que pede atenção.
    const peso = (x) => (x.destino === 'invalida' ? 0 : x.avisos.length ? 1 : x.destino !== 'nova' ? 2 : 3), nome = nomes(), ordem = { certa: 0, duvida: 1, nenhuma: 2 };
    const amostra = [...l].sort((a, b) => peso(a) - peso(b)).slice(0, 100).map(({ fonte, linha, empresa: e, avisos, destino, motivo, muda, nota, classe, grupo }) => ({ arquivo: fonte.arquivo, linha, destino, motivo, muda, avisos, grupo, faixa: nota?.faixa, pontos: nota?.pontos,
      segmento: destino !== 'nova' ? null : segmento_id ? nome[segmento_id] : classe.segmento?.nome || classe.novo?.nome || null, nome: e.nome, cidade: e.cidade, uf: e.uf, telefone: e.telefone, site: e.site, site_conhecido: e.site_conhecido, instagram: e.instagram, facebook: e.facebook, nota: e.nota, avaliacoes: e.avaliacoes }));
    return { total: l.length, contagem, faixas, existentes: modo, amostra, outros: [...outros].map(([nome, total]) => ({ nome, total })),
      grupos: [...grupos.values()].sort((a, b) => ordem[a.confianca] - ordem[b.confianca] || (a.chave === 'x') - (b.chave === 'x') || b.total - a.total).map(({ cats, ...g }) => ({ ...g, categorias: [...cats].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c]) => c) })) };
  }
  function analisar(pedido, usuario) {
    const fontes = conferirFontes(pedido.fontes, usuario.id), seg = pedido.segmento_id ? leads.segmento(pedido.segmento_id) : null;
    return { fluxo: async (avisar) => resumir(await processar(fontes, { ...pedido, segmento_id: seg?.id }, avisar), seg?.id) };
  }

  /* ---------- Gravação ---------- */
  function gravar(pedido, usuario) {
    const fontes = conferirFontes(pedido.fontes, usuario.id), seg = pedido.segmento_id ? leads.segmento(pedido.segmento_id) : null, destinos = pedido.destinos || {};
    for (const d of Object.values(destinos)) { if (d?.criar && usuario.papel !== 'admin') throw new Recusa(403, 'Só um administrador pode criar segmentos. Escolha um segmento existente.'); if (d?.segmento_id) leads.segmento(d.segmento_id); }
    return { altera: true, fluxo: async (avisar) => {
      const p = await processar(fontes, { ...pedido, segmento_id: seg?.id }, avisar);
      // O destino vem do que a pessoa confirmou. Sem confirmação, só o grupo de classificação segura tem destino.
      const faltam = new Set();
      if (!seg) for (const x of p.l) if (x.destino === 'nova') { const d = destinos[x.grupo]; if (d?.ignorar || d?.segmento_id || d?.criar) x.para = d; else if (x.classe.segmento && x.classe.confianca === 'certa' && x.grupo !== 'x') x.para = { segmento_id: x.classe.segmento.id }; else faltam.add(x.grupo); }
      if (faltam.size) throw new Recusa(409, 'Há empresas sem segmento confirmado. Confira a distribuição antes de importar.');
      await db.livre(); copias.criar('antes-de-importar');
      const arquivos = [...new Set(fontes.map((f) => f.arquivo))], r = await db.transacaoLonga(() => aplicar(p, seg, usuario, arquivos, avisar));
      for (const f of fontes) abertos.delete(f.id);
      return r;
    } };
  }
  async function aplicar({ l, modo }, seg, usuario, arquivos, avisar) {
    const config = leads.pontuacao(), r = { novas: 0, atualizadas: 0, sem_mudanca: 0, ignoradas: 0 }, porSeg = new Map(), criados = [], total = l.length;
    const nome = arquivos[0] + (arquivos.length > 1 ? ` e mais ${arquivos.length - 1}` : ''), imp = Number(db.rodar('INSERT INTO importacoes (arquivo, segmento, novas, atualizadas, ignoradas, usuario, quando) VALUES (?, ?, 0, 0, 0, ?, ?)', nome.slice(0, 250), '', usuario.nome, agora()).lastInsertRowid);
    const destino = (d) => {
      if (d.segmento_id) return leads.segmento(d.segmento_id);
      const n = String(d.criar.nome || ''), ja = gestao.segmentos().find((s) => s.nome.toLowerCase() === n.trim().toLowerCase()); if (ja) return ja;
      const s = gestao.criarSegmento({ nome: n, icone: d.criar.icone || 'store', cor: d.criar.cor || 'azul' }); criados.push(s.id); return s;
    }, vistos = new Map(), resolver = (d) => { if (!vistos.has(d)) vistos.set(d, destino(d)); return vistos.get(d); };
    const item = (empresa, acao, antes, depois) => db.rodar('INSERT INTO importacao_itens (importacao_id, empresa_id, acao, antes, depois) VALUES (?, ?, ?, ?, ?)', imp, empresa, acao, antes && JSON.stringify(antes), depois && JSON.stringify(depois));
    for (let i = 0; i < l.length; i++) {
      const x = l[i], origem = `Importação de ${x.fonte.arquivo}`;
      if (x.destino === 'nova' && !x.para?.ignorar) {
        const s = seg || resolver(x.para), id = leads.inserir(x.empresa, s.id, usuario.nome, { original: x.original, origem }, config), e = x.empresa;
        item(id, 'nova', null, { status: e.status || 'novo', observacoes: e.observacoes || '', proximo_contato: e.proximo_contato || '' });
        r.novas++; const n = porSeg.get(s.id) || { id: s.id, slug: s.slug, nome: s.nome, novas: 0, criado: criados.includes(s.id) }; n.novas++; porSeg.set(s.id, n);
      } else if (x.destino === 'existente' && modo !== 'ignorar') {
        const m = leads.atualizarDeImportacao(leads.cru(x.existente), x.empresa, usuario.nome, { original: x.original, origem, modo }, config);
        if (m) { item(x.existente, 'atualizada', m.antes, m.depois); r.atualizadas++; } else r.sem_mudanca++;
      } else r.ignoradas++;
      if ((i + 1) % LOTE === 0) { avisar({ etapa: 'gravando', feitos: i + 1, total }); await pausa(); }
    }
    const segs = [...porSeg.values()].sort((a, b) => b.novas - a.novas), texto = seg ? seg.nome : segs.map((s) => s.nome).slice(0, 3).join(', ') + (segs.length > 3 ? ` e mais ${segs.length - 3}` : '') || 'Só atualizações';
    db.rodar('UPDATE importacoes SET segmento = ?, novas = ?, atualizadas = ?, ignoradas = ?, detalhes = ? WHERE id = ?', texto, r.novas, r.atualizadas, r.ignoradas + r.sem_mudanca, JSON.stringify({ arquivos, segmentos: segs, criados, sem_mudanca: r.sem_mudanca, usuario_id: usuario.id }), imp);
    avisar({ etapa: 'gravando', feitos: total, total });
    return { id: imp, ...r, segmentos: segs };
  }

  /* ---------- Histórico e desfazer ---------- */
  const ler_ = (t) => { try { return JSON.parse(t) || {}; } catch { return {}; } };
  const historico = (usuario) => db.todos('SELECT i.*, EXISTS (SELECT 1 FROM importacao_itens x WHERE x.importacao_id = i.id) AS tem_itens FROM importacoes i ORDER BY i.id DESC LIMIT 100').map(({ detalhes, tem_itens, ...i }) => {
    const d = ler_(detalhes); return { ...i, arquivos: d.arquivos || [i.arquivo], segmentos: d.segmentos || [], desfeito: d.desfeito || null, pode_desfazer: !!tem_itens && !i.desfeita && (usuario.papel === 'admin' || (usuario.papel === 'comercial' && d.usuario_id === usuario.id)) };
  });
  /*
    Tira o que a importação colocou e devolve o valor anterior ao que ela mudou. Fica como está tudo o que recebeu trabalho depois:
    empresa nova com contato, status, nota, favorito, edição ou projeto, e campo que alguém alterou de novo.
  */
  function desfazer(id, usuario) {
    const imp = db.um('SELECT * FROM importacoes WHERE id = ?', Number(id)); if (!imp) throw new Recusa(404, 'Importação não encontrada.');
    if (imp.desfeita) throw new Recusa(409, 'Esta importação já foi desfeita.');
    const d = ler_(imp.detalhes), itens = db.todos('SELECT * FROM importacao_itens WHERE importacao_id = ? ORDER BY id', imp.id);
    if (!itens.length) throw new Recusa(409, 'Esta importação não alterou registros ou foi feita antes de existir a opção de desfazer.');
    if (usuario.papel !== 'admin' && d.usuario_id !== usuario.id) throw new Recusa(403, 'Só quem importou ou um administrador pode desfazer.');
    copias.criar('antes-de-desfazer');
    const r = { removidas: 0, restauradas: 0, mantidas: 0 }, config = leads.pontuacao();
    db.transacao(() => {
      for (const x of itens) {
        const e = leads.cru(x.empresa_id), depois = ler_(x.depois);
        if (x.acao === 'nova') {
          const trabalhada = e.favorito || ['status', 'observacoes', 'proximo_contato'].some((k) => e[k] !== depois[k])
            || db.um("SELECT 1 FROM atividades WHERE empresa_id = ? AND tipo NOT IN ('criacao', 'importacao') LIMIT 1", e.id) || db.um('SELECT 1 FROM contatos WHERE empresa_id = ? UNION ALL SELECT 1 FROM projetos WHERE empresa_id = ? UNION ALL SELECT 1 FROM lancamentos WHERE empresa_id = ? LIMIT 1', e.id, e.id, e.id)
            || db.um('SELECT 1 FROM importacao_itens i JOIN importacoes m ON m.id = i.importacao_id WHERE i.empresa_id = ? AND i.importacao_id <> ? AND m.desfeita IS NULL LIMIT 1', e.id, imp.id);
          if (trabalhada) { r.mantidas++; continue; }
          db.rodar('DELETE FROM empresas WHERE id = ?', e.id); r.removidas++;
        } else {
          const cru = db.um('SELECT * FROM empresas WHERE id = ?', x.empresa_id), volta = Object.fromEntries(Object.entries(ler_(x.antes)).filter(([k]) => cru[k] === depois[k]));
          if (volta.cid && db.um('SELECT 1 FROM empresas WHERE cid = ? AND id <> ?', volta.cid, cru.id)) delete volta.cid;
          const k = Object.keys(volta); if (!k.length) { r.mantidas++; continue; }
          db.rodar(`UPDATE empresas SET ${k.map((c) => c + ' = ?')}, atualizado = ? WHERE id = ?`, ...Object.values(volta), agora(), cru.id);
          leads.registrar(cru.id, 'importacao', usuario.nome, { texto: `Importação de ${imp.arquivo} desfeita: dados anteriores de volta` }); leads.recalcular(cru.id, config); r.restauradas++;
        }
      }
      // Um segmento criado pela importação só sai se ficou vazio, contando a lixeira.
      for (const s of d.criados || []) if (!db.um('SELECT 1 FROM empresas WHERE segmento_id = ? LIMIT 1', s)) db.rodar('DELETE FROM segmentos WHERE id = ?', s);
      db.rodar('UPDATE importacoes SET desfeita = ?, detalhes = ? WHERE id = ?', agora(), JSON.stringify({ ...d, desfeito: { ...r, por: usuario.nome } }), imp.id);
    });
    return r;
  }

  /* Registros embutidos no index.html original. Roda uma única vez, com o banco ainda sem empresas. */
  function migrarOriginal(html) {
    if (db.um("SELECT 1 FROM config WHERE chave = 'migracao'") || db.um('SELECT 1 FROM empresas LIMIT 1') || !fs.existsSync(html)) return null;
    const trecho = fs.readFileSync(html, 'utf8').split(/\r?\n/).find((l) => l.startsWith('const RAW=['));
    if (!trecho) return null;
    const linhas = JSON.parse(trecho.slice('const RAW='.length).replace(/;\s*$/, '')), mapa = mapear([...new Set(linhas.flatMap(Object.keys))]), config = leads.pontuacao();
    const seg = db.um('SELECT * FROM segmentos ORDER BY ordem, id LIMIT 1'), arquivo = 'index.html (CRM original)';
    return db.transacao(() => {
      // Cada registro original entra, mesmo que pareça repetido: a migração não pode perder nada.
      for (const linha of linhas) { const { empresa } = deLinha(linha, mapa); empresa.nome ||= 'Sem nome'; leads.inserir(empresa, seg.id, 'sistema', { original: linha, origem: `Importação de ${arquivo}` }, config); }
      const n = db.um('SELECT COUNT(*) AS n FROM empresas').n; if (n !== linhas.length) throw new Error(`Migração incompleta: ${n} de ${linhas.length}`);
      db.rodar('INSERT INTO importacoes (arquivo, segmento, novas, atualizadas, ignoradas, usuario, quando) VALUES (?, ?, ?, 0, 0, ?, ?)', arquivo, seg.nome, n, 'sistema', agora());
      db.rodar('INSERT INTO config VALUES (?, ?)', 'migracao', JSON.stringify({ quando: agora(), registros: n }));
      return n;
    });
  }
  return { ler, soltar, analisar, gravar, desfazer, migrarOriginal, historico, campos: CAMPOS.map(({ id, nome, obrigatorio }) => ({ id, nome, obrigatorio: !!obrigatorio })) };
}
