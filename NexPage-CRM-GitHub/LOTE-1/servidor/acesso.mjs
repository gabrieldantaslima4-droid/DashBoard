/* Contas, sessões, papéis e freio de tentativas. */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Recusa } from './regras.mjs';

const MINUTO = 60000, HORAS = 12, POR_IP = 10, POR_CONTA = 30, ESPERA = 15 * MINUTO;
const CUSTO = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const scrypt = promisify(crypto.scrypt);
const iguais = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const PAPEIS = { leitura: 1, comercial: 2, admin: 3 };

export function criarAcesso({ db, agora, seguro, codigo = '' }) {
  const biscoito = (v, s) => ({ 'Set-Cookie': `nexpage_crm=${v}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${s}${seguro ? '; Secure' : ''}` });
  const tokenDe = (q) => (q.headers.cookie || '').match(/(?:^|;\s*)nexpage_crm=([0-9a-f]{64})(?:;|$)/)?.[1];
  const auditar = (usuario, acao) => { db.rodar('INSERT INTO auditoria (quando, usuario, acao) VALUES (?, ?, ?)', agora(), usuario, acao); db.rodar('DELETE FROM auditoria WHERE id <= (SELECT MAX(id) FROM auditoria) - 5000'); };
  const publico = (u) => ({ id: u.id, login: u.login, nome: u.nome, papel: u.papel });
  const quem = (q) => { const t = tokenDe(q), u = t && db.um('SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ? AND s.expira > ? AND u.ativo = 1', sha(t), agora()); return u ? publico(u) : null; };
  const vazio = () => !db.um('SELECT 1 FROM usuarios LIMIT 1');
  const cifrar = async (senha, sal) => { const r = (await scrypt(senha, sal, 32, CUSTO)).toString('hex'); await db.livre(); return r; };

  function validar({ login, nome, senha }, exigirSenha = true) {
    login = String(login || '').trim().toLowerCase(); nome = String(nome || '').trim().slice(0, 80);
    if (!/^[a-z0-9._@+-]{3,80}$/.test(login)) throw new Recusa(400, 'O usuário precisa de 3 letras ou mais, sem espaços nem acentos.', { campo: 'login' });
    if (!nome) throw new Recusa(400, 'Informe o nome.', { campo: 'nome' });
    if (exigirSenha) conferirForca(senha);
    return { login, nome };
  }
  const conferirForca = (s) => { if (typeof s !== 'string' || s.length < 12 || s.length > 200) throw new Recusa(400, 'A senha precisa de 12 caracteres ou mais.', { campo: 'senha' }); };
  async function criar(d, papel) {
    const { login, nome } = validar(d), sal = crypto.randomBytes(16).toString('hex'), senha = await cifrar(d.senha, sal);
    if (!PAPEIS[papel]) throw new Recusa(400, 'Papel desconhecido.');
    if (db.um('SELECT 1 FROM usuarios WHERE login = ?', login)) throw new Recusa(409, 'Já existe uma conta com este usuário.', { campo: 'login' });
    return Number(db.rodar('INSERT INTO usuarios (login, nome, papel, sal, senha, criado) VALUES (?, ?, ?, ?, ?, ?)', login, nome, papel, sal, senha, agora()).lastInsertRowid);
  }
  function abrirSessao(id) {
    const token = crypto.randomBytes(32).toString('hex');
    db.rodar('DELETE FROM sessoes WHERE expira <= ?', agora()); db.rodar('DELETE FROM tentativas WHERE ate <= ?', agora());
    db.rodar('INSERT INTO sessoes VALUES (?, ?, ?)', sha(token), id, agora() + HORAS * 60 * MINUTO);
    return biscoito(token, HORAS * 3600);
  }
  // A primeira conta é criada uma única vez: neste computador ou, em um servidor, com o código de instalação.
  async function configurar(d, local, ip) {
    if (!vazio()) throw new Recusa(409, 'O CRM já foi configurado. Entre com a sua conta.');
    if (!local && !codigo) throw new Recusa(403, 'A primeira conta precisa ser criada no computador onde o CRM está instalado.');
    if (!local) {
      const chave = sha('ip:' + ip); db.transacao(() => contar(chave, POR_IP));
      if (!iguais(sha(String(d.codigo || '').trim()), sha(codigo))) throw new Recusa(403, 'Código de instalação incorreto.', { campo: 'codigo' });
      db.rodar('DELETE FROM tentativas WHERE chave = ?', chave);
    }
    validar(d);
    const id = await criar(d, 'admin');
    if (db.um('SELECT COUNT(*) AS n FROM usuarios').n > 1) { db.rodar('DELETE FROM usuarios WHERE id = ?', id); throw new Recusa(409, 'O CRM já foi configurado.'); }
    const u = db.um('SELECT * FROM usuarios WHERE id = ?', id); auditar(u.login, 'Primeira conta criada');
    return { corpo: publico(u), cabecalhos: abrirSessao(id) };
  }
  // A tentativa conta antes de conferir a senha: vários envios juntos não furam o limite.
  function contar(chave, limite) {
    const t = db.um('SELECT * FROM tentativas WHERE chave = ?', chave), erros = t && t.ate > agora() ? t.erros : 0;
    if (erros >= limite) throw new Recusa(429, `Muitas tentativas. Aguarde ${Math.ceil((t.ate - agora()) / MINUTO)} min.`);
    db.rodar('INSERT INTO tentativas VALUES (?, ?, ?) ON CONFLICT (chave) DO UPDATE SET erros = excluded.erros, ate = excluded.ate', chave, erros + 1, agora() + ESPERA);
  }
  async function conferir(login, senha, ip) {
    const chaves = [sha('ip:' + ip), sha('conta:' + login)];
    db.transacao(() => { contar(chaves[0], POR_IP); contar(chaves[1], POR_CONTA); });
    const u = db.um('SELECT * FROM usuarios WHERE login = ? AND ativo = 1', login);
    // Cifra mesmo sem a conta existir, para o tempo de resposta não revelar nada.
    const c = await cifrar(String(senha || '').slice(0, 200), u?.sal || 'x');
    if (!u || !iguais(c, u.senha)) { auditar(u ? login : 'desconhecido', 'Senha incorreta'); throw new Recusa(401, 'Usuário ou senha incorretos.'); }
    for (const k of chaves) db.rodar('DELETE FROM tentativas WHERE chave = ?', k);
    return u;
  }
  async function entrar({ login, senha }, ip) {
    const u = await conferir(String(login || '').trim().toLowerCase().slice(0, 80), senha, ip); auditar(u.login, 'Entrou');
    return { corpo: publico(u), cabecalhos: abrirSessao(u.id) };
  }
  const sair = (q) => { const t = tokenDe(q); if (t) db.rodar('DELETE FROM sessoes WHERE token = ?', sha(t)); return { corpo: { ok: true }, cabecalhos: biscoito('', 0) }; };
  async function trocarSenha(eu, { atual, nova }, ip) {
    conferirForca(nova); await conferir(eu.login, atual, ip);
    await gravarSenha(eu.id, nova); auditar(eu.login, 'Trocou a própria senha');
    return { corpo: { ok: true }, cabecalhos: abrirSessao(eu.id) };
  }
  async function gravarSenha(id, senha) { const sal = crypto.randomBytes(16).toString('hex'), c = await cifrar(senha, sal); db.transacao(() => { db.rodar('UPDATE usuarios SET sal = ?, senha = ? WHERE id = ?', sal, c, id); db.rodar('DELETE FROM sessoes WHERE usuario_id = ?', id); }); }

  const usuarios = () => db.todos('SELECT id, login, nome, papel, ativo, criado FROM usuarios ORDER BY nome');
  async function novoUsuario(d, eu) { await criar(d, d.papel); auditar(eu.login, `Criou a conta ${String(d.login).toLowerCase()}`); return usuarios(); }
  async function alterarUsuario(id, d, eu) {
    const u = db.um('SELECT * FROM usuarios WHERE id = ?', Number(id)); if (!u) throw new Recusa(404, 'Conta não encontrada.');
    const papel = d.papel ?? u.papel, ativo = d.ativo == null ? u.ativo : d.ativo ? 1 : 0;
    if (!PAPEIS[papel]) throw new Recusa(400, 'Papel desconhecido.');
    if (u.papel === 'admin' && (papel !== 'admin' || !ativo) && db.um("SELECT COUNT(*) AS n FROM usuarios WHERE papel = 'admin' AND ativo = 1").n <= 1) throw new Recusa(400, 'É preciso manter pelo menos um administrador ativo.');
    if (d.senha) { conferirForca(d.senha); await gravarSenha(u.id, d.senha); }
    db.rodar('UPDATE usuarios SET papel = ?, ativo = ? WHERE id = ?', papel, ativo, u.id);
    if (!ativo) db.rodar('DELETE FROM sessoes WHERE usuario_id = ?', u.id);
    auditar(eu.login, `Alterou a conta ${u.login}`); return usuarios();
  }
  return { quem, vazio, configurar, entrar, sair, trocarSenha, usuarios, novoUsuario, alterarUsuario, auditar, auditoria: () => db.todos('SELECT quando, usuario, acao FROM auditoria ORDER BY id DESC LIMIT 100') };
}
