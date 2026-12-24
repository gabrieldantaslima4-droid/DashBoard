/* Leitura do Excel antigo (.xls, 97 a 2003 e versão 95), sem dependências: abre o contêiner OLE e percorre os registros BIFF. */
const FIM = 0xfffffffa, ERRO = () => new Error('xls');

/* O .xls é um pequeno sistema de arquivos. Devolve o conteúdo do fluxo pedido. */
function fluxo(b, nomes) {
  const setor = 1 << b.readUInt16LE(30), mini = 1 << b.readUInt16LE(32), corte = b.readUInt32LE(56), porSetor = setor / 4;
  if (![512, 4096].includes(setor) || mini !== 64) throw ERRO();
  const ler = (n) => b.subarray((n + 1) * setor, (n + 2) * setor), fat = [], difat = [];
  for (let i = 0; i < 109; i++) difat.push(b.readUInt32LE(76 + i * 4));
  for (let s = b.readUInt32LE(68), n = 0; s < FIM && n < 1000; n++) { const x = ler(s); for (let i = 0; i < porSetor - 1; i++) difat.push(x.readUInt32LE(i * 4)); s = x.readUInt32LE(setor - 4); }
  for (const s of difat) if (s < FIM) { const x = ler(s); for (let i = 0; i + 4 <= x.length; i += 4) fat.push(x.readUInt32LE(i)); }
  const seguir = (inicio, tabela, pegar) => { const p = []; for (let s = inicio, n = 0; s < FIM; s = tabela[s]) { if (s === undefined || n++ > tabela.length) throw ERRO(); p.push(pegar(s)); } return Buffer.concat(p); };
  const pasta = seguir(b.readUInt32LE(48), fat, ler), entradas = [];
  for (let p = 0; p + 128 <= pasta.length; p += 128) { const t = pasta.readUInt16LE(p + 64); if (pasta[p + 66]) entradas.push({ nome: pasta.toString('utf16le', p, p + Math.max(0, Math.min(t, 64) - 2)), tipo: pasta[p + 66], inicio: pasta.readUInt32LE(p + 116), tamanho: pasta.readUInt32LE(p + 120) }); }
  const e = entradas.find((x) => x.tipo === 2 && nomes.includes(x.nome)), raiz = entradas.find((x) => x.tipo === 5);
  if (!e) throw ERRO();
  if (e.tamanho >= corte) return seguir(e.inicio, fat, ler).subarray(0, e.tamanho);
  const pequeno = seguir(raiz.inicio, fat, ler), cru = seguir(b.readUInt32LE(60), fat, ler), mfat = Array.from({ length: cru.length / 4 }, (_, i) => cru.readUInt32LE(i * 4));
  return seguir(e.inicio, mfat, (n) => pequeno.subarray(n * mini, (n + 1) * mini)).subarray(0, e.tamanho);
}

const w1252 = new TextDecoder('windows-1252');
const letras = (b, largo) => (largo ? b.toString('utf16le') : b.toString('latin1'));
const rk = (n) => { let v; if (n & 2) v = n >> 2; else { const f = Buffer.alloc(8); f.writeInt32LE(n & ~3, 4); v = f.readDoubleLE(0); } return n & 1 ? v / 100 : v; };
const real = (v) => (Number.isFinite(v) ? String(Number(v.toPrecision(15))) : '');

/* Tabela de textos. Um texto pode começar em um registro e terminar no seguinte, que recomeça com um byte dizendo a largura das letras. */
function textos(partes) {
  let k = 0, p = 0; const r = [], quantos = partes[0].readUInt32LE(4); p = 8;
  const virar = () => { if (p >= partes[k].length) { k++; p = 0; if (k >= partes.length) throw ERRO(); } };
  const pular = (n) => { while (n > 0) { virar(); const x = Math.min(n, partes[k].length - p); p += x; n -= x; } };
  for (let i = 0; i < quantos && i < 2e6; i++) {
    if (p >= partes[k].length && k === partes.length - 1) break;
    virar(); let n = partes[k].readUInt16LE(p), marcas = partes[k][p + 2], t = ''; p += 3;
    const formatos = marcas & 8 ? partes[k].readUInt16LE(p) : 0; if (marcas & 8) p += 2;
    const extra = marcas & 4 ? partes[k].readUInt32LE(p) : 0; if (marcas & 4) p += 4;
    while (n > 0) {
      if (p >= partes[k].length) { virar(); marcas = partes[k][p++]; }
      const largo = marcas & 1, cabe = Math.min(n, Math.floor((partes[k].length - p) / (largo ? 2 : 1))); if (!cabe) throw ERRO();
      t += letras(partes[k].subarray(p, p + cabe * (largo ? 2 : 1)), largo); p += cabe * (largo ? 2 : 1); n -= cabe;
    }
    pular(formatos * 4 + extra); r.push(t);
  }
  return r;
}

