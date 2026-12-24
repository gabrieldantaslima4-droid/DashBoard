/* Site e API do CRM: npm start, depois http://localhost:8090 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './banco.mjs';
import { criarApi } from './api.mjs';
import { criarCopias } from './copias.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SITE = path.join(RAIZ, 'site');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
// As fotos das empresas vêm do Google ou do endereço indicado na planilha, por isso imagens https são aceitas.
const PROTECAO = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Robots-Tag': 'noindex, nofollow'
};
const compactados = new Map();
function compactar(alvo, marca, aceita) {
  const tipo = /\bbr\b/.test(aceita) ? 'br' : /\bgzip\b/.test(aceita) ? 'gzip' : '';
  if (!tipo || !/\.(html|css|js|svg|txt)$/.test(alvo)) return { corpo: fs.readFileSync(alvo) };
  const chave = tipo + alvo;
  if (compactados.get(chave)?.marca !== marca) { const cru = fs.readFileSync(alvo); compactados.set(chave, { marca, corpo: tipo === 'br' ? zlib.brotliCompressSync(cru, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) : zlib.gzipSync(cru) }); }
  return { corpo: compactados.get(chave).corpo, tipo };
}

export async function iniciar({ porta = 8090, host = '127.0.0.1', env = {}, dados = env.DADOS_DIR || path.join(RAIZ, 'dados'), origem = path.join(RAIZ, 'index.html'), analisar } = {}) {
  const db = abrirBanco(path.join(dados, 'crm.db'), { antesDeAtualizar: (d) => criarCopias({ db: d, pasta: path.join(dados, 'copias'), agora: Date.now }).criar('antes-de-atualizar') }), seguro = (env.SITE_URL || env.RENDER_EXTERNAL_URL || '').startsWith('https://'), proxy = env.CONFIAR_PROXY === '1';
  const api = criarApi({ db, pasta: path.join(dados, 'copias'), seguro, analisar, codigo: (env.CODIGO_INSTALACAO || '').trim() });
  const migrados = api.importacao.migrarOriginal(origem);
  const servidor = http.createServer(async (q, r) => {
    const responder = (status, cabecalhos, corpo) => { r.writeHead(status, { ...PROTECAO, ...(seguro ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}), ...cabecalhos }); r.end(q.method === 'HEAD' ? undefined : corpo); };
    try {
      const url = new URL(q.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        // Atrás de um proxy, o endereço do visitante é o último da lista, escrito pelo próprio proxy.
        const encaminhado = String(q.headers['x-forwarded-for'] || ''), ip = (proxy && encaminhado.split(',').at(-1).trim()) || q.socket.remoteAddress;
        const local = !proxy && !encaminhado && /^(127\.|::1$|::ffff:127\.)/.test(q.socket.remoteAddress || '') && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(q.headers.host || '');
        const { status, corpo, cabecalhos, fluxo } = await api.atender(q, url, { ip, local });
        if (fluxo) { r.writeHead(status, { ...PROTECAO, 'Cache-Control': 'no-store', ...cabecalhos }); r.on('error', () => {}); await fluxo((t) => { if (!r.destroyed) r.write(t); }); return r.end(); }
        const zip = corpo.length > 1400 && /\bgzip\b/.test(q.headers['accept-encoding'] || '') && /json|csv/.test(cabecalhos['Content-Type']);
        return responder(status, { 'Cache-Control': 'no-store', ...cabecalhos, ...(status === 413 ? { Connection: 'close' } : {}), ...(zip ? { 'Content-Encoding': 'gzip' } : {}) }, zip ? zlib.gzipSync(corpo, { level: 5 }) : corpo);
      }
      if (!['GET', 'HEAD'].includes(q.method)) return responder(405, {}, '');
      if (url.pathname === '/saude') { db.um('SELECT 1 FROM segmentos LIMIT 1'); return responder(200, { 'Content-Type': TIPOS['.txt'], 'Cache-Control': 'no-store' }, 'ok'); }
      const nome = decodeURIComponent(url.pathname);
      let alvo = path.join(SITE, nome), info = alvo.startsWith(SITE + path.sep) ? fs.statSync(alvo, { throwIfNoEntry: false }) : null;
      // Endereços sem extensão são telas do CRM e abrem a mesma página.
      if (!info?.isFile()) { if (path.extname(nome)) return responder(404, { 'Content-Type': TIPOS['.txt'] }, 'Não encontrado'); alvo = path.join(SITE, 'index.html'); info = fs.statSync(alvo); }
      const marca = `W/"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`, comuns = { 'Cache-Control': nome.startsWith('/fontes/') ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: marca, Vary: 'Accept-Encoding' };
      if (q.headers['if-none-match'] === marca) return responder(304, comuns);
      const { corpo, tipo } = compactar(alvo, marca, q.headers['accept-encoding'] || '');
      responder(200, { 'Content-Type': TIPOS[path.extname(alvo)] || 'application/octet-stream', ...comuns, ...(tipo ? { 'Content-Encoding': tipo } : {}) }, corpo);
    } catch (e) { console.error(e.message); if (!r.headersSent) responder(e instanceof URIError ? 400 : 500, {}, 'Erro'); else r.end(); }
  });
  await new Promise((ok, erro) => { servidor.once('error', erro); servidor.listen(porta, host, ok); });
  const copiar = () => { try { api.copias.diaria(); } catch (e) { console.error('Falha na cópia automática:', e.message); } };
  copiar(); const relogio = setInterval(copiar, 36e5); relogio.unref();
  const fechar = async () => { clearInterval(relogio); servidor.closeAllConnections(); await new Promise((ok) => servidor.close(ok)); db.fechar(); };
  return { servidor, db, api, fechar, migrados, endereco: `http://localhost:${servidor.address().port}` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = path.join(RAIZ, '.env'); if (fs.existsSync(env)) process.loadEnvFile(env);
  try {
    const { endereco, migrados, fechar, api } = await iniciar({ porta: Number(process.env.PORTA || process.env.PORT) || 8090, host: process.env.HOST || '127.0.0.1', env: process.env });
    if (migrados) console.log(`${migrados} empresas trazidas do CRM original.`);
    console.log(`NexPage CRM: ${endereco}${api.acesso.vazio() ? '\nPrimeiro acesso: abra o endereço acima e crie a conta de administrador.' : ''}`);
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => fechar().then(() => process.exit(0)));
  } catch (e) { console.error(e.code === 'EADDRINUSE' ? 'A porta já está em uso. O CRM talvez já esteja aberto; se não, mude PORTA no arquivo .env.' : 'Não foi possível ligar: ' + e.message); process.exitCode = 1; }
}
