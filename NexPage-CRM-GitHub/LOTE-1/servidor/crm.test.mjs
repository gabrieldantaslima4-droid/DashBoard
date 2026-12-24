/* npm test. Cada teste usa um banco próprio em pasta temporária: os dados reais não são tocados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { iniciar } from './local.mjs';
import { telefone, url, deLinha, mapear, pontuar, local, PONTUACAO_PADRAO } from './regras.mjs';
import { lerArquivo, lerXlsx, lerCsv, escreverXlsx, escreverCsv } from './planilha.mjs';
import { criarClassificador } from './categorias.mjs';
import { analisarSite, ipPublico } from './analise.mjs';

// O CRM original tem leads reais e não vai para o repositório. Sem ele, os testes usam uma versão com empresas fictícias.
const REAL = path.resolve(import.meta.dirname, '..', 'index.html'), ORIGINAL = process.env.TESTE_FICTICIO !== '1' && fs.existsSync(REAL) ? REAL : path.join(import.meta.dirname, 'testes', 'original-ficticio.html'), SENHA = 'senha-de-teste-123';
async function crm(t, { origem = 'nenhum', entrar = true, ...resto } = {}) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'nexpage-crm-teste-')), s = await iniciar({ porta: 0, dados, origem, ...resto });
  let aberto = true; const fechar = async () => { if (aberto) { aberto = false; await s.fechar(); } };
  t.after(async () => { await fechar(); fs.rmSync(dados, { recursive: true, force: true }); });
  const cliente = () => {
    let cookie = '';
    const c = async (metodo, rota, corpo, extra = {}) => {
      const bin = Buffer.isBuffer(corpo), r = await fetch(s.endereco + '/api' + rota, { method: metodo, headers: { ...(cookie ? { cookie } : {}), ...(metodo === 'GET' ? {} : { 'x-crm': '1', 'content-type': bin ? 'application/octet-stream' : 'application/json' }), ...extra }, body: metodo === 'GET' ? undefined : bin ? corpo : JSON.stringify(corpo || {}) });
      const novo = r.headers.get('set-cookie'); if (novo) cookie = novo.split(';')[0];
      const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, bytes: b, headers: r.headers, get dados() { return JSON.parse(b.toString()); } };
    };
    c.ok = async (...a) => { const r = await c(...a); assert.equal(r.status, 200, r.bytes.toString().slice(0, 300)); return r.dados; };
    // Rotas com andamento: uma linha JSON por passo; a última traz o resultado ou o erro.
    c.fluxo = async (rota, corpo) => { const r = await c('POST', rota, corpo); if (r.status !== 200) return { status: r.status, ...r.dados }; const l = r.bytes.toString().trim().split('\n').map((x) => JSON.parse(x)); return { status: 200, ...l.pop(), passos: l }; };
    return c;
  };
  const api = cliente();
  if (entrar) await api.ok('POST', '/configurar', { login: 'gestor', nome: 'Gestor', senha: SENHA });
  return { ...s, dados, api, cliente, fechar };
}
const seg = async (api, nome) => (await api.ok('GET', '/base')).segmentos.find((s) => s.nome === nome);
const importar = async (api, nome, bytes, segmento_id, extra = {}) => {
  const lista = Array.isArray(bytes) ? bytes : [[nome, bytes]], leituras = []; for (const [n, b] of lista) leituras.push(await api.ok('POST', '/importar/ler?nome=' + encodeURIComponent(n), b));
  const pedido = { fontes: leituras.flatMap((l) => l.folhas.map((f) => ({ id: l.id, folha: f.indice, mapa: f.mapa }))), segmento_id, ...extra }, a = await api.fluxo('/importar/analisar', pedido); assert.ok(a.fim, a.erro);
  return { leitura: leituras[0], previa: a.fim, passos: a.passos, pedido, gravar: async (mais = {}) => { const r = await api.fluxo('/importar/gravar', { ...pedido, ...mais }); assert.ok(r.fim, r.erro); return r.fim; } };
};

test('migração: os 54 registros chegam iguais ao que o CRM original mostra', async (t) => {
  const { api, db } = await crm(t, { origem: ORIGINAL });
  // Executa no isolamento do vm só o trecho do original que interpreta os registros.
  const linhas = fs.readFileSync(ORIGINAL, 'utf8').split(/\r?\n/), a = linhas.findIndex((l) => l.startsWith('const RAW=')), b = linhas.findIndex((l) => l.startsWith('const by='));
  const antigo = JSON.parse(vm.runInNewContext(linhas.slice(a, b).join('\n') + ';JSON.stringify({RAW,L})', { document: {}, URL }));
  assert.equal(antigo.L.length, 54);
  assert.equal((await api.ok('GET', '/leads?por=200')).total, 54);
  const padaria = await seg(api, 'Padarias e confeitarias'); assert.equal(padaria.total, 54);
  for (const x of antigo.L) {
    const e = db.um('SELECT * FROM empresas WHERE cid = ?', x.id), l = (n) => x.links.find((k) => k.t === n)?.u || '';
    assert.ok(e, x.name);
    assert.deepEqual([e.nome, e.endereco, e.cidade, e.uf, e.telefone, e.avaliacoes || 0, e.nota || 0, e.site, e.instagram, e.facebook, e.tiktok, e.outro_link, e.maps, e.foto, e.place_id, e.plus_code, !!e.whatsapp],
      [x.name, x.addr, x.city, x.uf, x.phone, x.rev, x.rate, x.site, l('Instagram'), l('Facebook'), l('TikTok'), l('Link da bio') || l('Pedidos 99'), x.maps, x.photo, x.place, x.plus, x.mobile], x.name);
    assert.deepEqual(JSON.parse(e.categorias), x.cats); assert.deepEqual(JSON.parse(e.horarios), x.hours);
    assert.deepEqual(JSON.parse(e.original), antigo.RAW[x.i], 'a linha original fica guardada inteira');
  }
  assert.equal((await api.ok('GET', '/painel')).situacao.sem_site, antigo.L.filter((x) => !x.site).length);
});

test('migração roda uma vez só, mesmo depois de reiniciar ou apagar empresas', async (t) => {
  const s = await crm(t, { origem: ORIGINAL }); assert.equal(s.migrados, 54);
  s.db.rodar('DELETE FROM empresas'); await s.fechar();
  const de_novo = await iniciar({ porta: 0, dados: s.dados, origem: ORIGINAL });
  try { assert.equal(de_novo.migrados, null); assert.equal(de_novo.db.um('SELECT COUNT(*) AS n FROM empresas').n, 0); } finally { await de_novo.fechar(); }
});

test('backup do CRM antigo traz status, notas, favoritos e datas sem desfazer o que já andou', async (t) => {
  const { api, db } = await crm(t, { origem: ORIGINAL }), [a, b] = db.todos('SELECT id, cid FROM empresas ORDER BY id LIMIT 2');
  await api.ok('PATCH', '/leads/' + b.id, { status: 'negociacao' });
  const r = await api.ok('POST', '/importar/antigo', { [a.cid]: { s: 2, n: 'Falei com a dona', d: '2027-01-10', f: 1 }, [b.cid]: { s: 1, n: 'nota', d: '', f: 0 }, 99999999: { s: 1 } });
  assert.deepEqual(r, { encontradas: 3, atualizadas: 2, sem_empresa: 1 });
  const x = await api.ok('GET', '/leads/' + a.id); assert.deepEqual([x.status, x.observacoes, x.proximo_contato, x.favorito], ['interessado', 'Falei com a dona', '2027-01-10', 1]);
  assert.equal((await api.ok('GET', '/leads/' + b.id)).status, 'negociacao');
  assert.equal((await api('POST', '/importar/antigo', { nada: 1 })).status, 400);
});

test('telefones, links e endereços', () => {
  assert.deepEqual(telefone('(51) 99999-2018'), { texto: '(51) 99999-2018', digitos: '5551999992018', celular: true });
  assert.equal(telefone('+55 51 3300-1311').texto, '(51) 3300-1311'); assert.equal(telefone('(55) 99999-1234').digitos, '5555999991234');
  assert.equal(telefone('0800 123 4567').celular, false); assert.equal(telefone('+351 912 345 678').digitos, '351912345678');
  for (const ruim of ['123', 'abc', '(00) 1234-5678', '(51) 1234-5678', '']) assert.equal(telefone(ruim), null, ruim);
  assert.equal(url('www.loja.com.br'), 'http://www.loja.com.br');
  for (const ruim of ['javascript:alert(1)', 'data:text/html,x', 'loja', 'http://', 'https://a:b@x.com', 'ftp://x.com']) assert.equal(url(ruim), '', ruim);
  assert.deepEqual(local('R. A, 1 - Centro, Osasco - SP, 06000-000, Brasil'), { cidade: 'Osasco', uf: 'SP', pais: 'Brasil' });
  assert.equal(local('Rua X, Centro').pais, '');
});

test('dado que não veio não vira informação', () => {
  const linha = { Name: 'X', Website: '[A processar] Transfira o ficheiro', Instagram: '[A processar] x', 'Average Rating': '' }, { empresa: e } = deLinha(linha, mapear(Object.keys(linha)));
  assert.deepEqual([e.site, e.site_conhecido, e.redes_conhecidas, e.nota, e.avaliacoes], ['', 0, 0, null, null]);
  const p = pontuar(e); assert.equal(p.motivos.find((m) => m.id === 'site').pontos, null); assert.equal(p.faixa, 'Baixa');
  const r = { Name: 'Y', Website: 'https://www.instagram.com/y' }, y = deLinha(r, mapear(Object.keys(r))).empresa;
  assert.deepEqual([y.site, y.instagram, y.site_conhecido], ['', 'https://www.instagram.com/y', 1]);
  const s = { Name: 'Z', Website: 'notaurl' }, z = deLinha(s, mapear(Object.keys(s))); assert.equal(z.empresa.site_conhecido, 0); assert.equal(z.avisos.length, 1);
});

test('filtros por grupo de etapas batem com os números do dashboard', async (t) => {
  const { api, db } = await crm(t, { origem: ORIGINAL }), ids = db.todos('SELECT id FROM empresas ORDER BY id LIMIT 4').map((x) => x.id);
  for (const [i, status] of ['contatado', 'interessado', 'negociacao', 'fechado'].entries()) await api.ok('PATCH', '/leads/' + ids[i], { status });
  const p = (await api.ok('GET', '/painel')).situacao;
  assert.deepEqual([p.contatadas, p.negociacao, p.fechados], [4, 2, 1]);
  assert.equal((await api.ok('GET', '/leads?st=contatadas')).total, 4); assert.equal((await api.ok('GET', '/leads?st=negociando')).total, 2);
});

test('pontuação: limites, qualidade do site e pesos personalizados', async (t) => {
  const cheio = { site: '', site_conhecido: 1, avaliacoes: 5000, nota: 4.8, whatsapp: '5551999999999', digitos: '5551999999999', instagram: 'x', redes_conhecidas: 1 };
  assert.deepEqual([pontuar(cheio).pontos, pontuar(cheio).faixa], [100, 'Alta']);
  const com = { ...cheio, site: 'http://x.com' }; assert.equal(pontuar(com).pontos, 60);
  assert.equal(pontuar({ ...com, qualidade_site: 0 }).pontos, 85); assert.equal(pontuar({ ...com, qualidade_site: 100 }).pontos, 60);
  for (const pontos of [89, 90, 59, 60]) { const c = { ...PONTUACAO_PADRAO, pesos: { site: pontos, qualidade: 0, avaliacoes: 0, nota: 0, contato: 100 - pontos, redes: 0 } }; const r = pontuar({ site: '', site_conhecido: 1 }, c); assert.deepEqual([r.pontos, r.faixa], [pontos, pontos >= 90 ? 'Alta' : pontos >= 60 ? 'Média' : 'Baixa']); }
  const { api, db } = await crm(t, { origem: ORIGINAL }), antes = db.um('SELECT SUM(pontos) AS n FROM empresas').n;
  await api.ok('PUT', '/pontuacao', { ...PONTUACAO_PADRAO, pesos: { site: 10, qualidade: 5, avaliacoes: 60, nota: 10, contato: 15, redes: 5 } });
  assert.notEqual(db.um('SELECT SUM(pontos) AS n FROM empresas').n, antes, 'mudar os pesos recalcula tudo');
  assert.equal((await api('PUT', '/pontuacao', { ...PONTUACAO_PADRAO, alta: 50 })).status, 400);
});

test('CSV, XLSX e JSON são lidos do mesmo jeito, com acentos, aspas e quebras de linha', () => {
  const cab = ['Nome', 'Telefone', 'Observações'], l = [['Pão & "Cia"; Ltda', '(51) 3300-1311', 'linha 1\nlinha 2'], ['=SOMA(1)', '+55 51 99999-2018', '']];
  const csv = lerArquivo('a.csv', Buffer.from(escreverCsv(cab, l))).folhas[0], xlsx = lerArquivo('a.xlsx', escreverXlsx('Leads', cab, l)).folhas[0], json = lerArquivo('a.json', Buffer.from(JSON.stringify(l.map((x) => Object.fromEntries(cab.map((c, i) => [c, x[i]])))))).folhas[0];
  for (const f of [csv, xlsx, json]) { assert.equal(f.linhas.length, 2); assert.equal(f.linhas[0].Nome, 'Pão & "Cia"; Ltda'); assert.equal(f.linhas[0]['Observações'], 'linha 1\nlinha 2'); assert.equal(deLinha(f.linhas[1], mapear(f.colunas)).empresa.nome, '=SOMA(1)'); }
  assert.equal(lerArquivo('b.csv', Buffer.from('Nome;Cidade\r\nPadaria S\xe3o Jos\xe9;Bras\xedlia\r\n', 'latin1')).folhas[0].linhas[0].Nome, 'Padaria São José');
  assert.deepEqual(lerCsv('a\tb\n1\t"x\ty"'), [['a', 'b'], ['1', 'x\ty']]);
  for (const ruim of [Buffer.from('PK\x03\x04lixo'), Buffer.from('{"a":1}'), Buffer.alloc(0), Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(2000, 7)])]) assert.throws(() => lerArquivo('x', ruim), { status: 400 });
  assert.equal(lerXlsx(escreverXlsx('Aba', ['a'], [[1.5]]))[0].linhas[1][0], '1.5');
});

test('importação: prévia, duplicadas, validação, atualização e segmentos independentes', async (t) => {
  const { api } = await crm(t), pets = await seg(api, 'Pet shops'), bar = await seg(api, 'Barbearias');
  const csv = 'Name,Fulladdress,Phone,Website,Average Rating,Review Count,Cid\n"Pet A","R. 1, 2 - Centro, Osasco - SP, Brasil",+55 11 99999-1111,,4.8,120,11111111111\n"Pet A","R. 1, 2 - Centro, Osasco - SP, Brasil",+55 11 99999-1111,,4.8,120,11111111111\n"Pet B","R. 9, 2 - Centro, Osasco - SP, Brasil",123,javascript:alert(1),9,abc,22222222222\n,,,,,,\n,"sem nome",,,,,33333333333\n';
  const i = await importar(api, 'pets.csv', Buffer.from(csv), pets.id);
  assert.deepEqual(i.previa.contagem, { nova: 2, existente: 0, repetida: 1, lixeira: 0, invalida: 1, com_avisos: 1, atualizar: 0, sem_site: 2 });
  assert.deepEqual([...new Set(i.passos.map((p) => p.etapa))], ['empresas', 'segmentos', 'duplicados', 'oportunidades']); assert.ok(i.passos.filter((p) => p.feitos === p.total).length === 4);
  assert.equal(i.previa.amostra.find((x) => x.nome === 'Pet B').avisos.length, 4);
  assert.equal((await api.ok('GET', '/leads')).total, 0, 'a prévia não grava');
  const r = await i.gravar(); assert.deepEqual([r.novas, r.atualizadas, r.ignoradas], [2, 0, 2]);
  const a = (await api.ok('GET', '/leads?q=pet a')).itens[0]; assert.deepEqual([a.cidade, a.uf, a.whatsapp, a.segmento_id], ['Osasco', 'SP', '5511999991111', pets.id]);
  await api.ok('PATCH', '/leads/' + a.id, { status: 'reuniao', observacoes: 'minha nota', favorito: 1 });

  // A mesma empresa, enviada para outro segmento, é atualizada onde está e mantém o trabalho comercial.
  const j = await importar(api, 'b.csv', Buffer.from('Nome;Cidade;UF;Telefone;Site;Status;Avaliações\nPET A;Osasco;SP;(11) 99999-1111;www.peta.com.br;Novo;1.250\n'), bar.id);
  assert.equal(j.previa.contagem.existente, 1); assert.match(j.previa.amostra[0].motivo, /Pet shops/);
  assert.equal((await j.gravar()).atualizadas, 1);
  const d = await api.ok('GET', '/leads/' + a.id); assert.deepEqual([d.status, d.observacoes, d.favorito, d.site, d.avaliacoes, d.segmento_id, d.nota], ['reuniao', 'minha nota', 1, 'http://www.peta.com.br', 1250, pets.id, 4.8]);
  assert.equal((await api.ok('GET', '/leads?segmento=' + bar.id)).total, 0); assert.equal((await api.ok('GET', '/leads?segmento=' + pets.id)).total, 2); assert.equal((await api.ok('GET', '/leads')).total, 2);
  assert.equal((await api('POST', '/importar/gravar', j.pedido)).status, 410, 'o mesmo arquivo não grava duas vezes');
  assert.equal(d.nome, 'Pet A', 'completar não troca o que já estava preenchido');

  // Unidades com o mesmo telefone e identificadores diferentes continuam separadas.
  const k = await importar(api, 'c.csv', Buffer.from('Name,Phone,Cid\nPet A Filial,+55 11 99999-1111,44444444444\n'), pets.id); assert.equal(k.previa.contagem.nova, 1);
  assert.equal((await api('POST', '/leads', { nome: 'Outro', telefone: '11 99999-1111', segmento_id: bar.id })).status, 409);
  await api.ok('POST', '/leads', { nome: 'Outro', telefone: '11 99999-1111', segmento_id: bar.id, forcar: true });
});

test('XLS, TSV, TXT, JSON aninhado e planilhas com título ou sem cabeçalho', () => {
  const xls = zlib.inflateRawSync(Buffer.from('7ZdBaFRHGMd/Mzu7+3Zj1rcbNSZN2seDVtso7ma7NlLUNfYQhKbWLRSkoBtcs8FNnmxWoTdp660FwasXj9KD9tJC6SE99VJpsSd7ipVS6KkFe0uzZb63uzxDhajFquQPM+z838x8wzf/7/tmf/whu3z1i+E7rMEBYqy2UyQinAJ0d+CGY9tW2+12l25v4JnC3+12e7XTDBAHufPVCL/Rnu9mYzoGRO8/CThACkgDfcAmoB/IAJvDFEAWyAEDwBZgK7ANGAS2A0PAMPACMAKMbmjrqWrHeDwY4qqbS9Q611itXUh2a0qFOkWKtDhC6aHt59BiX3dqz/rPHeJ9ApqcYYaAgDOPbL+L9ayxfvKT/Gd4WPtRvDG+d/xxbKccFxJxZpo3k6klRSIJd9DcMN/KW+EX4APO2nxSqReLrSMVnggm5QxVZc+wpGC/Mig0V9BkGZKz5aQfkP66zPxG+v2S0eBkc+mtic6N3VNlmfeZ9L70GTSKr2TNz8IUGOYPWXGpEwxxdYgmc1Rp8KIpMcF2lE96eqqyh77pqYqHT506PpOnfeaZxydxzGeRRXxufWi/L0tqhXtrrneDf7L8WpyUq7/ICO/anEZaHabBHDUWaFFjEY+7XCTHYCIUwzuco0WTKp9iBalYkTIbIt0LKPe+gOoXoW1Cc4rN8jsrcnNxWLn25623Z44ePCH8a8KPSf+RMBci+38s/CfhI15nIonQln2js52XvUFNEzBPDaOHRP/WlHqPGg1qnCZgQT5m5S9Bb0WLKkaPSo53SaMOcV6kbwPgN/4Snxi9Vey6JOyEGWo0aRFg9JuSG12GUJMEnKNBlQVmZYr1q8d31DjFHA05iccreByW/Y0eE4+6ZFFjUlM8Cni8zjgee5nAoyRsnjwxnZGM4HLze4tcOWRi8q4Bpi6X49pByVEVRr/UcXof6ih3CfAY8X6ixRzzBIx6Rr8sPnfJoHZSosCreBQpsY8iuylQpEBBbGuxHWJLOWR6tlk+aG1rsW2vZlCqpksS9Wtt1+zt/Er+8/zv+ZW80SliYhOU3SUW2cVZOqBzfCniK0eE+7UatLfzb2qddQaYdaLFWjJZ3dlB3bm/hoswTIQwMvo/VKx7hfUBKu7rKEuhjvMgp/QTJxKij+oK1QusNE87/gE=', 'base64')), x = lerArquivo('a.xls', xls);
  assert.equal(x.formato, 'XLS'); assert.deepEqual(x.folhas.map((f) => f.nome), ['Clientes ã', 'Outra']); assert.deepEqual(x.folhas[0].linhas[0], { Nome: 'Boulangerie Çedille & Cia', Telefone: '+33 1 42 68 53 00', Nota: '4.7', 'Avaliações': '1234', Aberto: 'true' }); assert.equal(x.folhas[0].linhas[2].Nome, '日本ベーカリー');
  assert.equal(lerArquivo('a.xls', Buffer.from('<html><table><tr><th>Nome</th><th>Cidade</th></tr><tr><td>P&atilde; &amp; Cia</td><td>Osasco</td></tr></table></html>')).folhas[0].linhas[0].Cidade, 'Osasco');
  assert.deepEqual([lerArquivo('a.tsv', Buffer.from('Name\tCity\nA, B; C\tParis')).formato, lerArquivo('a.tsv', Buffer.from('Name\tCity\nA, B; C\tParis')).folhas[0].linhas[0].Name], ['TSV', 'A, B; C']);
  const fichas = lerArquivo('a.txt', Buffer.from('Nome: Barbearia X\nTelefone: (51) 3300-1311\nSite: https://x.com.br\n\nNome: Barbearia Y\nCidade: Osasco\n')).folhas[0]; assert.equal(fichas.linhas.length, 2); assert.equal(fichas.linhas[0].Site, 'https://x.com.br');
  assert.equal(lerArquivo('a.txt', Buffer.from('Nome|Cidade\nA|B\nC|D')).folhas[0].linhas[1].Cidade, 'D');
  const comTitulo = lerArquivo('a.csv', Buffer.from('Relatório de clientes, 2026\n\nNome;Telefone;Cidade\nA;(51) 3300-1311;"Rua, 1"\nB;;C\n')).folhas[0]; assert.deepEqual([comTitulo.colunas, comTitulo.primeira, comTitulo.linhas.length], [['Nome', 'Telefone', 'Cidade'], 4, 2]);
  const semCab = lerArquivo('a.csv', Buffer.from('Padaria A,(51) 3300-1311,https://instagram.com/a\nPadaria B,(51) 3593-1312,https://instagram.com/b\n')).folhas[0]; assert.equal(semCab.linhas.length, 2, 'a primeira linha não vira cabeçalho'); assert.deepEqual(mapear(semCab.colunas, semCab.linhas), { telefone: 'Coluna 2', instagram: 'Coluna 3' });
  const j = lerArquivo('a.json', Buffer.from(JSON.stringify({ data: { items: [{ title: 'A', location: { lat: -23.5, lng: -46.6 }, openingHours: [{ day: 'Monday', hours: '9 AM to 6 PM' }] }] } }))).folhas[0], e = deLinha(j.linhas[0], mapear(j.colunas, j.linhas)).empresa; assert.deepEqual([e.nome, e.latitude, e.longitude, e.horarios], ['A', -23.5, -46.6, [['segunda-feira', '9 AM to 6 PM']]]);
});

test('colunas em inglês, francês e espanhol, telefones e endereços de outros países', () => {
  const ler = (o) => { const c = Object.keys(o); return deLinha(o, mapear(c, [o])).empresa; };
  const fr = ler({ "Nom de l'entreprise": 'Boulangerie du Coin', Catégorie: 'Boulangerie', 'Adresse complète': '10 Rue de Rivoli, 75001 Paris, France', Téléphone: '01 42 68 53 00', 'Site web': 'https://coin.fr', Note: '4,6', "Nombre d'avis": '1 234', "Horaires d'ouverture": 'lundi: 7h-19h; mardi: 7h-19h', 'Page Facebook': 'https://facebook.com/coin' });
  assert.deepEqual([fr.nome, fr.categorias, fr.cidade, fr.pais, fr.digitos, fr.telefone, fr.site, fr.nota, fr.avaliacoes, fr.facebook, fr.horarios.length], ['Boulangerie du Coin', ['Boulangerie'], 'Paris', 'França', '33142685300', '+33 142 685 300', 'https://coin.fr', 4.6, 1234, 'https://facebook.com/coin', 2]);
  const es = ler({ 'Nombre del negocio': 'Peluquería Sol', Rubro: 'Peluquería', Dirección: 'C. Mayor, 5, 28013 Madrid, España', 'Número de teléfono': '+34 912 345 678', 'Página web': 'instagram.com/sol', Calificación: '4.8', Reseñas: '87', 'Correo electrónico': 'a@sol.es', Coordenadas: '40.4168, -3.7038' });
  assert.deepEqual([es.nome, es.cidade, es.pais, es.digitos, es.site, es.instagram, es.nota, es.avaliacoes, es.emails, es.latitude], ['Peluquería Sol', 'Madrid', 'Espanha', '34912345678', '', 'http://instagram.com/sol', 4.8, 87, ['a@sol.es'], 40.4168]);
  const en = ler({ 'Company Name': 'Joe Barber', 'Business Type': 'Barber shop', 'Full Address': '12 Main St, Miami, FL 33101, USA', 'Phone Number': '(305) 555-1234', URL: 'https://joe.com', 'Reviews Count': '90', Link: 'https://www.google.com/maps/place/x/@25.77,-80.19,17z' });
  assert.deepEqual([en.cidade, en.uf, en.pais, en.telefone, en.site, en.maps.includes('maps'), en.latitude], ['Miami', 'FL', 'Estados Unidos', '+1 305 555 1234', 'https://joe.com', true, 25.77]);
  const partes = ler({ Nome: 'A', Rua: 'R. das Flores', Número: '10', Bairro: 'Centro', Cidade: 'Osasco', UF: 'sp', CEP: '06000-000' }); assert.equal(partes.endereco, 'R. das Flores, 10 - Centro, Osasco - sp, 06000-000'); assert.equal(partes.uf, 'SP');
  assert.equal(telefone('912 345 678', 'Portugal').digitos, '351912345678'); assert.equal(telefone('912 345 678'), null, 'sem país informado, não adivinha');
  for (const [u, tipo] of [['https://www.instagram.com/x', 'instagram'], ['https://linktr.ee/x', 'Link da bio'], ['https://x.com/loja', 'X'], ['https://www.ifood.com.br/x', 'iFood'], ['https://goo.gl/maps/x', 'Página do Google'], ['https://padariax.com', 'site']]) assert.equal(deLinha({ Nome: 'A', Site: u }, { nome: 'Nome', site: 'Site' }).empresa.site !== '', tipo === 'site', u);
  // Uma célula de site vazia é "não informado", nunca "confirmado que não tem".
  assert.equal(ler({ Nome: 'A', Site: '' }).site_conhecido, 1); assert.equal(ler({ Nome: 'A', Site: '' }).site, ''); assert.equal(ler({ Nome: 'A' }).site_conhecido, 0);
});

test('classificação: categorias em quatro idiomas, dúvidas e segmentos que ainda não existem', async (t) => {
  const { api } = await crm(t), c = criarClassificador((await api.ok('GET', '/base')).segmentos), de = (categorias, nome = 'X', dica = '') => { const r = c({ nome, categorias: [categorias].flat(), segmento: '' }, dica); return [r.segmento?.nome || r.novo?.nome || null, r.confianca]; };
  for (const [cats, nome] of [['Bakery', 'Padarias e confeitarias'], ['Boulangerie', 'Padarias e confeitarias'], ['Panadería', 'Padarias e confeitarias'], ['Barber shop', 'Barbearias'], ['Barbearia', 'Barbearias'], ['Real estate agency', 'Imobiliárias'], ['Inmobiliaria', 'Imobiliárias'], ['Agence immobilière', 'Imobiliárias'], ['Gym', 'Academias'], ['Salle de sport', 'Academias'], ['Restaurant', 'Restaurantes e pizzarias'], ['Pizzaria', 'Restaurantes e pizzarias'], ['Hamburger restaurant', 'Hamburguerias'], ['Dental clinic', 'Clínicas odontológicas'], ['Dentista', 'Clínicas odontológicas'], ['Hair salon', 'Salões de beleza'], ['Auto repair shop', 'Oficinas automotivas'], ['Oficina mecânica', 'Oficinas automotivas'], ['Hotel', 'Hotéis'], ['Pousada', 'Hotéis'], ['Pet store', 'Pet shops'], ["Women's clothing store", 'Lojas de roupas'], ['Loja de roupas', 'Lojas de roupas']]) assert.deepEqual(de(cats), [nome, 'certa'], cats);
  assert.deepEqual(de(['Padaria', 'Restaurante de café da manhã', 'Lanchonete', 'Restaurante'], 'Padaria Sol'), ['Padarias e confeitarias', 'certa']);
  assert.deepEqual(de(['Padaria', 'Restaurante', 'Pizzaria', 'Lanchonete'], 'Casa Sol'), ['Restaurantes e pizzarias', 'duvida'], 'sinais contrários pedem confirmação');
  assert.deepEqual(de([], 'Barbearia do Zé'), ['Barbearias', 'duvida']); assert.deepEqual(de([], 'Do Zé', 'academias-sp'), ['Academias', 'duvida']); assert.deepEqual(de([], 'Do Zé'), [null, 'nenhuma']);
  assert.deepEqual(de('Farmácia'), ['Farmácias', 'certa']); assert.deepEqual(de('Loja de aquários'), ['Loja de aquários', 'nenhuma']); assert.deepEqual(de(['Establishment'], 'Do Zé'), [null, 'nenhuma']);
});

test('importação global: vários arquivos, distribuição, confirmação das dúvidas e criação de segmento', async (t) => {
  const { api, cliente } = await crm(t), a = Buffer.from('Name,Category,Phone\nCut One,Barber shop,(51) 3300-1311\nPão Bom,Bakery,(51) 3593-1312\nVista Bem,Optician,(51) 3593-1313\nSem Pista,,(51) 3593-1314\n'), b = Buffer.from('Nombre;Rubro;Ciudad;Teléfono\nCUT ONE;Barbería;Porto Alegre;+55 51 3300-1311\nFit Max;Gimnasio;Osasco;+55 11 3300-1311\n');
  const i = await importar(api, '', [['a.csv', a], ['b.csv', b]], null), g = Object.fromEntries(i.previa.grupos.map((x) => [x.novo?.nome || x.chave, x]));
  assert.deepEqual([i.previa.total, i.previa.contagem.nova, i.previa.contagem.repetida], [6, 5, 1], 'a repetida entre arquivos é detectada'); assert.match(i.previa.amostra.find((x) => x.destino === 'repetida').motivo, /a\.csv, linha 2/);
  assert.deepEqual(i.previa.grupos.filter((x) => x.confianca === 'certa').length, 3); assert.equal(g['Óticas'].confianca, 'nenhuma'); assert.equal(g.x.total, 1);
  const semConfirmar = await api.fluxo('/importar/gravar', i.pedido); assert.equal(semConfirmar.fim, undefined); assert.match(semConfirmar.erro, /sem segmento confirmado/); assert.equal((await api.ok('GET', '/leads')).total, 0);
  const destinos = { [g['Óticas'].chave]: { criar: g['Óticas'].novo }, x: { ignorar: true } };
  await api.ok('POST', '/usuarios', { login: 'caio', nome: 'Caio', papel: 'comercial', senha: SENHA }); const caio = cliente(); await caio.ok('POST', '/entrar', { login: 'caio', senha: SENHA });
  const dele = await importar(caio, 'a.csv', a, null); assert.equal((await caio.fluxo('/importar/gravar', { ...dele.pedido, destinos })).status, 403, 'criar segmento é do administrador');
  const r = await i.gravar({ destinos }); assert.deepEqual([r.novas, r.ignoradas], [4, 2]); assert.deepEqual(r.segmentos.map((s) => [s.nome, s.novas, s.criado]).sort(), [['Academias', 1, false], ['Barbearias', 1, false], ['Padarias e confeitarias', 1, false], ['Óticas', 1, true]].sort());
  assert.equal((await seg(api, 'Óticas')).total, 1); assert.equal((await api.ok('GET', '/leads?importacao=' + r.id)).total, 4);
  // Dentro de um segmento, ele é o destino de tudo, e a tela avisa o que parece ser de outro ramo.
  const h = await seg(api, 'Hotéis'), k = await importar(api, 'c.csv', Buffer.from('Name,Category\nH1,Hotel\nB1,Barber shop\n'), h.id); assert.deepEqual([k.previa.outros, k.previa.grupos], [[{ nome: 'Barbearias', total: 1 }], []]); await k.gravar(); assert.equal((await seg(api, 'Hotéis')).total, 2);
});

test('desfazer uma importação não toca no que já existia nem no que recebeu trabalho', async (t) => {
  const { api, db } = await crm(t, { origem: ORIGINAL }), antes = db.todos('SELECT * FROM empresas ORDER BY id'), alvo = antes.find((e) => !e.site && e.digitos && e.cid), s = await seg(api, 'Barbearias');
  await api.ok('PATCH', '/leads/' + alvo.id, { status: 'reuniao', favorito: 1, observacoes: 'nota minha' });
  const csv = `Name,Cid,Website,Review Count,Category\n"${alvo.nome.replace(/"/g, '""')}",${alvo.cid},https://novo-site.com.br,99999,x\nNova A,77777777771,,10,Barber shop\nNova B,77777777772,,10,Barber shop\nNova C,77777777773,,10,Optician\n`;
  const i = await importar(api, 'z.csv', Buffer.from(csv), null), o = i.previa.grupos.find((g) => g.novo), r = await i.gravar({ destinos: { [o.chave]: { criar: o.novo } } }); assert.deepEqual([r.novas, r.atualizadas], [3, 1]);
  const m = await api.ok('GET', '/leads/' + alvo.id); assert.deepEqual([m.site, m.avaliacoes, m.status, m.favorito, m.observacoes], ['https://novo-site.com.br', 99999, 'reuniao', 1, 'nota minha']);
  const b = (await api.ok('GET', '/leads?importacao=' + r.id)).itens.find((x) => x.nome === 'Nova B'); await api.ok('POST', `/leads/${b.id}/contato`, { tipo: 'whatsapp', texto: 'oi' });
  const h = (await api.ok('GET', '/importacoes')).historico; assert.deepEqual(h.map((x) => x.pode_desfazer), [true, false], 'a migração original não pode ser desfeita');
  assert.deepEqual(await api.ok('POST', `/importacoes/${r.id}/desfazer`), { removidas: 2, restauradas: 1, mantidas: 1 });
  const depois = db.um('SELECT * FROM empresas WHERE id = ?', alvo.id); for (const k of ['site', 'site_conhecido', 'avaliacoes', 'pontos', 'faixa', 'original', 'cid', 'nome', 'telefone']) assert.equal(depois[k], alvo[k], k); assert.deepEqual([depois.status, depois.favorito, depois.observacoes], ['reuniao', 1, 'nota minha']);
  for (const e of antes.filter((x) => x.id !== alvo.id)) assert.deepEqual(db.um('SELECT * FROM empresas WHERE id = ?', e.id), e);
  assert.equal((await api.ok('GET', '/leads')).total, 55); assert.equal((await seg(api, 'Óticas')), undefined, 'o segmento criado e vazio sai junto'); assert.equal((await seg(api, 'Barbearias')).total, 1); assert.equal(s.total, 0);
  assert.equal((await api('POST', `/importacoes/${r.id}/desfazer`)).status, 409); assert.equal((await importar(api, 'z.csv', Buffer.from(csv), s.id)).previa.contagem.nova, 2, 'o arquivo pode ser importado de novo');
});

test('site confirmado como inexistente não volta a "não informado"', async (t) => {
  const { api } = await crm(t), s = await seg(api, 'Barbearias'), l = await api.ok('POST', '/leads', { nome: 'Barba', cidade: 'Osasco', uf: 'SP', segmento_id: s.id, site_conhecido: 2 }); assert.equal(l.site_conhecido, 2);
  const i = await importar(api, 'a.csv', Buffer.from('Nome,Cidade,UF,Site\nBarba,Osasco,SP,\n'), s.id); assert.equal(i.previa.contagem.atualizar, 0); assert.equal((await i.gravar()).sem_mudanca, 1); assert.equal((await api.ok('GET', '/leads?site=c')).total, 1);
});

test('gráficos: os números batem com a lista que o clique abre', async (t) => {
  const { api } = await crm(t, { origem: ORIGINAL }), [a, b] = (await api.ok('GET', '/leads')).itens; await api.ok('PATCH', '/leads/' + a.id, { status: 'fechado' }); await api.ok('POST', `/leads/${b.id}/contato`, { tipo: 'ligacao' });
  for (const dias of [7, 90, 365]) {
    const p = await api.ok('GET', '/painel?dias=' + dias), u = p.evolucao.pontos.at(-1), n = async (tipo) => (await api.ok('GET', `/leads?periodo=${encodeURIComponent(`${tipo}|${u.de}|${u.fim}`)}`)).total;
    assert.deepEqual([u.total, u.novos, u.fechados, u.contatos], [54, await n('criado'), await n('fechado'), await n('contato')], String(dias)); assert.deepEqual([u.novos, u.fechados, u.contatos], [54, 1, 2]); assert.equal(p.evolucao.pontos[0].total, 0);
    assert.equal(p.situacao.alta + p.situacao.media + p.situacao.baixa, 54); assert.equal(p.receita_mensal.length, 12);
  }
  assert.equal((await api('GET', '/leads?periodo=criado|x|y')).status, 400);
});

test('atualização do banco: o formato da primeira versão ganha as tabelas novas sem perder registros, e cópias antigas restauram', async (t) => {
  const s = await crm(t, { origem: ORIGINAL }), antes = s.db.todos('SELECT * FROM empresas ORDER BY id'), [c] = await s.api.ok('POST', '/copias'); await s.fechar();
  // Volta o arquivo ao formato anterior, como o de quem já usava o CRM.
  const recuar = (f) => { const d = new DatabaseSync(f); d.exec('DROP TABLE importacao_itens; DROP INDEX propostas_empresa; DROP INDEX lancamentos_empresa; DROP INDEX lancamentos_projeto; DROP INDEX empresas_criado; ALTER TABLE importacoes DROP COLUMN detalhes; ALTER TABLE importacoes DROP COLUMN desfeita; PRAGMA user_version = 1'); d.close(); };
  recuar(path.join(s.dados, 'crm.db')); recuar(path.join(s.dados, 'copias', c.nome));
  const n = await iniciar({ porta: 0, dados: s.dados, origem: 'nenhum' });
  try { assert.deepEqual(n.db.todos('SELECT * FROM empresas ORDER BY id'), antes); assert.equal(n.db.um('SELECT COUNT(*) AS n FROM usuarios').n, 1); assert.equal(n.db.um('SELECT COUNT(*) AS n FROM importacoes').n, 1); assert.ok(fs.readdirSync(path.join(s.dados, 'copias')).some((f) => /antes-de-atualizar/.test(f)), 'guarda uma cópia antes de mudar o formato'); assert.equal(n.api.copias.restaurar(c.nome).empresas, 54); } finally { await n.fechar(); }
});

test('o que é exportado em qualquer formato volta igual', async (t) => {
  const { api } = await crm(t, { origem: ORIGINAL }); const antes = (await api.ok('GET', '/leads?por=200&ordem=orig')).itens;
  await api.ok('PATCH', '/leads/' + antes[0].id, { status: 'proposta', observacoes: '=teste; "aspas"\nfim' });
  for (const f of ['csv', 'xlsx', 'json']) {
    const arq = await api('GET', '/exportar?formato=' + f); assert.equal(arq.status, 200);
    const outro = await crm(t), s = await seg(outro.api, 'Hotéis'), i = await importar(outro.api, 'x.' + f, arq.bytes, s.id); assert.deepEqual([i.previa.contagem.nova, i.previa.contagem.com_avisos], [54, 0], f);
    await i.gravar(); const depois = (await outro.api.ok('GET', '/leads?por=200&ordem=name')).itens, limpa = (l) => l.map(({ nome, cidade, telefone: tel, nota, avaliacoes, site, whatsapp, status, maps }) => [nome, cidade, tel, nota, avaliacoes, site, whatsapp, status, maps]).sort((x, y) => String(x[8]).localeCompare(y[8]));
    assert.deepEqual(limpa(depois), limpa((await api.ok('GET', '/leads?por=200')).itens), f);
    assert.equal((await outro.api.ok('GET', '/leads/' + (await outro.api.ok('GET', '/leads?st=proposta')).itens[0].id)).observacoes, '=teste; "aspas"\nfim', f);
  }
  for (const f of ['csv', 'xlsx', 'json']) { const s = await seg(api, 'Padarias e confeitarias'), i = await importar(api, 'x.' + f, (await api('GET', '/exportar?formato=' + f)).bytes, s.id), r = await i.gravar(); assert.deepEqual([r.novas, r.atualizadas, r.sem_mudanca], [0, 0, 54], 'reimportar a própria exportação não muda nada: ' + f); assert.ok(i.leitura.folhas[0].mapa.whatsapp); }
  const p = (await api.ok('GET', '/base')).segmentos[1]; assert.equal((await api('GET', `/exportar?formato=json&segmento=${p.id}`)).dados.length, 0);
});

test('status move o funil, o segmento e o painel juntos', async (t) => {
  const { api } = await crm(t, { origem: ORIGINAL }), [a, b, c] = (await api.ok('GET', '/leads')).itens;
  await api.ok('PATCH', '/leads/' + a.id, { status: 'fechado' }); await api.ok('PATCH', '/leads/' + b.id, { status: 'negociacao' });
  assert.equal((await api.ok('POST', `/leads/${c.id}/contato`, { tipo: 'whatsapp', texto: 'oi' })).status, 'contatado');
  const p = await api.ok('GET', '/painel?dias=7'), f = await api.ok('GET', '/funil'), s = await seg(api, 'Padarias e confeitarias');
  assert.deepEqual([p.situacao.contatadas, p.situacao.negociacao, p.situacao.fechados], [3, 1, 1]); assert.deepEqual([s.contatadas, s.fechados], [3, 1]);
  assert.equal(p.evolucao.pontos.at(-1).contatos, 3); assert.equal(p.evolucao.pontos.at(-1).fechados, 1); assert.equal(p.evolucao.pontos.length, 7);
  assert.deepEqual(f.colunas.filter((x) => x.total).map((x) => [x.status, x.total]), [['novo', 51], ['contatado', 1], ['negociacao', 1], ['fechado', 1]]);
  const h = (await api.ok('GET', '/leads/' + c.id)).atividades.map((x) => x.tipo); assert.deepEqual(h, ['status', 'whatsapp', 'criacao']);
  await api.ok('PATCH', '/leads/' + a.id, { status: 'interessado' }); assert.equal((await api.ok('GET', '/painel')).situacao.fechados, 0);
  assert.equal((await api('PATCH', '/leads/' + a.id, { status: 'inventado' })).status, 400);
});

test('filtros, busca sem acento, grupos e paginação', async (t) => {
  const { api } = await crm(t, { origem: ORIGINAL }), n = async (f) => (await api.ok('GET', '/leads?' + f)).total;
  assert.equal(await n('site=n'), 42); assert.equal(await n('site=s'), 12); assert.equal(await n('ct=tel'), 48); assert.equal(await n('ct=no'), 6); assert.equal(await n('ct=cel'), 20);
  assert.equal(await n('q=GOIANIA'), await n('q=' + encodeURIComponent('goiânia'))); assert.ok((await n('q=GOIANIA')) > 0); assert.equal(await n('q=%25'), 0);
  assert.equal(await n('loc=RS'), (await api.ok('GET', '/resumo')).cidades.filter((c) => c.uf === 'RS').reduce((a, c) => a + c.n, 0));
  const l = await api.ok('GET', '/leads?por=10'), vistos = new Set(l.itens.map((x) => x.id)); assert.equal(l.tem_mais, true); assert.equal(l.grupos.reduce((a, g) => a + g.n, 0), 54);
  for (let p = 2; p <= 6; p++) for (const x of (await api.ok('GET', '/leads?por=10&pagina=' + p)).itens) vistos.add(x.id); assert.equal(vistos.size, 54);
  const o = await api.ok('GET', '/leads?por=200&ocultar=Alta'); assert.ok(o.itens.every((x) => x.faixa !== 'Alta')); assert.equal(o.total, 54);
  for (const ordem of ['opp', 'rev', 'rate', 'name', 'city', 'date', 'orig', 'recent', "x'; DROP TABLE empresas"]) assert.equal((await api.ok('GET', '/leads?por=200&ordem=' + encodeURIComponent(ordem))).itens.length, 54);
});

test('segmentos: criar, editar, impedir repetidos e mover empresas ao excluir', async (t) => {
  const { api } = await crm(t, { origem: ORIGINAL }), s = await api.ok('POST', '/segmentos', { nome: 'Óticas', icone: 'glasses', cor: 'agua' }); assert.equal(s.slug, 'oticas');
  assert.equal((await api('POST', '/segmentos', { nome: 'oticas', icone: 'glasses', cor: 'agua' })).status, 409);
  assert.equal((await api.ok('PATCH', '/segmentos/' + s.id, { nome: 'Óticas e joalherias' })).slug, 'oticas-e-joalherias');
  const p = await seg(api, 'Padarias e confeitarias'); assert.equal((await api('DELETE', '/segmentos/' + p.id)).status, 409);
  assert.equal((await api.ok('DELETE', `/segmentos/${p.id}?destino=${s.id}`)).movidas, 54); assert.equal((await seg(api, 'Óticas e joalherias')).total, 54);
  assert.equal((await api.ok('GET', '/base')).segmentos.length, 12);
});

test('projetos, propostas e recebimentos alimentam a receita', async (t) => {
  const { api } = await crm(t, { origem: ORIGINAL }), [a, b] = (await api.ok('GET', '/leads')).itens, hoje = new Date().toLocaleDateString('sv-SE');
  const p = await api.ok('POST', '/projetos', { empresa_id: a.id, proposta: 250000, manutencao: 9900, github: 'https://github.com/nexpage/x', dominio: 'https://Padaria.com.br/x' }); assert.equal(p.dominio, 'padaria.com.br');
  await api.ok('POST', '/projetos', { empresa_id: b.id, proposta: 100000 });
  assert.equal((await api.ok('GET', '/painel')).receita.estimada, 350000); assert.equal((await api.ok('GET', '/leads/' + a.id)).status, 'proposta');
  await api.ok('PATCH', '/leads/' + b.id, { status: 'sem_interesse' }); assert.equal((await api.ok('GET', '/painel')).receita.estimada, 250000);
  assert.equal((await api.ok('PATCH', '/projetos/' + p.id, { contratado: 240000, status: 'publicado' })).proposta_status, 'aceita'); assert.equal((await api.ok('GET', '/leads/' + a.id)).status, 'fechado');
  await api.ok('PATCH', '/leads/' + a.id, { status: 'negociacao' }); await api.ok('PATCH', '/projetos/' + p.id, { observacoes: 'x' }); assert.equal((await api.ok('GET', '/leads/' + a.id)).status, 'negociacao', 'editar o projeto não desfaz uma mudança manual');
  await api.ok('POST', '/lancamentos', { empresa_id: a.id, projeto_id: p.id, tipo: 'projeto', valor: 120000, vencimento: hoje, pago_em: hoje }); await api.ok('POST', '/lancamentos', { empresa_id: a.id, tipo: 'projeto', valor: 120000, vencimento: '2020-01-01' });
  const f = await api.ok('GET', '/financeiro'); assert.deepEqual([f.estimada, f.contratada, f.realizada, f.a_receber, f.atrasado, f.mensal, f.serie.at(-1).valor], [0, 240000, 120000, 120000, 120000, 9900, 120000]);
  for (const ruim of [{ valor: 0 }, { valor: 1.5 }, { valor: 100, vencimento: '2026-02-31' }, { valor: 100, vencimento: hoje, pago_em: '2099-01-01' }]) assert.equal((await api('POST', '/lancamentos', { empresa_id: a.id, tipo: 'projeto', vencimento: hoje, ...ruim })).status, 400);
  assert.equal((await api('PATCH', '/projetos/' + p.id, { github: 'javascript:alert(1)' })).status, 400);
  const r = await api.ok('GET', '/relatorio'); assert.equal(r.periodo.recebido, 120000); assert.equal(r.periodo.propostas, 2);
});

test('lixeira: excluir, não duplicar na importação, restaurar e apagar', async (t) => {
  const { api, db } = await crm(t, { origem: ORIGINAL }), id = (await api.ok('GET', '/leads')).itens[0].id, original = JSON.parse(db.um('SELECT original FROM empresas WHERE id = ?', id).original);
  assert.equal((await api('DELETE', '/lixeira/' + id)).status, 404, 'só apaga de vez o que está na lixeira');
  await api.ok('DELETE', '/leads/' + id); assert.equal((await api.ok('GET', '/leads')).total, 53); assert.equal((await api('GET', '/leads/' + id)).status, 404);
  assert.equal((await importar(api, 'x.json', Buffer.from(JSON.stringify([original])), 1)).previa.contagem.lixeira, 1);
  await api.ok('POST', '/lixeira/' + id); assert.equal((await api.ok('GET', '/leads')).total, 54);
  await api.ok('DELETE', '/leads/' + id); assert.equal((await api.ok('DELETE', '/lixeira/' + id)).length, 0);
});

test('cópias: criar, baixar, restaurar e recusar arquivo estranho', async (t) => {
  const { api, dados } = await crm(t, { origem: ORIGINAL }), [c] = await api.ok('POST', '/copias'), id = (await api.ok('GET', '/leads')).itens[0].id;
  const cru = new DatabaseSync(path.join(dados, 'copias', c.nome)); assert.equal(cru.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n, 0, 'a cópia não leva contas'); cru.close();
  assert.ok(!fs.readFileSync(path.join(dados, 'copias', c.nome)).includes('gestor'));
  await api.ok('PATCH', '/leads/' + id, { status: 'fechado' }); await api.ok('POST', '/segmentos', { nome: 'Depois', icone: 'star', cor: 'azul' });
  const r = await api.ok('POST', `/copias/${c.nome}/restaurar`); assert.equal(r.empresas, 54); assert.equal((await api.ok('GET', '/leads/' + id)).status, 'novo'); assert.equal((await api.ok('GET', '/base')).segmentos.length, 12);
  await api.ok('POST', `/copias/${r.antes}/restaurar`); assert.equal((await api.ok('GET', '/leads/' + id)).status, 'fechado', 'a restauração pode ser desfeita');
  const b = await api('GET', '/copias/' + c.nome); assert.ok((await api.ok('POST', '/copias/enviar', b.bytes)).some((x) => x.motivo === 'enviada'));
  assert.equal((await api('POST', '/copias/enviar', Buffer.from('nada'))).status, 400); assert.equal((await api('GET', '/copias/..%2fcrm.db')).status, 404); assert.equal((await api('GET', '/copias/crm.db')).status, 404);
});

test('acesso: sessão, papéis, origem e limite de tentativas', async (t) => {
  const { api, cliente, endereco } = await crm(t), fora = cliente();
  for (const r of ['/base', '/leads', '/painel', '/exportar', '/copias', '/usuarios']) assert.equal((await fora('GET', r)).status, 401, r);
  assert.equal((await fora('POST', '/configurar', { login: 'outro', nome: 'Outro', senha: SENHA })).status, 409, 'a primeira conta só existe uma vez');
  assert.equal((await api('POST', '/usuarios', { login: 'ana', nome: 'Ana', papel: 'leitura', senha: 'curta' })).status, 400);
  for (const [login, papel] of [['ana', 'leitura'], ['caio', 'comercial']]) await api.ok('POST', '/usuarios', { login, nome: login, papel, senha: SENHA });
  const ana = cliente(), caio = cliente(); await ana.ok('POST', '/entrar', { login: 'ANA', senha: SENHA }); await caio.ok('POST', '/entrar', { login: 'caio', senha: SENHA });
  assert.equal((await ana('POST', '/leads', { nome: 'X', segmento_id: 1 })).status, 403); assert.equal((await ana('GET', '/exportar')).status, 403);
  const l = await caio.ok('POST', '/leads', { nome: 'X', segmento_id: 1 }); assert.equal((await caio('DELETE', '/leads/' + l.id)).status, 403); assert.equal((await caio('GET', '/copias')).status, 403); assert.equal((await caio('POST', '/segmentos', {})).status, 403);
  assert.equal((await api('PATCH', '/leads/' + l.id, { favorito: 1 }, { origin: 'https://site-estranho.com' })).status, 403);
  assert.equal((await fetch(endereco + '/api/leads', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await api('PATCH', '/usuarios/1', { papel: 'leitura' })).status, 400, 'sempre resta um administrador');
  await api.ok('PATCH', '/usuarios/2', { ativo: false }); assert.equal((await ana('GET', '/base')).status, 401, 'desativar encerra a sessão');
  assert.ok(!(await api('GET', '/usuarios')).bytes.toString().includes('"sal"'));
  let ultimo; for (let i = 0; i < 11; i++) ultimo = await fora('POST', '/entrar', { login: 'gestor', senha: 'errada-errada' }); assert.equal(ultimo.status, 429);
  await api.ok('POST', '/sair'); assert.equal((await api('GET', '/base')).status, 401);
});

test('primeira conta não pode ser criada de fora', async (t) => {
  const { cliente } = await crm(t, { entrar: false }), c = cliente(), d = { login: 'x-y', nome: 'X', senha: SENHA };
  assert.equal((await c('POST', '/configurar', d, { 'x-forwarded-for': '8.8.8.8' })).status, 403);
});

test('em um servidor, a primeira conta exige o código de instalação', async (t) => {
  const { cliente, endereco } = await crm(t, { entrar: false, env: { CODIGO_INSTALACAO: 'codigo-de-teste', CONFIAR_PROXY: '1', RENDER_EXTERNAL_URL: 'https://x.onrender.com' } }), c = cliente(), d = { login: 'gestor', nome: 'G', senha: SENHA }, ip = { 'x-forwarded-for': '8.8.8.8' };
  assert.equal(await (await fetch(endereco + '/saude')).text(), 'ok');
  const s = (await c('GET', '/sessao')).dados; assert.deepEqual([s.configurar, s.local, s.codigo], [true, false, true]);
  assert.equal((await c('POST', '/configurar', d, ip)).status, 403); assert.equal((await c('POST', '/configurar', { ...d, codigo: 'errado' }, ip)).status, 403);
  const outro = { 'x-forwarded-for': '9.9.9.9' }; let u; for (let i = 0; i < 11; i++) u = await c('POST', '/configurar', { ...d, codigo: 'x' + i }, outro); assert.equal(u.status, 429, 'tentativas são limitadas');
  const r = await c('POST', '/configurar', { ...d, codigo: 'codigo-de-teste' }, ip); assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /; Secure/);
  assert.equal((await c('POST', '/configurar', { ...d, codigo: 'codigo-de-teste' }, ip)).status, 409);
});

test('arquivos do servidor não são servidos', async (t) => {
  const { endereco } = await crm(t), porta = new URL(endereco).port;
  const cru = (p) => new Promise((ok) => http.get({ port: porta, path: p }, (r) => { let b = ''; r.on('data', (x) => (b += x)); r.on('end', () => ok({ s: r.statusCode, b })); }));
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/dados/crm.db', '/..%5cpackage.json', '/dados/crm.db', '/servidor/api.mjs']) assert.equal((await cru(p)).s, 404, p);
  assert.match((await fetch(endereco + '/')).headers.get('content-security-policy'), /default-src 'self'/);
});

test('análise do site: itens reais, falhas que não viram nota e rede interna bloqueada', async (t) => {
  const bom = '<title>Padaria Boa</title><meta name="viewport" content="x"><meta name="description" content="Pães artesanais todos os dias em Osasco">';
  assert.equal((await analisarSite('https://x.com', async () => ({ status: 200, html: bom, tempo: 300 }))).nota, 100);
  assert.equal((await analisarSite('http://x.com', async () => ({ status: 200, html: '<title>Oi</title>', tempo: 5000 }))).nota, 20);
  const semDns = () => { throw Object.assign(new Error(), { code: 'ENOTFOUND' }); };
  await assert.rejects(analisarSite('http://x.com', async () => semDns()), { status: 502 }, 'sem internet não vira nota zero');
  const soWww = await analisarSite('https://x.com/a', async (u) => (new URL(u).hostname === 'www.x.com' ? { status: 200, html: bom, tempo: 300 } : semDns())); assert.deepEqual([soWww.nota, soWww.endereco], [100, 'https://www.x.com/a']);
  for (const s of [403, 503]) await assert.rejects(analisarSite('http://x.com', async () => ({ status: s, html: '', tempo: 1 })), { status: 502 });
  await assert.rejects(analisarSite('http://x.com', async () => { throw Object.assign(new Error(), { code: 'ETIMEDOUT' }); }), { status: 502 });
  for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1']) assert.equal(ipPublico(ip), false, ip); assert.equal(ipPublico('8.8.8.8'), true);
  for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'http://2130706433/', 'http://exemplo.com:22/']) await assert.rejects(analisarSite(u), { status: 400 }, u);
  const { api } = await crm(t, { origem: ORIGINAL, analisar: async () => ({ nota: 40, itens: [{ nome: 'x', ok: false, peso: 60 }] }) }), l = (await api.ok('GET', '/leads?site=s')).itens[0], r = await api.ok('POST', `/leads/${l.id}/analise`);
  assert.deepEqual([r.qualidade_site, r.analise_site.origem, r.pontos > l.pontos], [40, 'automatica', true]);
  assert.equal((await api.ok('PATCH', '/leads/' + l.id, { site: 'https://novo.com.br' })).qualidade_site, null, 'site novo exige análise nova');
});

test('milhares de empresas: importar e consultar continuam rápidos', async (t) => {
  const { api } = await crm(t), l = Array.from({ length: 10000 }, (_, i) => `Empresa ${i},"R. ${i}, ${i} - Centro, Cidade ${i % 300} - SP, Brasil",+55 11 9${String(10000000 + i)},${(i % 50) / 10},${i},${10000000000 + i}`);
  const t0 = performance.now(), i = await importar(api, 'g.csv', Buffer.from('Name,Fulladdress,Phone,Average Rating,Review Count,Cid\n' + l.join('\n')), 3); assert.equal((await i.gravar()).novas, 10000); const t1 = performance.now();
  await api.ok('GET', '/leads?q=empresa 99&ordem=name'); const t2 = performance.now(); await api.ok('GET', '/funil'); await api.ok('GET', '/painel?dias=365'); const t3 = performance.now();
  t.diagnostic(`importar 10 mil: ${Math.round(t1 - t0)} ms; buscar e ordenar: ${Math.round(t2 - t1)} ms; funil e painel: ${Math.round(t3 - t2)} ms`);
  assert.ok(t1 - t0 < 30000); assert.ok(t2 - t1 < 1500); assert.ok(t3 - t2 < 2000);
});