export function lerXls(bytes, { maxLinhas = 20050, maxColunas = 300 } = {}) {
  const b = fluxo(bytes, ['Workbook', 'Book']), abas = []; let comuns = [], novo = true;
  const registro = (p) => (p + 4 <= b.length ? { tipo: b.readUInt16LE(p), d: b.subarray(p + 4, p + 4 + b.readUInt16LE(p + 2)), fim: p + 4 + b.readUInt16LE(p + 2) } : null);
  const texto = (d, p) => { const n = d.readUInt16LE(p); return novo ? letras(d.subarray(p + 3, p + 3 + n * (d[p + 2] & 1 ? 2 : 1)), d[p + 2] & 1) : w1252.decode(d.subarray(p + 2, p + 2 + n)); };
  for (let p = 0, x; (x = registro(p)); p = x.fim) {
    if (x.tipo === 0x809) novo = x.d.readUInt16LE(0) >= 0x600;
    else if (x.tipo === 0x2f) throw Object.assign(ERRO(), { protegido: true });
    else if (x.tipo === 0x85 && x.d[5] === 0) { const n = x.d[6]; abas.push({ inicio: x.d.readUInt32LE(0), nome: novo ? letras(x.d.subarray(8, 8 + n * (x.d[7] & 1 ? 2 : 1)), x.d[7] & 1) : w1252.decode(x.d.subarray(7, 7 + n)) }); }
    else if (x.tipo === 0xfc) { const partes = [x.d]; for (let y; (y = registro(x.fim))?.tipo === 0x3c; x = y) partes.push(y.d); comuns = textos(partes); }
    else if (x.tipo === 0x0a) break;
  }
  if (!abas.length) throw ERRO();
  return abas.slice(0, 30).map((aba) => {
    const linhas = []; let nivel = 0, espera = null;
    const por = (l, c, v) => { if (l < maxLinhas && c < maxColunas) (linhas[l] ??= [])[c] = v; };
    for (let p = aba.inicio, x; (x = registro(p)); p = x.fim) {
      const { tipo, d } = x;
      if (tipo === 0x809) { nivel++; continue; }
      if (tipo === 0x0a) { if (--nivel <= 0) break; continue; }
      if (nivel > 1) continue; // gráficos embutidos têm os próprios registros
      if (tipo === 0xfd) por(d.readUInt16LE(0), d.readUInt16LE(2), comuns[d.readUInt32LE(6)] ?? '');
      else if (tipo === 0x204 || tipo === 0xd6) por(d.readUInt16LE(0), d.readUInt16LE(2), texto(d, 6));
      else if (tipo === 0x27e) por(d.readUInt16LE(0), d.readUInt16LE(2), real(rk(d.readInt32LE(6))));
      else if (tipo === 0xbd) for (let i = 4, c = d.readUInt16LE(2); i + 6 <= d.length - 2; i += 6, c++) por(d.readUInt16LE(0), c, real(rk(d.readInt32LE(i + 2))));
      else if (tipo === 0x203) por(d.readUInt16LE(0), d.readUInt16LE(2), real(d.readDoubleLE(6)));
      else if (tipo === 0x205) por(d.readUInt16LE(0), d.readUInt16LE(2), d[7] ? '' : d[6] ? 'true' : 'false');
      else if (tipo === 0x06) {
        const l = d.readUInt16LE(0), c = d.readUInt16LE(2);
        if (d.readUInt16LE(12) !== 0xffff) por(l, c, real(d.readDoubleLE(6))); else if (d[6] === 0) espera = [l, c]; else if (d[6] === 1) por(l, c, d[8] ? 'true' : 'false');
      } else if (tipo === 0x207 && espera) { por(...espera, texto(d, 0)); espera = null; }
    }
    return { nome: aba.nome, linhas: Array.from(linhas, (l) => Array.from(l || [], (c) => c ?? '')) };
  });
}
