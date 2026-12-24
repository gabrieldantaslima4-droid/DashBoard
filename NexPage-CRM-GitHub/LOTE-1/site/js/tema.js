/* Aplica o tema antes de a página aparecer. Sem escolha salva, segue o sistema. */
(() => {
  let t = null; try { t = localStorage.getItem('nexpage-tema'); } catch { /* armazenamento bloqueado */ }
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  const aplicar = () => { document.documentElement.dataset.theme = t || (sistema.matches ? 'dark' : 'light'); };
  aplicar(); sistema.addEventListener('change', aplicar);
  globalThis.trocarTema = () => { t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('nexpage-tema', t); } catch { /* vale só agora */ }
    const raiz = document.documentElement; if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return aplicar();
    raiz.classList.add('trocando-tema'); const vt = document.startViewTransition(aplicar); vt.ready.catch(() => {}); vt.finished.catch(() => {}).then(() => raiz.classList.remove('trocando-tema'));
  };
})();
