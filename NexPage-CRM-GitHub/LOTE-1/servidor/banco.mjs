/* Banco SQLite: formato das tabelas, versões e atalhos de consulta. */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { norm, slug, SEGMENTOS_INICIAIS, PONTUACAO_PADRAO } from './regras.mjs';

// Cada item leva o banco de uma versão para a seguinte. Nunca altere um item já publicado: acrescente outro.
const VERSOES = [`
CREATE TABLE usuarios (id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, papel TEXT NOT NULL CHECK (papel IN ('admin','comercial','leitura')),
  sal TEXT NOT NULL, senha TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, criado INTEGER NOT NULL);
CREATE TABLE sessoes (token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira INTEGER NOT NULL);
CREATE TABLE tentativas (chave TEXT PRIMARY KEY, erros INTEGER NOT NULL, ate INTEGER NOT NULL);
CREATE TABLE auditoria (id INTEGER PRIMARY KEY, quando INTEGER NOT NULL, usuario TEXT NOT NULL, acao TEXT NOT NULL);

CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE segmentos (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, icone TEXT NOT NULL, cor TEXT NOT NULL, descricao TEXT NOT NULL DEFAULT '', ordem INTEGER NOT NULL DEFAULT 0, criado INTEGER NOT NULL);
CREATE TABLE empresas (
  id INTEGER PRIMARY KEY, segmento_id INTEGER NOT NULL REFERENCES segmentos(id) ON DELETE RESTRICT,
  nome TEXT NOT NULL, endereco TEXT NOT NULL DEFAULT '', cidade TEXT NOT NULL DEFAULT '', uf TEXT NOT NULL DEFAULT '', pais TEXT NOT NULL DEFAULT '', categorias TEXT NOT NULL DEFAULT '[]',
  telefone TEXT NOT NULL DEFAULT '', digitos TEXT NOT NULL DEFAULT '', whatsapp TEXT NOT NULL DEFAULT '', emails TEXT NOT NULL DEFAULT '[]',
  site TEXT NOT NULL DEFAULT '', site_conhecido INTEGER NOT NULL DEFAULT 0, instagram TEXT NOT NULL DEFAULT '', facebook TEXT NOT NULL DEFAULT '', tiktok TEXT NOT NULL DEFAULT '',
  outro_link TEXT NOT NULL DEFAULT '', outro_tipo TEXT NOT NULL DEFAULT '', redes_conhecidas INTEGER NOT NULL DEFAULT 0,
  nota REAL, avaliacoes INTEGER, maps TEXT NOT NULL DEFAULT '', foto TEXT NOT NULL DEFAULT '', avaliacoes_url TEXT NOT NULL DEFAULT '', busca_url TEXT NOT NULL DEFAULT '',
  cid TEXT NOT NULL DEFAULT '', place_id TEXT NOT NULL DEFAULT '', plus_code TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL, reivindicado INTEGER, horarios TEXT NOT NULL DEFAULT '[]',
  qualidade_site INTEGER CHECK (qualidade_site BETWEEN 0 AND 100), analise_site TEXT, pontos INTEGER NOT NULL DEFAULT 0, faixa TEXT NOT NULL DEFAULT 'Baixa',
  status TEXT NOT NULL DEFAULT 'novo', favorito INTEGER NOT NULL DEFAULT 0, observacoes TEXT NOT NULL DEFAULT '', proximo_contato TEXT NOT NULL DEFAULT '', fechado_em TEXT NOT NULL DEFAULT '',
  original TEXT, busca TEXT NOT NULL DEFAULT '', criado INTEGER NOT NULL, atualizado INTEGER NOT NULL, excluido INTEGER);
CREATE UNIQUE INDEX empresas_cid ON empresas (cid) WHERE cid <> '';
CREATE INDEX empresas_segmento ON empresas (segmento_id, status);
CREATE INDEX empresas_status ON empresas (status);
CREATE INDEX empresas_pontos ON empresas (pontos DESC, avaliacoes DESC);
CREATE INDEX empresas_digitos ON empresas (digitos);
CREATE INDEX empresas_place ON empresas (place_id);

CREATE TABLE contatos (id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, nome TEXT NOT NULL, cargo TEXT NOT NULL DEFAULT '', telefone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '');
CREATE INDEX contatos_empresa ON contatos (empresa_id);
CREATE TABLE atividades (id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, tipo TEXT NOT NULL, texto TEXT NOT NULL DEFAULT '', de TEXT, para TEXT, usuario TEXT NOT NULL, dia TEXT NOT NULL, quando INTEGER NOT NULL);
CREATE INDEX atividades_empresa ON atividades (empresa_id, quando DESC);
CREATE INDEX atividades_dia ON atividades (dia, tipo);
CREATE TABLE projetos (id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, nome TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'nao_iniciado',
  site_demo TEXT NOT NULL DEFAULT '', apresentacao TEXT NOT NULL DEFAULT '', github TEXT NOT NULL DEFAULT '', hospedagem TEXT NOT NULL DEFAULT '', dominio TEXT NOT NULL DEFAULT '',
  contratado INTEGER, manutencao INTEGER, renovacao TEXT NOT NULL DEFAULT '', observacoes TEXT NOT NULL DEFAULT '', criado INTEGER NOT NULL, atualizado INTEGER NOT NULL);
CREATE INDEX projetos_empresa ON projetos (empresa_id);
CREATE TABLE propostas (id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, projeto_id INTEGER NOT NULL UNIQUE REFERENCES projetos(id) ON DELETE CASCADE,
  valor INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','aceita','recusada')), criado INTEGER NOT NULL, atualizado INTEGER NOT NULL);
CREATE TABLE lancamentos (id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, projeto_id INTEGER REFERENCES projetos(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('projeto','manutencao','outro')), descricao TEXT NOT NULL DEFAULT '', valor INTEGER NOT NULL CHECK (valor > 0), vencimento TEXT NOT NULL, pago_em TEXT NOT NULL DEFAULT '', criado INTEGER NOT NULL);
CREATE INDEX lancamentos_pago ON lancamentos (pago_em);
CREATE TABLE importacoes (id INTEGER PRIMARY KEY, arquivo TEXT NOT NULL, segmento TEXT NOT NULL, novas INTEGER NOT NULL, atualizadas INTEGER NOT NULL, ignoradas INTEGER NOT NULL, usuario TEXT NOT NULL, quando INTEGER NOT NULL);
`, `
ALTER TABLE importacoes ADD COLUMN detalhes TEXT NOT NULL DEFAULT '{}';
ALTER TABLE importacoes ADD COLUMN desfeita INTEGER;
CREATE TABLE importacao_itens (id INTEGER PRIMARY KEY, importacao_id INTEGER NOT NULL REFERENCES importacoes(id) ON DELETE CASCADE, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  acao TEXT NOT NULL CHECK (acao IN ('nova','atualizada')), antes TEXT, depois TEXT);
CREATE INDEX importacao_itens_importacao ON importacao_itens (importacao_id);
CREATE INDEX importacao_itens_empresa ON importacao_itens (empresa_id);
CREATE INDEX propostas_empresa ON propostas (empresa_id);
CREATE INDEX lancamentos_empresa ON lancamentos (empresa_id);
CREATE INDEX lancamentos_projeto ON lancamentos (projeto_id);
CREATE INDEX empresas_criado ON empresas (criado);
`];

