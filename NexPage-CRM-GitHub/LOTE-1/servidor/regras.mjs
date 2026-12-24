/* Regras puras do CRM: etapas, limpeza dos dados da planilha e pontuação. Não acessa banco nem rede. */

export class Recusa extends Error {
  constructor(status, mensagem, dados = {}) { super(mensagem); this.status = status; this.dados = dados; }
}

export const STATUS = [
  { id: 'novo', nome: 'Novo lead', cor: '#7b8a94' },
  { id: 'contatado', nome: 'Contatado', cor: '#3b7dd8' },
  { id: 'aguardando', nome: 'Aguardando resposta', cor: '#5a9bb8' },
  { id: 'interessado', nome: 'Interessado', cor: '#8a63d2' },
  { id: 'reuniao', nome: 'Reunião agendada', cor: '#b0569f' },
  { id: 'proposta', nome: 'Proposta enviada', cor: '#d08a1d' },
  { id: 'negociacao', nome: 'Em negociação', cor: '#c7652a' },
  { id: 'fechado', nome: 'Contrato fechado', cor: '#1f9d68' },
  { id: 'sem_interesse', nome: 'Sem interesse', cor: '#c4524c' }
];
export const EM_NEGOCIACAO = ['interessado', 'reuniao', 'proposta', 'negociacao'];
export const nomeStatus = (id) => STATUS.find((s) => s.id === id)?.nome || id;

// O CRM antigo tinha seis etapas numeradas; "Em conversa" passa a ser "Interessado".
export const STATUS_ANTIGO = [['Novo', 'novo'], ['Contatado', 'contatado'], ['Em conversa', 'interessado'], ['Proposta', 'proposta'], ['Fechado', 'fechado'], ['Perdido', 'sem_interesse']];

export const STATUS_PROJETO = [
  { id: 'nao_iniciado', nome: 'Não iniciado' }, { id: 'desenvolvimento', nome: 'Em desenvolvimento' }, { id: 'demonstracao', nome: 'Demonstração pronta' },
  { id: 'apresentado', nome: 'Apresentado ao cliente' }, { id: 'aprovado', nome: 'Aprovado' }, { id: 'publicado', nome: 'Publicado' }, { id: 'manutencao', nome: 'Em manutenção' }
];
export const TIPOS_CONTATO = [{ id: 'whatsapp', nome: 'WhatsApp' }, { id: 'ligacao', nome: 'Ligação' }, { id: 'email', nome: 'E-mail' }, { id: 'instagram', nome: 'Instagram' }, { id: 'reuniao', nome: 'Reunião' }, { id: 'visita', nome: 'Visita' }];

export const SEGMENTOS_INICIAIS = [
  ['Padarias e confeitarias', 'croissant', 'laranja'], ['Restaurantes e pizzarias', 'pizza', 'vermelho'], ['Hamburguerias', 'hamburger', 'amarelo'],
  ['Barbearias', 'scissors', 'azul'], ['Salões de beleza', 'sparkles', 'rosa'], ['Imobiliárias', 'building-2', 'violeta'], ['Academias', 'dumbbell', 'verde'],
  ['Lojas de roupas', 'shirt', 'agua'], ['Clínicas odontológicas', 'smile', 'azul'], ['Oficinas automotivas', 'car', 'laranja'], ['Hotéis', 'hotel', 'violeta'], ['Pet shops', 'paw-print', 'verde']
];
export const CORES = ['azul', 'laranja', 'agua', 'amarelo', 'rosa', 'verde', 'violeta', 'vermelho'];

