/* Movimento da interface. O conteúdo nasce visível: se a animação não rodar, nada some. Respeita "reduzir movimento" do sistema. */
import { animate, stagger } from './motion.js';
import { $$, num, reais } from './nucleo.js';

const SAIDA = [0.16, 1, 0.3, 1];
export const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;
// As atualizações automáticas redesenham a tela sem repetir as entradas.
export const movimento = { ligado: true };
const parado = () => !movimento.ligado || calmo();

const soltar = (l, props) => { for (const e of l) for (const p of props) e.style.removeProperty(p); };
/* Entrada escalonada: cada item chega um pouco depois do anterior. */
export function entrar(els, { de = 10, atraso = 0.035, duracao = 0.45 } = {}) {
  const l = [...els].slice(0, 40); if (!l.length || parado()) return;
  const a = animate(l, { opacity: [0, 1], transform: [`translateY(${de}px)`, 'translateY(0px)'] }, { duration: duracao, delay: stagger(atraso), ease: SAIDA });
  a.finished.then(() => soltar(l, ['opacity', 'transform']), () => soltar(l, ['opacity', 'transform']));
}
export function aparecer(el) { if (el && !parado()) animate(el, { opacity: [0, 1] }, { duration: 0.25 }).finished.then(() => soltar([el], ['opacity']), () => {}); }

/* Números que contam até o valor. Na primeira vez saem do zero; depois, do valor anterior, e o cartão que mudou recebe um destaque breve. */
const pct = (n) => n.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const FORMATOS = { num: (n) => num(Math.round(n)), reais: (n) => reais(Math.round(n), true), pct };
export function numeros(raiz, memoria) {
  for (const el of $$('[data-n]', raiz)) {
    const fim = Number(el.dataset.n), k = el.dataset.k, antes = k ? memoria?.get(k) : undefined, f = FORMATOS[el.dataset.f || 'num'], mudou = antes !== undefined && antes !== fim; if (k) memoria?.set(k, fim);
    if (mudou) destacar(el.closest('[data-pulsa]'));
    const de = antes ?? (movimento.ligado ? 0 : fim); if (de === fim || calmo()) continue;
    // A tela pode ainda não estar no documento: a contagem só começa quando ela entra. O valor certo aparece de qualquer jeito, mesmo sem quadros.
    const dura = Math.min(900, 420 + 90 * Math.log10(Math.abs(fim - de) + 1)), certo = f(fim); let t0 = null, acabou = false;
    const passo = (t) => { if (acabou) return; if (!el.isConnected) return requestAnimationFrame(passo); t0 ??= t; const p = Math.min(1, (t - t0) / dura), x = 1 - (1 - p) ** 4; el.textContent = p === 1 ? certo : f(de + (fim - de) * x); if (p < 1) requestAnimationFrame(passo); else acabou = true; };
    el.textContent = f(de); requestAnimationFrame(passo); setTimeout(() => { if (!acabou) { acabou = true; el.textContent = certo; } }, 2000);
  }
}
export function destacar(el) { if (!el || calmo()) return; el.classList.remove('atualizado'); void el.offsetWidth; el.classList.add('atualizado'); el.addEventListener('animationend', () => el.classList.remove('atualizado'), { once: true }); }

/* Reordenar ou filtrar: cada item desliza do lugar antigo para o novo. */
export function reorganizar(raiz, seletor, chave, pintar) {
  if (calmo()) return pintar();
  const antes = new Map($$(seletor, raiz).map((e) => [e.dataset[chave], e.getBoundingClientRect()])); pintar();
  const novos = [];
  for (const e of $$(seletor, raiz)) {
    const a = antes.get(e.dataset[chave]); if (!a) { novos.push(e); continue; }
    const b = e.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top;
    if (x || y) animate(e, { transform: [`translate(${x}px,${y}px)`, 'translate(0px,0px)'] }, { duration: 0.38, ease: SAIDA }).finished.then(() => soltar([e], ['transform']), () => {});
  }
  entrar(novos, { atraso: 0.02, duracao: 0.3 });
}
