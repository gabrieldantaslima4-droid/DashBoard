/* Leitura de CSV, TSV, TXT, XLSX, XLS e JSON e escrita de CSV e XLSX, sem dependências. */
import zlib from 'node:zlib';
import { Recusa, mapear } from './regras.mjs';
import { lerXls } from './xls.mjs';

export const MAX_LINHAS = 20000;
const MAX_XML = 200 * 1024 * 1024, MAX_COLUNAS = 300;

/* ---------- Leitura ---------- */
function texto(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
// O separador é o que divide mais linhas no mesmo número de colunas, fora das aspas. Assim, um título antes da tabela não atrapalha.
function separador(t) {
  const linhas = t.slice(0, 60000).replace(/"(?:[^"]|"")*"/g, '').split(/\r?\n|\r/).filter((l) => l.trim()).slice(0, 25);
  return [',', ';', '\t', '|'].map((s) => { const n = new Map(); for (const l of linhas) { const q = l.split(s).length; if (q > 1) n.set(q, (n.get(q) || 0) + 1); } const [cols, vezes] = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [1, 0]; return [s, vezes, cols]; })
    .sort((a, b) => b[1] - a[1] || b[2] - a[2])[0][0];
}
/* TXT com um dado por linha: "Nome: Padaria X", "Telefone: ...", com uma linha em branco entre as empresas. */
export function lerFichas(t) {
  const fichas = []; let f = {}, validas = 0, uteis = 0; const fechar = () => { if (Object.keys(f).length) fichas.push(f); f = {}; };
  for (const l of t.replace(/^\ufeff/, '').split(/\r?\n|\r/)) {
    if (!l.trim() || /^\s*[-=*_#]{3,}\s*$/.test(l)) { fechar(); continue; }
    uteis++; const m = l.match(/^\s*(?:[-*•]\s*)?(\p{L}[^:=;|\t,]{0,40}?)\s*[:=]\s*(?!\/\/)(.*)$/u); if (!m) continue;
    validas++; const k = m[1].trim(); if (k in f) fechar(); f[k] = m[2].trim();
  }
  fechar();
  const colunas = [...new Set(fichas.flatMap(Object.keys))];
  return uteis && validas / uteis >= 0.7 && Object.keys(mapear(colunas)).length >= 2 ? { nome: 'TXT', colunas, linhas: fichas, primeira: 1 } : null;
}
export function lerCsv(t) {
  t = t.replace(/^\ufeff/, '');
  const marca = t.match(/^sep=(.)\r?\n/i);
  if (marca) t = t.slice(marca[0].length);
  const sep = marca?.[1] || separador(t);
  const linhas = []; let linha = [], c = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (aspas) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else aspas = false; } else c += x; }
    else if (x === '"' && c === '') aspas = true;
    else if (x === sep) { linha.push(c); c = ''; }
    else if (x === '\n' || x === '\r') { if (x === '\r' && t[i + 1] === '\n') i++; linha.push(c); linhas.push(linha); linha = []; c = ''; if (linhas.length > MAX_LINHAS + 50) break; }
    else c += x;
  }
  if (c || linha.length) { linha.push(c); linhas.push(linha); }
  return linhas;
}