// Ordem em que as tabelas podem ser regravadas sem quebrar os relacionamentos. Contas e sessões não vão para as cópias.
export const TABELAS = ['config', 'segmentos', 'empresas', 'contatos', 'atividades', 'projetos', 'propostas', 'lancamentos', 'importacoes', 'importacao_itens'];
export const TABELAS_BASE = TABELAS.slice(0, 9); // as que existem desde a primeira versão; uma cópia antiga só precisa destas
export const PRIVADAS = ['sessoes', 'tentativas', 'auditoria', 'usuarios'];

export function abrirBanco(arquivo, { antesDeAtualizar } = {}) {
  if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const cru = new DatabaseSync(arquivo);
  cru.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  cru.function('norm', { deterministic: true }, (t) => norm(t));
  const prontos = new Map();
  const preparar = (sql) => { let s = prontos.get(sql); if (!s) { if (prontos.size > 300) prontos.clear(); s = cru.prepare(sql); prontos.set(sql, s); } return s; };
  let nivel = 0, longa = null;
  const db = {
    um: (sql, ...v) => preparar(sql).get(...v), todos: (sql, ...v) => preparar(sql).all(...v), rodar: (sql, ...v) => preparar(sql).run(...v),
    executar: (sql) => cru.exec(sql),
    transacao(fazer) {
      if (nivel) return fazer();
      cru.exec('BEGIN IMMEDIATE'); nivel++;
      try { const r = fazer(); cru.exec('COMMIT'); return r; } catch (e) { cru.exec('ROLLBACK'); throw e; } finally { nivel--; }
    },
    // Transação que cede a vez para enviar o andamento. Enquanto ela dura, os outros pedidos esperam em livre(): há uma só conexão.
    async livre() { while (longa) await longa; },
    async transacaoLonga(fazer) {
      while (longa) await longa;
      let soltar; cru.exec('BEGIN IMMEDIATE'); nivel++; longa = new Promise((ok) => { soltar = ok; });
      try { const r = await fazer(); cru.exec('COMMIT'); return r; } catch (e) { cru.exec('ROLLBACK'); throw e; } finally { nivel--; longa = null; soltar(); }
    },
    anexar(outro, fazer) { cru.prepare('ATTACH DATABASE ? AS copia').run(outro); try { return fazer(); } finally { prontos.clear(); cru.exec('DETACH DATABASE copia'); } },
    copiarPara(alvo) {
      cru.prepare('VACUUM INTO ?').run(alvo);
      const c = new DatabaseSync(alvo);
      try { for (const t of PRIVADAS) c.exec(`DELETE FROM ${t}`); c.exec('VACUUM'); } finally { c.close(); }
    },
    fechar: () => cru.close()
  };
  const versao = cru.prepare('PRAGMA user_version').get().user_version;
  if (versao > VERSOES.length) { cru.close(); throw new Error('Este banco foi criado por uma versão mais nova do CRM.'); }
  if (versao && versao < VERSOES.length) antesDeAtualizar?.(db); // um banco em uso é copiado antes de mudar de formato
  for (let i = versao; i < VERSOES.length; i++) db.transacao(() => {
    cru.exec(VERSOES[i]);
    if (i === 0) semear(db);
    cru.exec(`PRAGMA user_version = ${i + 1}`);
  });
  return db;
}

function semear(db) {
  const t = Date.now();
  SEGMENTOS_INICIAIS.forEach(([nome, icone, cor], i) => db.rodar('INSERT INTO segmentos (nome, slug, icone, cor, ordem, criado) VALUES (?, ?, ?, ?, ?, ?)', nome, slug(nome), icone, cor, i, t));
  db.rodar('INSERT INTO config VALUES (?, ?)', 'pontuacao', JSON.stringify(PONTUACAO_PADRAO));
}
