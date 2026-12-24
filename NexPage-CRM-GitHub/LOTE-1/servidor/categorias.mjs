/*
  Descobre o segmento de uma empresa pela categoria comercial, em português, inglês, francês e espanhol.
  O resultado sempre diz o quanto é seguro: "certa" segue sozinha, "duvida" e "nenhuma" pedem a confirmação de uma pessoa.
*/
import { norm } from './regras.mjs';

const plano = (t) => ` ${norm(t).replace(/[^a-z0-9]+/g, ' ').trim()} `;
/* [nome sugerido, ícone, cor, termos]. A ordem importa: do mais específico para o mais geral ("hamburger restaurant" é hamburgueria). */
const CONCEITOS = [
  ['Hamburguerias', 'hamburger', 'amarelo', /hamburg|burger|cheeseburg|smash/],
  ['Barbearias', 'scissors', 'azul', / (barbe(aria|iro|r|ria|ro|arias|iros|rs|rshop|rias|ros)|barber ?shops?|barbier|coiffeur pour hommes) /],
  ['Clínicas odontológicas', 'smile', 'azul', /odonto|dentist|dental|dentaire|ortodont|orthodont|implantodont|endodont/],
  ['Clínicas veterinárias', 'stethoscope', 'agua', /veterinar/],
  ['Pet shops', 'paw-print', 'verde', / (pet ?shops?|pet (store|supply|groomer|grooming|care|center)s?|banho e tosa|animaleri(e|es)|toilettage|tiendas? de mascotas|peluqueria canina|petshops?|produtos para animais|loja de animais) /],
  ['Clínicas de estética', 'sparkles', 'violeta', /estetic|esthetic|aesthetic|esthetique|depila|epilat|laser hair|skin care|medical spa/],
  ['Estúdios de tatuagem', 'palette', 'vermelho', /tatua|tattoo|tatou|piercing/],
  ['Salões de beleza', 'sparkles', 'rosa', / (sala(o|oes) de beleza|beauty (salons?|parlou?rs?)|hair (salons?|dressers?)|hairdressers?|hairdressing|cabelei?reir[oa]s?|salons? de coiffure|coiffeu(r|rs|se)|coiffure|peluqueri(a|as)|salones? de belleza|nail salons?|manicures?|esmalteri(a|as)|beleza|belleza|unhas) |institut de beaute/],
  ['Autoescolas', 'car', 'agua', /auto ?escola|driving school|auto ecole|autoescuela|centro de formacao de condutores/],
  ['Oficinas automotivas', 'car', 'laranja', / (oficinas? (mecanicas?|automotivas?|de (automoveis|reparos? automotivos?|carros|funilaria|pintura automotiva)|autorizadas?)|mecanic[oa]s?|mechanics?|auto (repair|body|parts|mechanic|electrical|centers?|centros?|eletric[ao]s?|pecas)( shops?| stores?| services?)?|car (repair|service|mechanic)( shops?| and maintenance)?|repair shop|tire shops?|garage (auto|automobile|mecanique)|garages?|reparation automobile|talleres?( mecanicos?| de reparacion.*)?|funilaria|borrachari(a|as)|troca de oleo|oil change.*|centros? automotivos?|reparacao de automoveis|reparo automotivo|assistencia automotiva|carrosserie) /],
  ['Lava-rápidos', 'car', 'agua', /lava ?(rapido|jato|car)|car wash|lavage auto|lavado de (autos|coches)|lavadero|estetica automotiva/],
  ['Imobiliárias', 'building-2', 'violeta', /imobiliari|real estate|realtor|immobili|inmobiliari|corretor(a|es)? de imoveis|estate agen|property management|administradora de imoveis|agente imobiliario/],
  ['Academias', 'dumbbell', 'verde', / (gyms?|fitness( cent(er|re)s?)?|academias?( de (ginastica|musculacao|fitness))?|crossfit|gimnasios?|gymnases?|salles? de (sport|musculation|gym)|musculacao|personal trainers?|pilates( studios?)?|estudios? de pilates|health clubs?|cent(er|re) fitness|centro de fitness|club de sport) /],
  ['Lojas de calçados', 'shopping-bag', 'laranja', /calcad|shoe store|shoe shop|chaussure|zapater|sapatari|calzado/],
  ['Lojas de roupas', 'shirt', 'agua', / (lojas? de (roupas?|moda|vestuario|vestidos).*|roupas?|clothing( stores?| shops?)?|clothes shops?|apparel.*|fashion.*|boutiques?|butiques?|moda (feminina|masculina|infantil|praia|intima)|(women|men|children|kids|baby) s clothing.*|vetements?|magasins? de vetements.*|pret a porter|tiendas? de ropa.*|ropa|brecho|vestuario|dress shops?|lingerie.*|confeccoes) /],
  ['Hotéis', 'hotel', 'violeta', / (hot(el|eis|els|eles)|hostels?|pousadas?|motels?|moteis|inns?|resorts?|bed and breakfast|bed breakfast|guest ?houses?|hospedari(a|as)|hosped(agem|aje)|auberges?|chambres? d hotes?|hostal(es)?|posadas?|albergues?|lodging|apart ?hotel|flats?) /],
  ['Sorveterias', 'ice-cream-cone', 'rosa', /sorvet|ice cream|gelat(o|eria)|glacier|helader|acai/],
  ['Padarias e confeitarias', 'croissant', 'laranja', / (padari(a|as)|padeiros?|bak(ery|eries|ers?)|panificador(a|as)|panificac(ao|oes)|panificadora de paes.*|panader(ia|ias|o)|boulanger(ie|ies)?|boulangerie patisserie|patisser(ie|ies)|pastry shops?|confeitari(a|as)|confiter(ia|ias)|confeiteir[oa]s?|confectionery( stores?)?|pasteleri(a|as)|reposteri(a|as)|doceri(a|as)|lojas? de (bolos?|doces)|cake shops?|cupcake shops?|dessert shops?|bolos?|wedding bakery|bakery and .*|atacadista de confeitaria|wholesale bakery) /],
  ['Cafeterias', 'coffee', 'laranja', / (caf(e|es|eteri(a|as))|coffee ?(shops?|houses?|stores?)?|espresso bars?|salons? de the|tea houses?|casas? de cha|torrefacao) /],
  ['Bares', 'beer', 'amarelo', / (bar(es|s)?|pubs?|botecos?|choperi(a|as)|cervejari(a|as)|brewpubs?|cocktail bars?|gastropubs?|wine bars?|cantina bar|bodegas?|cerveceri(a|as)|brasseries?) /],
  ['Restaurantes e pizzarias', 'pizza', 'vermelho', /restaurant|pizz|churrascari|steak ?house|lanchonete|trattoria|rodizio|sushi|bistro|snack bar|fast food|food court|creperi|pastelaria|marmitari|self service|comida|eatery|diner |grill|rotisser|parrilla|taqueri|marisqueri|traiteur|catering|gastronomi/],
  ['Farmácias', 'pill', 'verde', /farmaci|pharmac|drogari|drugstore|drug store|apothek/],
  ['Óticas', 'glasses', 'agua', / (oticas?|optic(a|as|al|ian|ians|ien|iens)( store| shop)?|eyeglass.*|lunettes|oculos|optometr.*) /],
  ['Supermercados', 'shopping-cart', 'verde', /supermerc|supermarch|supermarket|hipermerc|grocery|epicerie|mercearia|minimerc|abarrotes|hortifruti|acougue|butcher|carnicer|boucherie| mercados? /],
  ['Clínicas médicas', 'stethoscope', 'azul', /clinicas? medica|medical (clinic|center|centre)|consultorio medico|cabinet medical|medico|physician|doctor|medecin|dermatolog|cardiolog|pediatr|ginecolog|ortoped|oftalmolog|ophthalmolog/],
  ['Psicologia e terapias', 'heart-pulse', 'violeta', /psicolog|psycholog|psicoterap|psychotherap|terapeut|therap(ist|eute)|fisioterap|physiotherap|massage|massoterap/],
  ['Escolas e cursos', 'graduation-cap', 'azul', / (escolas?|schools?|ecoles?|escuelas?|colegios?|cursos?|language schools?|universi.*|faculdades?|creches?|day ?care.*|kindergarten|jardim de infancia|preschool) /],
  ['Advogados', 'scale', 'violeta', /advoca|advogad|lawyer|attorney|law firm|avocat|abogad|notar|cartorio|legal services/],
  ['Contabilidade', 'briefcase', 'azul', /contab|contador|accountant|accounting|comptable|contador|tax (preparation|consultant)/],
  ['Floriculturas', 'flower-2', 'rosa', /floricult|florist|fleurist|florister|flower shop|flores/],
  ['Joalherias', 'gem', 'amarelo', /joalher|jewel|bijout|joyer|relojoar|semijoia/],
  ['Fotógrafos', 'camera', 'violeta', /fotograf|photograph/],
  ['Materiais de construção', 'hammer', 'laranja', /materia(l|is) de construc|building materials|materiaux de construction|materiales de construccion|ferragen|hardware store|ferreter|quincailler/],
  ['Construtoras e reformas', 'hammer', 'laranja', /construtor|construction company|general contractor|empreiteir|constructora|entreprise de construction|reformas|remodeler|arquitet|architect/],
  ['Móveis e decoração', 'sofa', 'laranja', /loja de moveis|furniture|meubles|muebler|marcenar|decorac|home goods|colcho/],
  ['Assistência técnica', 'smartphone', 'azul', /assistencia tecnica|(phone|computer|electronics) repair|reparation (telephone|ordinateur)|celulares|informatica|cell phone store|loja de eletronicos|electronics store/],
  ['Gráficas', 'printer', 'agua', /grafica|print shop|imprimer|imprenta|papelari|stationery|papeter/],
  ['Buffets e eventos', 'party-popper', 'rosa', /buffet|event (venue|planner)|festas|casamento|wedding|salon de eventos|organisation d evenements/],
  ['Transportadoras', 'truck', 'azul', /transportador|logisti|moving company|mudancas|freight|demenagement|mudanzas/],
  ['Igrejas', 'church', 'violeta', / (igrejas?|church(es)?|eglises?|iglesias?|templos?) /]
].map(([nome, icone, cor, re]) => ({ nome, icone, cor, re }));