function arquivosDoZip(b) {
  let fim = b.length - 22;
  while (fim >= 0 && b.readUInt32LE(fim) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error('zip');
  const m = new Map(); let p = b.readUInt32LE(fim + 16);
  for (let i = b.readUInt16LE(fim + 10); i > 0; i--) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('zip');
    const nome = b.toString('utf8', p + 46, p + 46 + b.readUInt16LE(p + 28));
    m.set(nome.replace(/^\//, ''), { metodo: b.readUInt16LE(p + 10), tamanho: b.readUInt32LE(p + 20), inicio: b.readUInt32LE(p + 42) });
    p += 46 + b.readUInt16LE(p + 28) + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return (nome) => {
    const a = m.get(nome); if (!a) return '';
    const inicio = a.inicio + 30 + b.readUInt16LE(a.inicio + 26) + b.readUInt16LE(a.inicio + 28), dados = b.subarray(inicio, inicio + a.tamanho);
    if (a.metodo !== 0 && a.metodo !== 8) throw new Error('zip');
    return (a.metodo ? zlib.inflateRawSync(dados, { maxOutputLength: MAX_XML }) : dados).toString('utf8');
  };
}
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const desfazer = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (t, h, d, n) => { const c = h ? parseInt(h, 16) : d ? Number(d) : 0; return c ? (c <= 0x10ffff ? String.fromCodePoint(c) : '') : ENT[n] ?? t; }).replace(/_x000D_/g, '');
const attr = (tag, nome) => { const m = tag.match(new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return m ? desfazer(m[1] ?? m[2]) : ''; };
// Junta os textos <t>, sem a leitura fonética (<rPh>).
const textos = (x) => [...x.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => desfazer(m[1])).join('');

export function lerXlsx(bytes) {
  const abrir = arquivosDoZip(bytes), livro = abrir('xl/workbook.xml');
  if (!livro) throw new Error('xlsx');
  const alvos = Object.fromEntries([...abrir('xl/_rels/workbook.xml.rels').matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const comuns = [...abrir('xl/sharedStrings.xml').matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g)].map((m) => textos(m[1] || ''));
  return [...livro.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)].slice(0, 30).map((m) => {
    const alvo = alvos[attr(m[1], 'r:id') || attr(m[1], '\\w+:id')] || '', xml = abrir(alvo.startsWith('/') ? alvo.slice(1) : 'xl/' + alvo), linhas = [];
    for (const r of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const linha = []; let col = -1;
      for (const c of (r[1] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const letras = attr(c[1], 'r').match(/^[A-Z]+/)?.[0];
        col = letras ? [...letras].reduce((a, l) => a * 26 + l.charCodeAt(0) - 64, 0) - 1 : col + 1;
        if (col >= MAX_COLUNAS) break;
        const tipo = attr(c[1], 't'), v = (c[2] || '').match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
        linha[col] = tipo === 'inlineStr' ? textos(c[2] || '') : v == null ? '' : tipo === 's' ? comuns[Number(v)] ?? '' : tipo === 'e' ? '' : tipo === 'b' ? (v === '1' ? 'true' : 'false') : desfazer(v);
      }
      linhas.push(Array.from(linha, (x) => x ?? ''));
      if (linhas.length > MAX_LINHAS + 50) break;
    }
    return { nome: attr(m[1], 'name'), linhas };
  });
}

// Muitos ".xls" baixados de sistemas são uma tabela de página ou o XML do Excel 2003 com a extensão trocada.
function lerMarcacao(t) {
  const semTags = (x) => desfazer(x.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
  if (/<(\w+:)?Workbook\b/.test(t)) return [...t.matchAll(/<(?:\w+:)?Worksheet\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?Worksheet>/g)].map((w) => ({ nome: attr(w[1], '\\w+:Name') || 'Planilha', linhas: [...w[2].matchAll(/<(?:\w+:)?Row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?Row>)/g)].map((r) => {
    const l = []; let c = -1; for (const x of (r[1] || '').matchAll(/<(?:\w+:)?Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?Cell>)/g)) { const i = attr(x[1], '\\w+:Index'); c = i ? Number(i) - 1 : c + 1; if (c < MAX_COLUNAS) l[c] = semTags((x[2] || '').match(/<(?:\w+:)?Data\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Data>/)?.[1] || ''); } return Array.from(l, (x) => x ?? ''); }) }));
  return [...t.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].slice(0, 30).map((m, i) => ({ nome: `Tabela ${i + 1}`, linhas: [...m[1].matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/tr>|$)/gi)].map((r) => [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<t[dh]\b|<\/t[dh]>|$)/gi)].slice(0, MAX_COLUNAS).map((c) => semTags(c[1]))) }));
}

