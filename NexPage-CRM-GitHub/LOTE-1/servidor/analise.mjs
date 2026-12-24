/* Análise de um site: visita a página de verdade e verifica itens objetivos. Não acessa endereços da rede interna. */
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { Recusa } from './regras.mjs';

const internos = new net.BlockList();
for (const [ip, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) internos.addSubnet(ip, n, 'ipv4');
// Em IPv6, só a faixa pública global (2000::/3), sem os túneis que embutem um IPv4.
const publicos6 = new net.BlockList(); publicos6.addSubnet('2000::', 3, 'ipv6');
const tuneis6 = new net.BlockList(); for (const [ip, n] of [['2001::', 32], ['2002::', 16], ['2001:db8::', 32]]) tuneis6.addSubnet(ip, n, 'ipv6');
export const ipPublico = (ip) => (net.isIPv4(ip) ? !internos.check(ip, 'ipv4') : net.isIPv6(ip) ? publicos6.check(ip, 'ipv6') && !tuneis6.check(ip, 'ipv6') : false);

// A conferência acontece na própria conexão: o nome não pode apontar para outro endereço depois de verificado.
function resolver(nome, opcoes, pronto) {
  dns.lookup(nome, { ...opcoes, all: true }, (e, lista) => {
    if (e) return pronto(e);
    const bons = lista.filter((x) => ipPublico(x.address));
    if (!bons.length) return pronto(Object.assign(new Error('interno'), { code: 'EINTERNO' }));
    return opcoes.all ? pronto(null, bons) : pronto(null, bons[0].address, bons[0].family);
  });
}
const LIMITE = 1024 * 1024, PRAZO = 12000;
function visitar(endereco) {
  return new Promise((ok, erro) => {
    const u = new URL(endereco), host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || (net.isIP(host) && !ipPublico(host))) return erro(Object.assign(new Error('interno'), { code: 'EINTERNO' }));
    const inicio = performance.now();
    const q = (u.protocol === 'https:' ? https : http).get(u, { lookup: resolver, signal: AbortSignal.timeout(PRAZO), agent: false, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AnaliseDeSite/1.0)', Accept: 'text/html,*/*;q=0.5', 'Accept-Encoding': 'gzip, br' } }, (r) => {
      const tempo = Math.round(performance.now() - inicio);
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) { r.destroy(); return ok({ status: r.statusCode, para: new URL(r.headers.location, u).href, tempo }); }
      const tipo = r.headers['content-encoding'], corpo = tipo === 'gzip' ? r.pipe(zlib.createGunzip()) : tipo === 'br' ? r.pipe(zlib.createBrotliDecompress()) : r, partes = []; let n = 0;
      const fim = () => ok({ status: r.statusCode, html: Buffer.concat(partes).toString('utf8'), tempo });
      corpo.on('data', (p) => { n += p.length; partes.push(p); if (n > LIMITE) { corpo.destroy(); r.destroy(); fim(); } }); corpo.on('end', fim); corpo.on('error', erro); r.on('error', erro);
    });
    q.on('error', erro);
  });
}

export async function analisarSite(site, abrir = visitar) {
  let endereco = site, r, tempo = 0;
  // Muitos sites só existem com "www", ou só sem: tenta o outro antes de desistir.
  const comOuSemWww = (u) => { const n = new URL(u); n.hostname = n.hostname.startsWith('www.') ? n.hostname.slice(4) : 'www.' + n.hostname; return n.href; };
  const abrirPrimeiro = async () => { try { return await abrir(endereco); } catch (e) { if (e.code !== 'ENOTFOUND') throw e; const outro = comOuSemWww(endereco), p = await abrir(outro); endereco = outro; return p; } };
  try {
    for (let i = 0; ; i++) { r = i ? await abrir(endereco) : await abrirPrimeiro(); tempo += r.tempo; if (!r.para) break; if (i >= 4) throw new Error('voltas'); endereco = r.para; }
  } catch (e) {
    if (e.code === 'EINTERNO') throw new Recusa(400, 'Este endereço não é de um site público.');
    // Certificado vencido é defeito do site. Endereço não encontrado ou sem resposta pode ser da nossa conexão, então não vira nota.
    if (e.code === 'ENOTFOUND') throw new Recusa(502, 'Endereço não encontrado, com e sem "www". Confira a internet e o link; se o site saiu do ar, avalie manualmente.');
    if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(e.code || '')) return { nota: 10, itens: [{ nome: 'Certificado de segurança', ok: false, texto: 'Inválido ou vencido: o navegador mostra um alerta', peso: 90 }] };
    throw new Recusa(502, 'O site não respondeu agora. Nenhuma nota foi gravada; tente de novo mais tarde.');
  }
  // Bloqueio a visitas automáticas não diz nada sobre a qualidade do site.
  if ([401, 403, 429].includes(r.status) || r.status >= 500) throw new Recusa(502, `O site recusou a análise automática (código ${r.status}). Avalie manualmente.`);
  if (r.status >= 400) return { nota: 0, endereco, itens: [{ nome: 'Site no ar', ok: false, texto: `Página não encontrada (código ${r.status})`, peso: 100 }] };
  const h = r.html || '', cabeca = h.slice(0, 200000), titulo = cabeca.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].trim() || '';
  const itens = [
    { nome: 'Site no ar', ok: true, texto: `Respondeu com código ${r.status}`, peso: 20 },
    { nome: 'Conexão segura (HTTPS)', ok: endereco.startsWith('https:'), peso: 20 },
    { nome: 'Adaptado para celular', ok: /<meta[^>]+name\s*=\s*["']?viewport/i.test(cabeca), peso: 25 },
    { nome: 'Título da página', ok: titulo.length >= 5, texto: titulo.slice(0, 80), peso: 10 },
    { nome: 'Descrição para o Google', ok: /<meta[^>]+name\s*=\s*["']?description["']?[^>]*content\s*=\s*["'][^"']{20,}/i.test(cabeca) || /<meta[^>]+content\s*=\s*["'][^"']{20,}["'][^>]*name\s*=\s*["']?description/i.test(cabeca), peso: 10 },
    { nome: 'Resposta em até 2 segundos', ok: tempo <= 2000, texto: `${(tempo / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`, peso: 15 }
  ];
  return { nota: itens.reduce((a, i) => a + (i.ok ? i.peso : 0), 0), endereco, itens };
}
