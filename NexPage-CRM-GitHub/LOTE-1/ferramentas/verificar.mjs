/* Confere um CRM vazio como ele roda na hospedagem. Uso: node ferramentas/verificar.mjs <endereço> <código> criar|conferir */
import assert from 'node:assert/strict';
const [base, codigo, etapa = 'criar'] = process.argv.slice(2), conta = { login: 'verificacao', nome: 'Verificação', senha: 'senha-de-verificacao' };
const api = async (metodo, rota, corpo, cookie = '') => { const bin = Buffer.isBuffer(corpo), r = await fetch(base + '/api' + rota, { method: metodo, headers: { cookie, ...(metodo === 'GET' ? {} : { 'x-crm': '1', 'content-type': bin ? 'application/octet-stream' : 'application/json' }) }, body: metodo === 'GET' ? undefined : bin ? corpo : JSON.stringify(corpo) }), texto = await r.text(); return { status: r.status, texto, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
for (let i = 0; ; i++) { try { if ((await fetch(base + '/saude')).ok) break; } catch { /* ainda ligando */ } if (i > 60) throw new Error('O servidor não respondeu.'); await new Promise((ok) => setTimeout(ok, 500)); }
if (etapa === 'criar') {
  // Segue cada script, estilo, fonte e imagem a partir da página inicial.
  const vistos = new Set(), fila = ['/']; while (fila.length) { const u = fila.pop(); if (vistos.has(u)) continue; vistos.add(u); const r = await fetch(base + u); assert.equal(r.status, 200, u); if (!/html|css|javascript/.test(r.headers.get('content-type'))) continue; for (const [, x] of (await r.text()).matchAll(/(?:(?:src|href)="|from '|import\('|import '|url\()((?:\.?\/)[\w./-]+\.(?:js|css|svg|woff2))/g)) fila.push(new URL(x, new URL(u, base)).pathname); }
  assert.ok(vistos.size > 18, 'arquivos encontrados: ' + vistos.size); console.log('arquivos da página:', vistos.size);
  for (const r of ['/segmentos', '/segmentos/barbearias', '/leads', '/funil', '/favoritos', '/projetos', '/financeiro', '/importacoes', '/relatorios', '/configuracoes']) { const x = await fetch(base + r); assert.equal(x.status, 200, r); assert.match(await x.text(), /id="app"/); }
  for (const r of ['/base', '/leads', '/exportar', '/copias']) assert.equal((await api('GET', r)).status, 401, r);
  assert.equal((await api('POST', '/configurar', { ...conta, codigo: 'errado' })).status, 403);
  const c = await api('POST', '/configurar', { ...conta, codigo }); assert.equal(c.status, 200, c.texto);
  const l = JSON.parse((await api('POST', '/importar/ler?nome=a.csv', Buffer.from('Name,Category,Phone\nFicticia Um,Barber shop,(51) 3300-1311\nFicticia Dois,Bakery,\nFicticia Tres,Gym,\n'), c.cookie)).texto), pedido = { fontes: l.folhas.map((f) => ({ id: l.id, folha: f.indice, mapa: f.mapa })), segmento_id: null };
  for (const r of ['/importar/analisar', '/importar/gravar']) { const f = JSON.parse((await api('POST', r, pedido, c.cookie)).texto.trim().split('\n').at(-1)); assert.ok(f.fim, f.erro); }
}
const e = await api('POST', '/entrar', conta); assert.equal(e.status, 200, e.texto);
const b = JSON.parse((await api('GET', '/base', null, e.cookie)).texto); assert.equal(b.segmentos.length, 12); assert.equal(b.segmentos.filter((s) => s.total === 1).length, 3); assert.equal(JSON.parse((await api('GET', '/leads', null, e.cookie)).texto).total, 3);
console.log(etapa === 'criar' ? 'ok: telas, bloqueio sem login, código de instalação e importação' : 'ok: conta e empresas continuam salvas depois de reiniciar');
