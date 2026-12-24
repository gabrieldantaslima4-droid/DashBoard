/* Relatórios por período e segmento, com exportação em CSV. */
import { $, h, ic, por, api, E, consulta, num, reais, dataBr, hoje, opcoes, tentar, baixar } from './nucleo.js';
import { barras, evolucao, esconder } from './graficos.js';
import { cartaoKpi, pct } from './painel.js';

const antes = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };
export async function telaRelatorios({ raiz, consulta: url, vivo }) {
  const F = { de: url.get('de') || antes(29), ate: url.get('ate') || hoje(), segmento: url.get('segmento') || '' }; let r, vez = 0;
  const PERIODOS = [['29', 'Últimos 30 dias'], ['6', 'Últimos 7 dias'], ['89', 'Últimos 90 dias'], ['mes', 'Este mês'], ['ano', 'Este ano'], ['', 'Personalizado']];
  por(raiz, h`<header class="cab"><div><h1>Relatórios</h1><p class="lead">Resultado da prospecção por período e segmento</p></div><div class="actions"><button class="btn" type="button" data-csv>${ic('download')}Exportar CSV</button></div></header>
    <div class="filters"><select data-periodo aria-label="Período">${opcoes(PERIODOS, url.has('de') ? '' : '29')}</select><label class="em-linha">De<input type="date" data-f="de" value="${F.de}" max="${hoje()}"></label><label class="em-linha">Até<input type="date" data-f="ate" value="${F.ate}" max="${hoje()}"></label><select data-f="segmento" aria-label="Segmento">${opcoes([['', 'Todos os segmentos'], ...E.base.segmentos.map((s) => [s.id, s.nome])], F.segmento)}</select></div><div data-corpo></div>`);
  const tabela = (cab, linhas, nada) => (linhas.length ? h`<table class="dados"><thead><tr>${cab.map((c, i) => h`<th class="${i && 'dir'}">${c}</th>`)}</tr></thead><tbody>${linhas.map((l) => h`<tr>${l.map((c, i) => h`<td class="${i && 'dir num'}" data-t="${i ? cab[i] : ''}">${i ? c : h`<b>${c}</b>`}</td>`)}</tr>`)}</tbody></table>` : h`<p class="g-vazio">${nada}</p>`);
  async function carregar() {
    const v = ++vez, c = $('[data-corpo]', raiz); c.classList.add('carregando'); let d; try { d = await api('GET', '/relatorio?' + consulta(F)); } finally { c.classList.remove('carregando'); } if (v !== vez || !vivo()) return; r = d; const p = r.periodo; history.replaceState(null, '', '/relatorios?' + consulta(F));
    por(c, h`<h2 class="titulo-secao">De ${dataBr(r.de)} a ${dataBr(r.ate)}</h2><section class="kpis seis">${cartaoKpi('Empresas cadastradas', num(p.cadastradas), 'no período')}${cartaoKpi('Empresas contatadas', num(p.contatadas), 'com contato registrado')}${cartaoKpi('Reuniões', num(p.reunioes), 'empresas com reunião')}${cartaoKpi('Propostas', num(p.propostas), 'empresas com proposta')}${cartaoKpi('Contratos fechados', num(p.fechados), 'no período')}${cartaoKpi('Recebido', reais(p.recebido, true), 'no período')}</section>
      <div class="grade"><section class="panel bloco largo"><h2>Evolução de contatos</h2><div data-evolucao></div></section><section class="panel bloco"><h2>Contatos por canal</h2><div data-canais></div></section></div>
      <h2 class="titulo-secao">Situação atual</h2><section class="panel"><div class="bar"><h2>Desempenho por segmento</h2></div>${tabela(['Segmento', 'Leads', 'Alta oportunidade', 'Contatadas', 'Em andamento', 'Fechados', 'Conversão', 'Contratado'], r.segmentos.map((s) => [s.nome, num(s.leads), num(s.alta), num(s.contatadas), num(s.negociacao), num(s.fechados), s.contatadas ? pct(s.fechados, s.contatadas) : 'Sem contatos', reais(s.contratado)]), '')}</section>
      <div class="grade duas"><section class="panel"><div class="bar"><h2>Cidades com mais leads</h2></div>${tabela(['Cidade', 'Leads', 'Alta', 'Contatadas', 'Fechados'], r.cidades.map((x) => [`${x.cidade}${x.uf && ' - ' + x.uf}`, num(x.leads), num(x.alta), num(x.contatadas), num(x.fechados)]), 'Nenhuma empresa com cidade informada.')}</section>
        <section class="panel"><div class="bar"><h2>Equipe no período</h2></div>${tabela(['Pessoa', 'Contatos', 'Fechamentos'], r.equipe.map((x) => [x.usuario, num(x.contatos), num(x.fechamentos)]), 'Nenhum contato registrado neste período.')}</section></div>`);
    evolucao($('[data-evolucao]', c), r.evolucao, F.segmento); barras($('[data-canais]', c), r.canais.map((x) => ({ nome: x.nome, valor: x.total, detalhes: [{ valor: num(x.total), nome: 'contatos registrados' }] })), { vazio: 'Registre contatos nos detalhes de um lead para comparar os canais.' });
  }
  function csv() {
    const q = (x) => { let s = String(x ?? ''); if (typeof x !== 'number' && /^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }, dinheiro = (n) => (n / 100).toFixed(2).replace('.', ','), p = r.periodo;
    baixar(`relatorio-${r.de}-a-${r.ate}.csv`, '\ufeff' + [['Relatório NexPage CRM', `${dataBr(r.de)} a ${dataBr(r.ate)}`], [], ['Cadastradas', p.cadastradas], ['Contatadas', p.contatadas], ['Reuniões', p.reunioes], ['Propostas', p.propostas], ['Fechados', p.fechados], ['Recebido', dinheiro(p.recebido)], [], ['Segmento', 'Leads', 'Alta oportunidade', 'Contatadas', 'Em andamento', 'Fechados', 'Contratado'], ...r.segmentos.map((s) => [s.nome, s.leads, s.alta, s.contatadas, s.negociacao, s.fechados, dinheiro(s.contratado)]), [], ['Cidade', 'UF', 'Leads', 'Alta', 'Contatadas', 'Fechados'], ...r.cidades.map((x) => [x.cidade, x.uf, x.leads, x.alta, x.contatadas, x.fechados]), [], ['Canal', 'Contatos'], ...r.canais.map((x) => [x.nome, x.total])].map((l) => l.map(q).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  raiz.addEventListener('click', (e) => { if (e.target.closest('[data-csv]') && r) csv(); });
  raiz.addEventListener('change', (e) => {
    const d = e.target.dataset; if ('periodo' in d) { const v = e.target.value; if (!v) return $('[data-f=de]', raiz).focus(); F.ate = hoje(); F.de = v === 'mes' ? hoje().slice(0, 8) + '01' : v === 'ano' ? hoje().slice(0, 5) + '01-01' : antes(Number(v)); $('[data-f=de]', raiz).value = F.de; $('[data-f=ate]', raiz).value = F.ate; }
    else if (d.f) { if (!e.target.value && d.f !== 'segmento') return; F[d.f] = e.target.value; if (d.f !== 'segmento') $('[data-periodo]', raiz).value = ''; } else return; tentar(carregar);
  });
  await carregar(); return { atualizar: carregar, sair: esconder };
}