/* ---------- Texto, telefone e links ---------- */
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
// "[A processar]" é o aviso do extrator de que o dado ainda não foi coletado: não é um valor.
export const NAO_VERIFICADO = 'Não verificado'; // como a exportação diz que o dado ainda não foi conferido
export const pendente = (s) => { const t = String(s ?? '').trim(); return t === NAO_VERIFICADO || /^\[(a processar|processing)/i.test(t); };
export const limpo = (s) => (s == null || pendente(s) ? '' : String(s).trim().replace(/^'(?=[=+\-@])/, ''));

export function url(texto) {
  let t = limpo(texto);
  if (!t) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'http://' + t;
  try {
    const u = new URL(t);
    return /^https?:$/.test(u.protocol) && /^[^.\s]+(\.[^.\s]+)+$/.test(u.hostname) && !u.username && !u.password && t.length <= 2000 ? t : '';
  } catch { return ''; }
}
export const dominio = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

// Códigos de discagem. O país só é usado quando o arquivo o informa; sem ele, um número sem "+" é tratado como brasileiro.
const DDI = { Brasil: '55', Portugal: '351', Argentina: '54', Uruguai: '598', Paraguai: '595', Chile: '56', Bolívia: '591', Peru: '51', Colômbia: '57', Equador: '593', Venezuela: '58', México: '52', 'Estados Unidos': '1', Canadá: '1', Espanha: '34', França: '33', Itália: '39', Alemanha: '49', 'Reino Unido': '44', Irlanda: '353', Suíça: '41', Bélgica: '32', Holanda: '31', Luxemburgo: '352', Áustria: '43', Angola: '244', Moçambique: '258', 'Cabo Verde': '238', Marrocos: '212', 'Costa Rica': '506', Panamá: '507', Japão: '81', Austrália: '61' };
const CODIGOS = [...new Set(Object.values(DDI))].sort((a, b) => b.length - a.length), GRUPOS = { 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [3, 3, 3], 10: [3, 3, 4], 11: [3, 4, 4], 12: [4, 4, 4] };
function internacional(d) {
  const c = CODIGOS.find((x) => d.startsWith(x)); if (!c) return '+' + d;
  let resto = d.slice(c.length), partes = []; for (const n of GRUPOS[resto.length] || [resto.length]) { partes.push(resto.slice(0, n)); resto = resto.slice(n); }
  return `+${c} ${partes.join(' ')}`;
}
/* Devolve { texto, digitos (com país), celular } ou null. */
export function telefone(bruto, pais = '') {
  const t = limpo(bruto).replace(/\(0\)/g, ' ').replace(/^[a-zà-ü. ]*:\s*/i, '').replace(/\s*(ramal|ext\.?|x|r\.)\s*\d+$/i, '');
  let d = t.replace(/\D/g, '');
  if (!d) return null;
  const outro = pais && pais !== 'Brasil' && DDI[pais];
  if (outro && !t.startsWith('+') && !t.startsWith('00')) {
    if (!(d.startsWith(outro) && d.length >= outro.length + 8)) d = outro + (pais === 'Itália' ? d : d.replace(/^0/, ''));
    return d.length >= outro.length + 6 && d.length <= 15 ? { texto: internacional(d), digitos: d, celular: false } : null;
  }
  if (/^0(800|300|500)\d{6,7}$/.test(d)) return { texto: `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`, digitos: d, celular: false };
  if (/^(400\d|300\d)\d{4}$/.test(d)) return { texto: `${d.slice(0, 4)}-${d.slice(4)}`, digitos: d, celular: false };
  const comPais = t.startsWith('+') || t.startsWith('00');
  if (t.startsWith('00')) d = d.slice(2);
  if (comPais && !d.startsWith('55')) return d.length >= 8 && d.length <= 15 ? { texto: internacional(d), digitos: d, celular: false } : null;
  if (!comPais) d = d.replace(/^0(?=\d{10,11}$)/, '');
  if (/^55\d{10,11}$/.test(d)) d = d.slice(2);
  if (!/^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(d)) return null;
  const meio = d.length === 11 ? 7 : 6;
  return { texto: `(${d.slice(0, 2)}) ${d.slice(2, meio)}-${d.slice(meio)}`, digitos: '55' + d, celular: d.length === 11 };
}
// Vários números na mesma célula: vale o primeiro reconhecido.
export function primeiroTelefone(bruto, pais) {
  for (const p of limpo(bruto).split(/[,;/|\n]/)) { const f = telefone(p, pais); if (f) return f; }
  return null;
}

/* ---------- Endereço ---------- */
const PAISES = new Map(['Brasil', 'Portugal', 'Argentina', 'Uruguai', 'Paraguai', 'Chile', 'Bolívia', 'Peru', 'Colômbia', 'Equador', 'Venezuela', 'México', 'Estados Unidos', 'Canadá', 'Espanha', 'França', 'Itália', 'Alemanha', 'Reino Unido', 'Irlanda', 'Suíça', 'Bélgica', 'Holanda', 'Luxemburgo', 'Áustria', 'Marrocos', 'Costa Rica', 'Panamá', 'Angola', 'Moçambique', 'Cabo Verde', 'Japão', 'Austrália'].map((p) => [norm(p), p]));
for (const [outro, p] of [['brazil', 'Brasil'], ['br', 'Brasil'], ['usa', 'Estados Unidos'], ['united states', 'Estados Unidos'], ['spain', 'Espanha'], ['italy', 'Itália'], ['france', 'França'], ['germany', 'Alemanha'], ['united kingdom', 'Reino Unido'], ['paises baixos', 'Holanda'], ['bresil', 'Brasil'],
  ['eua', 'Estados Unidos'], ['united states of america', 'Estados Unidos'], ['etats-unis', 'Estados Unidos'], ['etats unis', 'Estados Unidos'], ['espana', 'Espanha'], ['espagne', 'Espanha'], ['francia', 'França'], ['italie', 'Itália'], ['alemania', 'Alemanha'], ['allemagne', 'Alemanha'], ['deutschland', 'Alemanha'],
  ['uk', 'Reino Unido'], ['royaume-uni', 'Reino Unido'], ['england', 'Reino Unido'], ['belgique', 'Bélgica'], ['belgium', 'Bélgica'], ['suisse', 'Suíça'], ['suiza', 'Suíça'], ['switzerland', 'Suíça'], ['mexique', 'México'], ['netherlands', 'Holanda'], ['pays-bas', 'Holanda'], ['ireland', 'Irlanda'], ['irlande', 'Irlanda'],
  ['luxembourg', 'Luxemburgo'], ['austria', 'Áustria'], ['morocco', 'Marrocos'], ['maroc', 'Marrocos'], ['uruguay', 'Uruguai'], ['paraguay', 'Paraguai'], ['perou', 'Peru'], ['colombie', 'Colômbia'], ['ecuador', 'Equador'], ['japan', 'Japão'], ['australia', 'Austrália']]) PAISES.set(outro, p);
// Siglas só valem na coluna de país: no fim de um endereço, "SC" ou "PE" é estado.
const SIGLAS = { pt: 'Portugal', us: 'Estados Unidos', ca: 'Canadá', fr: 'França', es: 'Espanha', it: 'Itália', de: 'Alemanha', gb: 'Reino Unido', ie: 'Irlanda', ch: 'Suíça', be: 'Bélgica', nl: 'Holanda', lu: 'Luxemburgo', at: 'Áustria', ar: 'Argentina', uy: 'Uruguai', py: 'Paraguai', cl: 'Chile', bo: 'Bolívia', pe: 'Peru', co: 'Colômbia', ec: 'Equador', mx: 'México', ao: 'Angola', mz: 'Moçambique', ma: 'Marrocos' };
export function local(endereco) {
  const e = limpo(endereco), r = { cidade: '', uf: '', pais: '' };
  if (!e) return r;
  r.pais = PAISES.get(norm(e.split(',').at(-1))) || '';
  const m = [...e.matchAll(/([^,]+) - ([A-Z]{2})(?=,|$)/g)].pop();
  if (m) { r.cidade = m[1].split(' - ').pop().trim(); r.uf = m[2]; return r; }
  const u = e.match(/([^,]+), ([A-Z]{2}), (?:\d{5}-\d{3}, )?Brasil$/);
  if (u) { r.cidade = u[1].split(' - ').pop().trim(); r.uf = u[2]; return r; }
  if (!r.pais || r.pais === 'Brasil') return r;
  // Fora do Brasil: "Miami, FL 33101, USA" e "75001 Paris, France".
  const p = e.split(',').map((x) => x.trim()).slice(0, -1), eua = p.at(-1)?.match(/^([A-Z]{2})(?: [A-Z\d][A-Z\d -]{2,9})?$/), cep = p.map((x) => x.match(/^\d{4,5}(?:-\d{3})?\s+(\p{L}[\p{L}\s.'-]*)$/u)).filter(Boolean).pop();
  if (eua && p.length > 1) { r.cidade = p.at(-2); r.uf = eua[1]; } else if (cep) r.cidade = cep[1].replace(/ [A-Z]{2}$/, '');
  return r;
}

/* ---------- Colunas de planilha ---------- */
// Os nomes de cada campo estão em ordem de preferência e cobrem os extratores comuns do Google Maps e as exportações deste CRM.
export const CAMPOS = [
  { id: 'nome', nome: 'Nome comercial', obrigatorio: true, nomes: ['name', 'nome', 'nome comercial', 'empresa', 'title', 'titulo', 'business name', 'company', 'estabelecimento', 'razao social', 'company name', 'store name', 'place name', 'nom', 'nom de l entreprise', 'nom commercial', 'raison sociale', 'enseigne', 'etablissement', 'nombre', 'nombre comercial', 'nombre de la empresa', 'nombre del negocio', 'negocio', 'razon social', 'nome fantasia', 'nome da empresa', 'q bf1pd'] },
  { id: 'endereco', nome: 'Endereço completo', nomes: ['fulladdress', 'full address', 'endereco completo', 'endereco', 'address', 'formatted address', 'location address', 'complete address', 'adresse', 'adresse complete', 'direccion', 'direccion completa', 'domicilio', 'endereco da empresa', 'localizacao', 'address full', 'endereco formatado'] },
  { id: 'cidade', nome: 'Cidade', nomes: ['cidade', 'city', 'municipio', 'town', 'locality', 'ville', 'commune', 'localite', 'ciudad', 'localidad', 'localidade'] },
  { id: 'uf', nome: 'Estado', nomes: ['uf', 'estado', 'state', 'us state', 'state code', 'province', 'region', 'provincia', 'departement', 'departamento', 'administrative area level 1'] },
  { id: 'pais', nome: 'País', nomes: ['pais', 'country', 'country code', 'pays', 'nacion', 'country name'] },
  { id: 'categorias', nome: 'Categorias', nomes: ['categories', 'categorias', 'categoria', 'category', 'category name', 'subtypes', 'type', 'main category', 'primary category', 'business category', 'business type', 'industry', 'types', 'categorie', 'categories google', 'secteur', 'secteur d activite', 'type d activite', 'activite', 'rubro', 'giro', 'sector', 'tipo', 'tipo de negocio', 'ramo de atividade', 'atividade', 'category names', 'all categories'] },
  { id: 'telefone', nome: 'Telefone', nomes: ['phones', 'phone', 'telefone', 'telefones', 'phone number', 'fone', 'celular', 'phone unformatted', 'contato', 'telephone', 'tel', 'mobile', 'phone 1', 'phones 1', 'contact phone', 'international phone number', 'formatted phone number', 'numero de telephone', 'portable', 'telefono', 'telefono 1', 'numero de telefono', 'movil', 'telefone 1', 'numero de telefone', 'contact', 'usdl k'] },
  { id: 'whatsapp', nome: 'WhatsApp', nomes: ['whats app', 'whatsapp', 'whats', 'wpp', 'whatsapp number', 'numero de whatsapp', 'whatsapp business', 'zap', 'link whatsapp', 'whatsapp link'] },
  { id: 'email', nome: 'E-mail', nomes: ['email', 'emails', 'e mail', 'email 1', 'mail', 'email address', 'courriel', 'adresse email', 'adresse e mail', 'adresse mail', 'correo', 'correo electronico', 'e mails', 'email contact', 'contact email'] },
  { id: 'site', nome: 'Site', nomes: ['website', 'site', 'site atual', 'web site', 'web', 'pagina', 'web url', 'website url', 'company website', 'homepage', 'domain', 'site web', 'site internet', 'url du site', 'sitio web', 'pagina web', 'sitio', 'site da empresa', 'dominio', 'lcr4fd href'] },
  { id: 'instagram', nome: 'Instagram', nomes: ['instagram', 'instagrams', 'insta', 'instagram url', 'link instagram', 'perfil instagram', 'instagram link', 'instagram profile'] },
  { id: 'facebook', nome: 'Facebook', nomes: ['facebook', 'facebooks', 'fb', 'facebook url', 'link facebook', 'pagina facebook', 'facebook link', 'page facebook', 'facebook page'] },
  { id: 'tiktok', nome: 'TikTok', nomes: ['tiktok', 'tiktoks', 'tik tok'] },
  { id: 'redes', nome: 'Redes sociais (JSON)', nomes: ['social medias', 'social media', 'redes sociais'] },
  { id: 'outro_link', nome: 'Outro link', nomes: ['outro link', 'link da bio', 'other link'] },
  { id: 'nota', nome: 'Nota no Google', nomes: ['average rating', 'nota', 'rating', 'avaliacao media', 'total score', 'stars', 'nota no google', 'avaliacao', 'google rating', 'reviews average', 'score', 'average score', 'note', 'note moyenne', 'note google', 'evaluation', 'calificacion', 'valoracion', 'puntuacion', 'media de avaliacoes', 'classificacao', 'mw4etd'] },
  { id: 'avaliacoes', nome: 'Número de avaliações', nomes: ['review count', 'avaliacoes', 'reviews', 'reviews count', 'numero de avaliacoes', 'total reviews', 'user ratings total', 'number of reviews', 'reviews number', 'rating count', 'ratings count', 'google reviews', 'user rating count', 'qtd avaliacoes', 'quantidade de avaliacoes', 'quantidade avaliacoes', 'total de avaliacoes', 'n de avaliacoes', 'avis', 'nombre d avis', 'nb avis', 'nombre avis', 'avis google', 'resenas', 'numero de resenas', 'cantidad de resenas', 'opiniones', 'numero de opiniones', 'valoraciones', 'uy7f9'] },
  { id: 'maps', nome: 'Google Maps', nomes: ['google maps url', 'google maps', 'maps', 'maps url', 'location link', 'link do maps', 'url', 'google maps link', 'google map', 'link google maps', 'lien google maps', 'enlace google maps', 'place url', 'google url', 'gmaps', 'google maps uri', 'link do google maps', 'hfpxzc href', 'link'] },
  { id: 'foto', nome: 'Foto', nomes: ['featured image', 'foto', 'photo', 'image url', 'imagem', 'image', 'thumbnail', 'photos', 'main image', 'image urls', 'picture', 'images', 'fotos', 'fotografia', 'fotografias', 'imagens', 'imagen', 'imagenes', 'photo url', 'thumbnail url', 'logo'] },
  { id: 'avaliacoes_url', nome: 'Link das avaliações', nomes: ['review url', 'reviews link', 'link das avaliacoes'] },
  { id: 'busca_url', nome: 'Perfil na busca do Google', nomes: ['google knowledge url', 'perfil no google'] },
  { id: 'horarios', nome: 'Horários', nomes: ['opening hours', 'horarios', 'horario', 'horario de funcionamento', 'working hours', 'hours', 'business hours', 'open hours', 'opening times', 'weekday text', 'horaires', 'horaires d ouverture', 'heures d ouverture', 'horario de atencion', 'horario de apertura', 'horarios de atencion', 'funcionamento', 'horarios de funcionamento'] },
  { id: 'reivindicado', nome: 'Perfil reivindicado', nomes: ['claimed', 'reivindicado', 'verified'] },
  { id: 'latitude', nome: 'Latitude', nomes: ['latitude', 'lat', 'location lat', 'geometry location lat', 'gps coordinates latitude', 'coordinates latitude'] },
  { id: 'longitude', nome: 'Longitude', nomes: ['longitude', 'lng', 'lon', 'long', 'location lng', 'geometry location lng', 'gps coordinates longitude', 'coordinates longitude', 'longitud'] },
  { id: 'plus_code', nome: 'Plus Code', nomes: ['plus code'] },
  { id: 'cid', nome: 'CID do Google', nomes: ['cid', 'google cid'] },
  { id: 'place_id', nome: 'Place ID', nomes: ['place id', 'placeid', 'google place id', 'google id'] },
  { id: 'coordenadas', nome: 'Coordenadas (lat, long)', nomes: ['coordenadas', 'coordenadas geograficas', 'coordinates', 'gps coordinates', 'coordonnees', 'coordonnees gps', 'gps', 'lat long', 'lat lng', 'latlng', 'geo'] },
  { id: 'rua', nome: 'Rua', nomes: ['rua', 'logradouro', 'street', 'street address', 'street name', 'rue', 'calle', 'address line 1', 'address 1'] },
  { id: 'numero', nome: 'Número', nomes: ['numero', 'street number', 'num'] },
  { id: 'bairro', nome: 'Bairro', nomes: ['bairro', 'neighborhood', 'neighbourhood', 'district', 'quartier', 'barrio', 'colonia'] },
  { id: 'cep', nome: 'CEP', nomes: ['cep', 'zip', 'zip code', 'zipcode', 'postal code', 'postcode', 'code postal', 'codigo postal'] },
  { id: 'segmento', nome: 'Segmento', nomes: ['segmento', 'segment', 'nicho', 'niche'] },
  { id: 'status', nome: 'Status comercial', nomes: ['status', 'status comercial', 'etapa'] },
  { id: 'proximo_contato', nome: 'Próximo contato', nomes: ['proximo contato'] },
  { id: 'observacoes', nome: 'Observações', nomes: ['observacoes', 'anotacoes', 'notas', 'notes', 'remarks', 'comentarios', 'comentario', 'remarques', 'commentaires', 'observaciones'] }
];
const titulo = (s) => norm(String(s).replace(/([a-z])([A-Z])/g, '$1 $2')).replace(/[^a-z0-9]+/g, ' ').trim();
// "Nome da Empresa 1" e "nome empresa" dizem a mesma coisa.
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'del', 'du', 'des', 'd', 'l', 'la', 'le', 'les', 'el', 'los', 'the', 'of', 'a', 'o', 'n', 'no', 'google', 'empresa', 'company', 'business']);
const essencia = (t) => t.split(' ').filter((p) => p && !LIGACAO.has(p) && !/^\d+$/.test(p)).join(' ');
const mapa_ = (v) => /^https?:\/\/([\w-]+\.)*(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|google\.[a-z.]+\/\?cid=)/i.test(v) || /[?&]cid=\d{5}/.test(v);
const imagem = (v) => /^https?:\/\/\S+(googleusercontent\.com|ggpht\.com|\.(jpe?g|png|webp)(\?|$))/i.test(v);
// Quando o nome da coluna não ajuda, os valores dizem o que ela é. Só vale para formatos inconfundíveis.
const PELO_VALOR = [['maps', mapa_], ['foto', imagem], ['instagram', (v) => /instagram\.com\//i.test(v)], ['facebook', (v) => /(facebook|fb)\.com\//i.test(v)], ['tiktok', (v) => /tiktok\.com\//i.test(v)], ['whatsapp', (v) => /(wa\.me|whatsapp\.com)\//i.test(v)],
  ['email', (v) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v)], ['telefone', (v) => /^\+?[(\d][\d\s().-]{8,20}$/.test(v) && /[\s()+-]/.test(v) && !/^\d+\.\d+$/.test(v) && !!telefone(v)], ['site', (v) => /^(https?:\/\/|www\.)\S+$/i.test(v) && !/google\.|schema\.org/i.test(v)]];

/* Associa as colunas aos campos: nome exato, nome parecido e, por fim, o conteúdo. Devolve também quais vieram do conteúdo. */
export function reconhecer(colunas, linhas = []) {
  const mapa = {}, usadas = new Set(), porNome = new Map(), pelo_conteudo = [], amostras = new Map();
  const valores = (c) => { if (!amostras.has(c)) amostras.set(c, linhas.slice(0, 80).map((l) => limpo(l[c])).filter(Boolean)); return amostras.get(c); };
  const maioria = (c, ok) => { const v = valores(c); return v.length > 0 && v.filter(ok).length / v.length >= 0.6; };
  const usar = (id, c) => { mapa[id] = c; usadas.add(c); };
  for (const c of colunas) if (!porNome.has(titulo(c))) porNome.set(titulo(c), c);
  for (const campo of CAMPOS) for (const n of campo.nomes) {
    const c = porNome.get(n);
    if (!c || usadas.has(c)) continue;
    // "url" e "link" servem para qualquer coisa: só são o mapa se os valores forem do mapa.
    if (['url', 'link'].includes(n) && valores(c).length && !maioria(c, mapa_)) continue;
    usar(campo.id, c); break;
  }
  const parecidos = new Map(); for (const c of colunas) if (!usadas.has(c)) { const k = essencia(titulo(c)); if (k && !parecidos.has(k)) parecidos.set(k, c); }
  for (const campo of CAMPOS) if (!mapa[campo.id]) for (const n of campo.nomes) { const c = parecidos.get(essencia(n)); if (c && !usadas.has(c) && !['url', 'link', 'tipo', 'type'].includes(n)) { usar(campo.id, c); break; } }
  for (const [id, ok] of PELO_VALOR) if (!mapa[id]) { const c = colunas.find((x) => !usadas.has(x) && !/review|avalia|avis|resena|pedido|order|menu|reserv|book/.test(titulo(x)) && maioria(x, ok)); if (c) { usar(id, c); pelo_conteudo.push(id); } }
  return { mapa, pelo_conteudo };
}
export const mapear = (colunas, linhas) => reconhecer(colunas, linhas).mapa;

const DIAS = ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
const SEMANA = [/^(segunda|seg|monday|mon|lundi|lun|lunes)/, /^(terca|ter|tuesday|tue|mardi|mar|martes)/, /^(quarta|qua|wednesday|wed|mercredi|mer|miercoles|mie)/, /^(quinta|qui|thursday|thu|jeudi|jeu|jueves|jue)/, /^(sexta|sex|friday|fri|vendredi|ven|viernes|vie)/, /^(sabado|sab|saturday|sat|samedi|sam)/, /^(domingo|dom|sunday|sun|dimanche|dim)/];
function lerHorarios(t) {
  const h = Object.fromEntries([...limpo(t).matchAll(/([a-zà-ü]+(?:-feira)?):\s*\[([^\]]*)\]/gi)].map((a) => [a[1].toLowerCase(), a[2]])), iguais = DIAS.filter((d) => h[d]).map((d) => [d, h[d]]);
  if (iguais.length || !limpo(t)) return iguais;
  // Outros extratores: {"Monday":"9-18"}, [{"day":"lundi","hours":"9h-18h"}] ou "Monday: 9 AM–5 PM; Tuesday: ...".
  const pares = []; let o = null; try { o = JSON.parse(limpo(t)); } catch { /* é texto corrido */ }
  if (Array.isArray(o) && o.every((x) => x && typeof x === 'object')) for (const x of o) pares.push([x.day || x.dia || x.jour, x.hours || x.horario || x.horas || x.heures]);
  else if (o && typeof o === 'object' && !Array.isArray(o)) pares.push(...Object.entries(o));
  else for (const m of (Array.isArray(o) ? o.join('\n') : limpo(t)).matchAll(/(\p{L}{3,}(?:-feira)?)\.?\s*[:,]\s*(.*?)(?=(?:[;|\n,]\s*|\s{2,})\p{L}{3,}(?:-feira)?\.?\s*[:,]\s*|[;|\n]|$)/gsu)) pares.push([m[1], m[2]]);
  const r = []; for (const [dia, horas] of pares) { const i = SEMANA.findIndex((re) => re.test(norm(dia))), x = (Array.isArray(horas) ? horas.join(', ') : String(horas ?? '')).trim().slice(0, 80); if (i >= 0 && x) r[i] ??= [DIAS[i], x]; }
  const lidos = r.filter(Boolean); return lidos.length ? lidos : [['informado', limpo(t).slice(0, 300)]];
}
export function data(t) {
  const s = limpo(t), br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/), iso = br ? `${br[3]}-${br[2]}-${br[1]}` : s;
  return /^\d{4}-\d\d-\d\d$/.test(iso) && !Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : '';
}
const numero = (t) => { const n = Number(limpo(t).replace(',', '.')); return limpo(t) !== '' && Number.isFinite(n) ? n : null; };
export const emails = (t) => [...new Set(limpo(t).split(/[,;\s]+/).filter((e) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)))].slice(0, 10);

/* O endereço que o Google mostra como "site" muitas vezes é uma rede social ou página de links: isso não é site próprio. */
export function classificarSite(endereco) {
  const h = dominio(endereco);
  if (!h) return null;
  if (/(^|\.)instagram\.com$/.test(h)) return 'instagram';
  if (/(^|\.)(facebook\.com|fb\.com)$/.test(h)) return 'facebook';
  if (/(^|\.)tiktok\.com$/.test(h)) return 'tiktok';
  if (/^(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)$/.test(h)) return 'whatsapp';
  if (/(^|\.)(linktr\.ee|lnk\.bio|beacons\.ai|bio\.link|linkbio\.co)$/.test(h)) return 'Link da bio';
  if (/(^|\.)99app\.com$/.test(h)) return 'Pedidos 99';
  if (/(^|\.)ifood\.com\.br$/.test(h)) return 'iFood';
  if (/(^|\.)(linkin\.bio|linkr\.bio|taplink\.cc|taplink\.at|campsite\.bio|allmylinks\.com|solo\.to|msha\.ke|many\.link|link\.me|bio\.site|linklist\.bio)$/.test(h)) return 'Link da bio';
  if (/(^|\.)(twitter\.com|x\.com)$/.test(h)) return 'X';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return 'YouTube';
  if (/(^|\.)linkedin\.com$/.test(h)) return 'LinkedIn';
  if (/(^|\.)pinterest\.[a-z.]+$/.test(h)) return 'Pinterest';
  if (/(^|\.)(threads\.net|threads\.com)$/.test(h)) return 'Threads';
  if (/^(t\.me|telegram\.me)$/.test(h)) return 'Telegram';
  if (/(^|\.)(ubereats\.com|rappi\.com(\.br)?|aiqfome\.com|goomer\.app|anota\.ai|deliverymuch\.com\.br|glovoapp\.com|deliveroo\.[a-z.]+|just-eat\.[a-z.]+)$/.test(h)) return 'Página de pedidos';
  if (/(^|\.)(booksy\.com|trinks\.com|fresha\.com|planity\.com|treatwell\.[a-z.]+|doctoralia\.[a-z.]+|doctolib\.[a-z.]+)$/.test(h)) return 'Página de agendamento';
  if (/(^|\.)(tripadvisor\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|yelp\.[a-z.]+|pagesjaunes\.fr|paginasamarillas\.[a-z.]+)$/.test(h)) return 'Página em diretório';
  if (/^(maps\.app\.goo\.gl|goo\.gl|g\.page|g\.co|maps\.google\.[a-z.]+|google\.[a-z.]+)$/.test(h)) return 'Página do Google';
  return 'site';
}

/* Uma linha da planilha vira uma empresa. O que não veio fica nulo, e os avisos dizem o que foi recusado. */
export function deLinha(linha, mapa) {
  const cru = (id) => (mapa[id] ? linha[mapa[id]] : undefined), v = (id) => limpo(cru(id)), avisos = [];
  const e = { nome: v('nome').slice(0, 200), endereco: v('endereco').slice(0, 500) };
  const lido = (id, aviso) => { const t = v(id), u = url(t); if (t && !u) avisos.push(`${aviso} inválido: ${t.slice(0, 60)}`); return u; };

  // Endereço em pedaços vira um só, no formato do Google Maps.
  const uma = (t) => t.replace(/\s*\n\s*/g, ', ').replace(/\s+/g, ' ').replace(/(\s*,\s*)+/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '');
  const rua = [v('rua'), v('numero')].filter(Boolean).join(', '), montado = rua ? [[rua, v('bairro')].filter(Boolean).join(' - '), [v('cidade'), v('uf')].filter(Boolean).join(' - '), v('cep'), v('pais')].filter(Boolean).join(', ') : '';
  e.endereco = (/[\n]| {2}|,\s*,|^[,\s]|[,\s]$/.test(e.endereco) ? uma(e.endereco) : e.endereco) || uma(montado).slice(0, 500);
  const l = local(e.endereco);
  e.cidade = v('cidade') || l.cidade; e.uf = v('uf') || l.uf;
  if (/^[a-z]{2}$/i.test(e.uf)) e.uf = e.uf.toUpperCase();
  e.pais = PAISES.get(norm(v('pais'))) || SIGLAS[norm(v('pais'))] || v('pais') || l.pais;
  e.categorias = v('categorias').replace(/^\[|\]$|"/g, '').split(/[,;|]| [·•>] /).map((c) => c.trim()).filter(Boolean).map((c) => (c === 'Service establishment' ? 'Prestador de serviços' : c)).slice(0, 30);

  const f = primeiroTelefone(v('telefone'), e.pais);
  if (v('telefone') && !f) avisos.push(`Telefone inválido: ${v('telefone').slice(0, 40)}`);
  e.telefone = f?.texto || ''; e.digitos = f?.digitos || '';
  const wa = v('whatsapp').match(/(?:wa\.me\/|phone=)(\d+)/)?.[1], w = v('whatsapp') ? (wa ? telefone('+' + wa) : primeiroTelefone(v('whatsapp'), e.pais)) : null;
  if (v('whatsapp') && !w) avisos.push(`WhatsApp inválido: ${v('whatsapp').slice(0, 40)}`);
  e.whatsapp = w?.digitos || (f?.celular ? f.digitos : '');
  e.emails = emails(cru('email'));

  Object.assign(e, { site: '', instagram: '', facebook: '', tiktok: '', outro_link: '', outro_tipo: '' });
  let sociais = {}; try { sociais = JSON.parse(v('redes') || '{}') || {}; } catch { /* coluna em outro formato */ }
  const web = lido('site', 'Site'), tipo = classificarSite(web);
  if (tipo === 'site') e.site = web;
  else if (tipo === 'whatsapp') { const d = web.match(/(?:wa\.me\/|phone=)\+?(\d+)/)?.[1]; const t = d && telefone('+' + d); if (t && !e.whatsapp) e.whatsapp = t.digitos; }
  else if (['instagram', 'facebook', 'tiktok'].includes(tipo)) e[tipo] = web;
  else if (tipo) { e.outro_link = web; e.outro_tipo = tipo; }
  for (const r of ['instagram', 'facebook', 'tiktok']) e[r] ||= lido(r, r[0].toUpperCase() + r.slice(1)) || url(sociais[r]);
  if (!e.outro_link) { e.outro_link = lido('outro_link', 'Outro link'); if (e.outro_link) e.outro_tipo = classificarSite(e.outro_link) === 'site' ? 'Outro link' : classificarSite(e.outro_link); }

  // Coluna ausente, ainda não processada ou com um valor que não dá para ler é diferente de "não tem".
  const ilegivel = (id) => id !== 'redes' && v(id) !== '' && !url(v(id));
  e.site_conhecido = web || (mapa.site && !pendente(cru('site')) && !ilegivel('site')) ? 1 : 0;
  const redesLidas = ['instagram', 'facebook', 'redes'].some((id) => mapa[id] && cru(id) != null && !pendente(cru(id)) && !ilegivel(id));
  e.redes_conhecidas = e.instagram || e.facebook || e.tiktok || redesLidas ? 1 : 0;

  e.nota = numero(cru('nota'));
  if (e.nota != null && (e.nota < 0 || e.nota > 5)) { avisos.push(`Nota fora de 0 a 5: ${v('nota')}`); e.nota = null; }
  if (e.nota === 0) e.nota = null;
  const qtd = v('avaliacoes').replace(/[.,\s](?=\d{3}(\D|$))/g, '').replace(/[()]/g, '');
  e.avaliacoes = /^\d{1,9}(\.0+)?$/.test(qtd) ? Math.trunc(Number(qtd)) : null;
  if (qtd && e.avaliacoes == null) avisos.push(`Número de avaliações inválido: ${v('avaliacoes').slice(0, 20)}`);

  e.maps = lido('maps', 'Link do Google Maps'); e.foto = url(v('foto').split(/[,;|\s]+(?=https?:)/)[0]); e.avaliacoes_url = url(v('avaliacoes_url')); e.busca_url = url(v('busca_url'));
  // O Excel arredonda números longos: um CID em notação científica é descartado e lido do link do mapa.
  e.cid = /^\d{5,20}$/.test(v('cid')) && !/0{6}$/.test(v('cid')) ? v('cid') : e.maps.match(/[?&]cid=(\d{5,20})/)?.[1] || '';
  e.place_id = /^[\w-]{10,200}$/.test(v('place_id')) ? v('place_id') : '';
  e.horarios = lerHorarios(cru('horarios'));
  e.reivindicado = /^(yes|true|sim|1)$/i.test(v('reivindicado')) ? 1 : /^(no|false|n[aã]o|0)$/i.test(v('reivindicado')) ? 0 : null;
  const par = v('coordenadas').match(/(-?\d{1,3}\.\d+)[^\d-]+(-?\d{1,3}\.\d+)/) || (mapa.latitude ? null : e.maps.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/) || e.maps.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/));
  const lat = numero(cru('latitude')) ?? (par ? Number(par[1]) : null), lng = numero(cru('longitude')) ?? (par ? Number(par[2]) : null);
  e.latitude = lat != null && Math.abs(lat) <= 90 ? lat : null; e.longitude = lng != null && Math.abs(lng) <= 180 ? lng : null;
  e.plus_code = v('plus_code').slice(0, 40);
  const st = norm(v('status'));
  e.status = st ? STATUS.find((s) => s.id === st || norm(s.nome) === st)?.id || STATUS_ANTIGO.find((s) => norm(s[0]) === st)?.[1] || '' : '';
  if (st && !e.status) avisos.push(`Status desconhecido: ${v('status').slice(0, 30)}`);
  e.proximo_contato = data(cru('proximo_contato')); e.observacoes = v('observacoes').slice(0, 10000);
  e.segmento = v('segmento').slice(0, 60);
  return { empresa: e, avisos };
}

/* ---------- Pontuação ---------- */
export const PONTUACAO_PADRAO = {
  pesos: { site: 40, qualidade: 25, avaliacoes: 25, nota: 15, contato: 15, redes: 5 },
  avaliacoes_teto: 1000, nota_cheia: 4.5, nota_boa: 4, nota_minima: 3.5, alta: 90, media: 60
};
export const CRITERIOS = { site: 'Sem site próprio', qualidade: 'Site atual com problemas', avaliacoes: 'Volume de avaliações', nota: 'Nota no Google', contato: 'Facilidade de contato', redes: 'Presença nas redes sociais' };

export function validarPontuacao(c) {
  const n = (v, min, max, nome) => { const x = Number(v); if (v === '' || v == null || !Number.isFinite(x) || x < min || x > max) throw new Recusa(400, `${nome}: use um número de ${min} a ${max}.`); return x; };
  const r = { pesos: {} };
  for (const k of Object.keys(PONTUACAO_PADRAO.pesos)) r.pesos[k] = n(c?.pesos?.[k], 0, 100, CRITERIOS[k]);
  r.avaliacoes_teto = n(c.avaliacoes_teto, 1, 1e6, 'Avaliações para a pontuação máxima');
  r.nota_cheia = n(c.nota_cheia, 0, 5, 'Nota excelente'); r.nota_boa = n(c.nota_boa, 0, 5, 'Nota boa'); r.nota_minima = n(c.nota_minima, 0, 5, 'Nota mínima');
  r.alta = n(c.alta, 1, 100, 'Oportunidade alta'); r.media = n(c.media, 0, 100, 'Oportunidade média');
  if (!(r.nota_cheia >= r.nota_boa && r.nota_boa >= r.nota_minima)) throw new Recusa(400, 'As notas precisam ir da maior para a menor.');
  if (r.alta <= r.media) throw new Recusa(400, 'O limite de oportunidade alta precisa ser maior que o da média.');
  if (!Object.entries(r.pesos).some(([k, p]) => k !== 'qualidade' && p > 0)) throw new Recusa(400, 'Pelo menos um critério precisa ter peso.');
  if (r.pesos.qualidade > r.pesos.site) throw new Recusa(400, 'Um site com problemas não pode valer mais que a ausência de site.');
  return r;
}

/*
  Soma dos pesos obtidos sobre os pesos com dado disponível, em escala de 0 a 100.
  Critério sem dado não soma nem desconta, mas a base nunca fica abaixo de 80% do total: pouca informação não vira nota alta.
  "Não tem site" e "site com problemas" se excluem; o segundo só conta quando o site foi analisado de verdade.
*/
export function pontuar(e, c = PONTUACAO_PADRAO) {
  const p = c.pesos, m = [];
  const por = (id, parte, texto, max = p[id]) => m.push({ id, nome: CRITERIOS[id], pontos: parte == null ? null : Math.round(parte * max * 10) / 10, max, texto });
  if (e.site) {
    por('site', 0, 'Tem site próprio');
    por('qualidade', e.qualidade_site == null ? null : (100 - e.qualidade_site) / 100, e.qualidade_site == null ? 'Site ainda não analisado' : `Site com qualidade ${e.qualidade_site} de 100`);
  } else por('site', e.site_conhecido ? 1 : null, e.site_conhecido === 2 ? 'Confirmado: não tem site' : e.site_conhecido ? 'Sem site informado' : 'Site não verificado');
  por('avaliacoes', e.avaliacoes == null ? null : Math.min(1, Math.log10(e.avaliacoes + 1) / Math.log10(c.avaliacoes_teto + 1)), e.avaliacoes == null ? 'Sem dado' : `${e.avaliacoes.toLocaleString('pt-BR')} avaliações`);
  por('nota', e.nota == null ? null : e.nota >= c.nota_cheia ? 1 : e.nota >= c.nota_boa ? 2 / 3 : e.nota >= c.nota_minima ? 1 / 3 : 0, e.nota == null ? 'Sem dado' : `Nota ${e.nota.toLocaleString('pt-BR')}`);
  por('contato', e.whatsapp ? 1 : e.digitos ? 2 / 3 : e.emails?.length ? 1 / 3 : 0, e.whatsapp ? 'Tem WhatsApp ou celular' : e.digitos ? 'Tem telefone' : e.emails?.length ? 'Só e-mail' : 'Sem contato');
  const redes = [e.instagram, e.facebook, e.tiktok].filter(Boolean).length;
  por('redes', redes ? 1 : e.redes_conhecidas ? 0 : null, redes ? `${redes} ${redes === 1 ? 'rede encontrada' : 'redes encontradas'}` : e.redes_conhecidas ? 'Nenhuma rede encontrada' : 'Redes não verificadas');

  const base = m.filter((x) => x.id !== 'qualidade'), total = base.reduce((a, x) => a + x.max, 0);
  const comDado = base.filter((x) => x.pontos != null).reduce((a, x) => a + x.max, 0), soma = m.reduce((a, x) => a + (x.pontos || 0), 0);
  const pontos = Math.max(0, Math.min(100, Math.round((100 * soma) / Math.max(comDado, total * 0.8, 1))));
  return { pontos, faixa: pontos >= c.alta ? 'Alta' : pontos >= c.media ? 'Média' : 'Baixa', motivos: m, cobertura: Math.round((100 * comDado) / (total || 1)) };
}