const parece_dado = (c) => /^(https?:\/\/|www\.)|@\w+\.|^\+?[\d\s().-]{8,}$|^\d+([.,]\d+)?$/i.test(String(c).trim());
function tabela(nome, linhas) {
  const uteis = linhas.map((l, i) => [l, i + 1]).filter(([l]) => l.some((c) => String(c).trim()));
  // O cabeçalho costuma ser a primeira linha, mas alguns relatórios trazem título e filtros antes dele, e outros não trazem cabeçalho.
  const notas = uteis.slice(0, 12).map(([l]) => Object.keys(mapear([...new Set(l.map((c) => String(c).trim()).filter(Boolean))])).length), melhor = Math.max(0, ...notas);
  let cab = melhor > 1 && melhor > (notas[0] || 0) ? notas.indexOf(melhor) : 0; if (!melhor && uteis[0]?.[0].some(parece_dado)) cab = -1;
  const larg = cab < 0 ? Math.max(...uteis.slice(0, 50).map(([l]) => l.length)) : uteis[cab]?.[0].length || 0;
  const colunas = Array.from({ length: larg }, (_, i) => (cab < 0 ? '' : String(uteis[cab][0][i] ?? '').trim().slice(0, 120)) || `Coluna ${i + 1}`);
  colunas.forEach((c, i) => { let n = 2, novo = c; while (colunas.indexOf(novo) < i) novo = `${c} (${n++})`; colunas[i] = novo; });
  const dados = uteis.slice(cab + 1);
  return { nome, colunas, primeira: dados[0]?.[1] || 1, linhas: dados.map(([l]) => Object.fromEntries(colunas.map((c, i) => [c, l[i] ?? '']))) };
}
const simples = (x) => x == null || typeof x !== 'object';
function achatar(o) {
  if (o.type === 'Feature' && o.properties && typeof o.properties === 'object') { const [lng, lat] = Array.isArray(o.geometry?.coordinates) ? o.geometry.coordinates : []; o = { ...o.properties, ...(simples(lat) && lat != null ? { latitude: lat, longitude: lng } : {}) }; }
  const r = {}; let n = 0;
  for (const [k, v] of Object.entries(o)) {
    if (n++ >= MAX_COLUNAS) break;
    r[k.slice(0, 120)] = v == null ? '' : Array.isArray(v) && v.every(simples) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
    // { location: { lat, lng } } também aparece como "location.lat", para poder ser associado.
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 12 && Object.values(v).every(simples)) for (const [s, w] of Object.entries(v)) if (w != null) r[`${k}.${s}`.slice(0, 120)] = String(w);
  }
  return r;
}
// A lista de empresas pode estar na raiz ou dentro de { data: { items: [...] } }.
function acharLista(o, nivel = 0) { if (Array.isArray(o)) return o.length && !simples(o[0]) ? o : null; if (simples(o) || nivel > 3) return null; for (const v of Object.values(o)) { const l = acharLista(v, nivel + 1); if (l) return l; } return null; }
function deJson(t) { try { return JSON.parse(t); } catch (e) { const l = t.split(/\r?\n/).filter((x) => x.trim()); if (l.length > 1 && l.every((x) => x.trim().startsWith('{'))) return l.map((x) => JSON.parse(x)); throw e; } }

