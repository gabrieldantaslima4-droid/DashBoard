/*
  Cópias de segurança. A cópia não leva contas, sessões nem auditoria. Restaurar não troca o arquivo do banco:
  os dados são lidos da cópia e regravados nas tabelas atuais, em uma transação só, depois de guardar uma cópia do estado atual.
*/
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { abrirBanco, TABELAS, TABELAS_BASE } from './banco.mjs';
import { Recusa } from './regras.mjs';

const NOME = /^crm-\d{8}-\d{9}-[a-z-]{1,30}\.db$/, AUTOMATICAS = /-(automatica|antes-[a-z-]+)\.db$/, GUARDAR = 20;
export const TAMANHO_MAXIMO = 100 * 1024 * 1024;

export function criarCopias({ db, pasta, agora }) {
  const caminho = (nome) => { const a = NOME.test(nome || '') ? path.join(pasta, nome) : null; if (!a || !fs.existsSync(a)) throw new Recusa(404, 'Cópia não encontrada.'); return a; };
  const listar = () => (fs.existsSync(pasta) ? fs.readdirSync(pasta) : []).filter((f) => NOME.test(f)).sort().reverse()
    .map((nome) => { const s = fs.statSync(path.join(pasta, nome)); return { nome, tamanho: s.size, criada: s.mtimeMs, motivo: nome.slice(23, -3) }; });
  function novoNome(motivo) {
    const d = new Date(agora()), n = (x, t = 2) => String(x).padStart(t, '0');
    return `crm-${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}${n(d.getMilliseconds(), 3)}-${motivo}.db`;
  }
  function criar(motivo = 'manual') {
    fs.mkdirSync(pasta, { recursive: true });
    let nome = novoNome(motivo); while (fs.existsSync(path.join(pasta, nome))) nome = nome.replace(/-(\d{9})-/, (_, x) => `-${String((Number(x) + 1) % 1e9).padStart(9, '0')}-`);
    db.copiarPara(path.join(pasta, nome));
    // As manuais ficam até alguém apagar; das automáticas, só as mais recentes.
    for (const v of listar().filter((c) => AUTOMATICAS.test(c.nome)).slice(GUARDAR)) fs.rmSync(path.join(pasta, v.nome));
    return nome;
  }
  function diaria() { const u = listar().find((c) => c.motivo === 'automatica'); return !u || agora() - u.criada > 24 * 36e5 ? criar('automatica') : null; }

  // Trabalha em um arquivo à parte: confere, atualiza o formato se for antigo e só então entrega para uso.
  function preparar(origem) {
    const temp = path.join(os.tmpdir(), `nexpage-crm-${crypto.randomBytes(8).toString('hex')}.db`);
    const limpar = () => { for (const f of [temp, temp + '-wal', temp + '-shm']) fs.rmSync(f, { force: true }); };
    try {
      fs.copyFileSync(origem, temp);
      const cru = new DatabaseSync(temp);
      try {
        cru.exec('PRAGMA trusted_schema = OFF');
        if (cru.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('danificada');
        const tem = new Set(cru.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((x) => x.name));
        if (TABELAS_BASE.some((t) => !tem.has(t)) || cru.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('trigger','view')").get()) throw new Error('formato');
        if (!cru.prepare("SELECT 1 FROM config WHERE chave = 'pontuacao'").get()) throw new Error('vazia');
      } finally { cru.close(); }
      abrirBanco(temp).fechar();
      return { temp, limpar };
    } catch { limpar(); throw new Recusa(400, 'Este arquivo não é uma cópia válida do CRM ou está danificado.'); }
  }
  function restaurar(nome) {
    const { temp, limpar } = preparar(caminho(nome));
    try {
      const antes = criar('antes-de-restaurar');
      db.anexar(temp, () => db.transacao(() => {
        for (const t of [...TABELAS].reverse()) db.executar(`DELETE FROM main.${t}`);
        for (const t of TABELAS) { const c = db.todos(`SELECT name FROM pragma_table_info('${t}')`).map((x) => x.name).join(', '); db.executar(`INSERT INTO main.${t} (${c}) SELECT ${c} FROM copia.${t} ORDER BY rowid`); }
        if (db.todos('PRAGMA main.foreign_key_check').length) throw new Error('relacionamentos');
      }));
      return { antes, empresas: db.um('SELECT COUNT(*) AS n FROM empresas WHERE excluido IS NULL').n };
    } catch (e) { if (e instanceof Recusa) throw e; console.error('Cópia recusada:', e.message); throw new Recusa(400, 'Não foi possível restaurar esta cópia. Nada foi alterado.'); } finally { limpar(); }
  }
  function receber(bytes) {
    if (!bytes.length) throw new Recusa(400, 'Arquivo vazio.');
    fs.mkdirSync(pasta, { recursive: true });
    const nome = novoNome('enviada'), alvo = path.join(pasta, nome);
    fs.writeFileSync(alvo, bytes);
    try { preparar(alvo).limpar(); } catch (e) { fs.rmSync(alvo, { force: true }); throw e; }
    return nome;
  }
  return { listar, criar, diaria, receber, restaurar, ler: (n) => fs.readFileSync(caminho(n)), apagar: (n) => fs.rmSync(caminho(n)) };
}