// Categorias que não dizem nada sobre o ramo.
const VAGAS = /^ ((service )?establishment|prestador de servicos|fornecedor|lojas?|stores?|shops?|magasins?|tiendas?|empresas?|companies|company|business|local business|negocios?|servicos?|services?|point of interest|food|delivery|corporate office|escritorio( de empresa)?|comercio|atacadista|varejo|outros?|others?|n a) $/;

export const conceitoDe = (texto) => { const t = plano(texto); return t.trim() ? CONCEITOS.find((c) => c.re.test(t)) || null : null; };
const VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'loja', 'lojas', 'the', 'of', 'and', 'et', 'des', 'du', 'la', 'le', 'y', 'del']);
// Forma básica de comparar "Óticas" com "ótica": sem acento, sem plural e sem palavras de ligação.
const radical = (t) => plano(t).trim().split(' ').filter((p) => p && !VAZIAS.has(p)).map((p) => (p.length > 3 ? p.replace(/(es|s)$/, '') : p)).join(' ');
const titulo = (t) => { const s = String(t).trim().replace(/\s+/g, ' ').slice(0, 60); return s.charAt(0).toUpperCase() + s.slice(1); };

/* Prepara a classificação para os segmentos que existem agora, inclusive os criados ou renomeados pela pessoa. */
export function criarClassificador(segmentos) {
  const porConceito = new Map(), porNome = new Map(), memoria = new Map();
  for (const s of segmentos) { const c = conceitoDe(s.nome); if (c && !porConceito.has(c)) porConceito.set(c, s); const r = radical(s.nome); if (r && !porNome.has(r)) porNome.set(r, s); }
  const destino = (c) => { const s = porConceito.get(c); return s ? { segmento: s } : { novo: { nome: c.nome, icone: c.icone, cor: c.cor } }; };
  const doTexto = (t) => { if (memoria.has(t)) return memoria.get(t); const s = porNome.get(radical(t)), c = conceitoDe(t), r = s ? { chave: 's' + s.id, segmento: s } : c ? { chave: porConceito.has(c) ? 's' + porConceito.get(c).id : 'n' + c.nome, ...destino(c) } : null; memoria.set(t, r); return r; };

  /* dica: nome do arquivo ou da planilha, usado só quando a linha não traz nada melhor. */
  return function classificar(e, dica = '') {
    if (e.segmento) { const s = doTexto(e.segmento); return s ? { ...s, confianca: s.segmento && radical(s.segmento.nome) === radical(e.segmento) ? 'certa' : 'duvida' } : { chave: 'n' + radical(e.segmento), novo: { nome: titulo(e.segmento), icone: 'store', cor: 'azul' }, confianca: 'nenhuma' }; }
    const cats = e.categorias.filter((c) => !VAGAS.test(plano(c))), achados = cats.map(doTexto), votos = new Map();
    achados.forEach((a, i) => { if (a) votos.set(a.chave, (votos.get(a.chave) || 0) + (i ? 1 : 2)); });
    const nome = doTexto(e.nome);
    if (votos.size) {
      const primeira = achados[0], melhor = Math.max(...votos.values());
      // O Google põe a categoria principal primeiro. Ela vale, a não ser que as outras apontem com mais força para outro lado.
      if (primeira && votos.get(primeira.chave) === melhor) return { ...primeira, confianca: 'certa' };
      if (primeira && nome?.chave === primeira.chave) return { ...primeira, confianca: 'certa' };
      const a = achados.find((x) => x && votos.get(x.chave) === melhor);
      return { ...a, confianca: nome?.chave === a.chave ? 'certa' : 'duvida' };
    }
    if (nome) return { ...nome, confianca: 'duvida' };
    if (cats.length) return { chave: 'n' + radical(cats[0]), novo: { nome: titulo(cats[0]), icone: 'store', cor: 'azul' }, confianca: 'nenhuma' };
    const d = dica && doTexto(dica);
    return d ? { ...d, confianca: 'duvida' } : { chave: 'x', confianca: 'nenhuma' };
  };
}