/* Devolve { formato, folhas: [{ nome, colunas, linhas }] } ou { antigo } quando é o backup do CRM antigo. */
export function lerArquivo(nome, bytes) {
  let folhas, formato;
  try {
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) { formato = 'XLSX'; folhas = lerXlsx(bytes).map((f) => tabela(f.nome, f.linhas)); }
    else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) { formato = 'XLS'; folhas = lerXls(bytes, { maxLinhas: MAX_LINHAS + 50, maxColunas: MAX_COLUNAS }).map((f) => tabela(f.nome, f.linhas)); }
    else {
      const t = texto(bytes);
      if (/^\ufeff?\s*<[\s\S]*<(table|(\w+:)?Worksheet)\b/i.test(t)) { formato = 'XLS'; folhas = lerMarcacao(t).map((f) => tabela(f.nome, f.linhas)); }
      else if (/\.(json|geojson|jsonl|ndjson)$/i.test(nome) || /^\ufeff?\s*[[{]/.test(t)) {
        formato = 'JSON';
        const o = deJson(t.replace(/^\ufeff/, ''));
        if (!Array.isArray(o) && Object.keys(o).length && Object.entries(o).every(([k, v]) => /^\d{5,20}$/.test(k) && v && typeof v === 'object')) return { antigo: o };
        const itens = acharLista(o);
        if (!itens) throw new Recusa(400, 'O JSON precisa conter uma lista de empresas.');
        const linhas = itens.filter((x) => x && typeof x === 'object' && !Array.isArray(x)).map(achatar);
        folhas = [{ nome: 'JSON', colunas: [...new Set(linhas.flatMap(Object.keys))].slice(0, MAX_COLUNAS), linhas, primeira: 1 }];
      } else {
        const fichas = /\.(csv|tsv)$/i.test(nome) ? null : lerFichas(t);
        formato = nome.match(/\.(tsv|txt)$/i)?.[1].toUpperCase() || 'CSV'; folhas = [fichas || tabela(formato, lerCsv(t))];
      }
    }
  } catch (e) { if (e instanceof Recusa) throw e; throw new Recusa(400, e.protegido ? 'Este arquivo tem senha. Abra no Excel, retire a proteção e envie de novo.' : 'Não foi possível ler este arquivo. Use CSV, XLSX, XLS, JSON, TSV ou TXT.'); }
  folhas = folhas.filter((f) => f.linhas.length);
  if (!folhas.length) throw new Recusa(400, 'O arquivo não tem linhas de dados.');
  if (folhas.some((f) => f.linhas.length > MAX_LINHAS)) throw new Recusa(400, `O limite é de ${MAX_LINHAS.toLocaleString('pt-BR')} linhas por importação. Divida o arquivo.`);
  return { formato, folhas };
}

/* ---------- Escrita ---------- */
// Um texto que começa como fórmula recebe um apóstrofo, para a planilha não executá-lo. A importação retira o apóstrofo.
const seguro = (v) => { if (typeof v === 'number') return String(v); const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
export const escreverCsv = (colunas, linhas) => '\ufeff' + [colunas, ...linhas].map((l) => l.map((v) => '"' + seguro(v).replace(/"/g, '""') + '"').join(';')).join('\r\n');

const xml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const coluna = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
export function escreverXlsx(nome, colunas, linhas) {
  const cel = (v, r, c, estilo = '') => (v == null || v === '' ? '' : typeof v === 'number' ? `<c r="${coluna(c)}${r}"${estilo}><v>${v}</v></c>` : `<c r="${coluna(c)}${r}" t="inlineStr"${estilo}><is><t xml:space="preserve">${xml(String(v).slice(0, 32000))}</t></is></c>`);
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org', folha = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const partes = {
    '[Content_Types].xml': `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${folha}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${folha}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${folha}.styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${xml(nome.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${i ? 18 : 36}" customWidth="1"/>`).join('')}</cols><sheetData>${[colunas, ...linhas].map((l, r) => `<row r="${r + 1}">${l.map((v, c) => cel(v, r + 1, c, r ? '' : ' s="1"')).join('')}</row>`).join('')}</sheetData></worksheet>`
  };
  const corpo = [], central = []; let pos = 0;
  for (const [n, t] of Object.entries(partes)) {
    const cru = Buffer.from(cab + t), dados = zlib.deflateRawSync(cru), nomeB = Buffer.from(n), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x21, 8);
    h.writeUInt32LE(zlib.crc32(cru), 10); h.writeUInt32LE(dados.length, 14); h.writeUInt32LE(cru.length, 18); h.writeUInt16LE(nomeB.length, 22);
    const fim = Buffer.alloc(14); fim.writeUInt32LE(pos, 10);
    corpo.push(Buffer.from('504b0304', 'hex'), h, nomeB, dados); central.push(Buffer.from('504b01021400', 'hex'), h, fim.subarray(0, 14), nomeB);
    pos += 30 + nomeB.length + dados.length;
  }
  const c = Buffer.concat(central), f = Buffer.alloc(22), n = Object.keys(partes).length;
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(n, 8); f.writeUInt16LE(n, 10); f.writeUInt32LE(c.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...corpo, c, f]);
}
