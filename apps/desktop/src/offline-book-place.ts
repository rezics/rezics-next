/** An offset belongs only to this history entry in the nonpersistent packaged reader. */
export function rememberChapterScroll() {
  const entry = window.navigation.currentEntry;
  if (!entry) return;
  const saved = entry.getState();
  const article = '[data-slot="downloaded-book-chapter"] article';

  // The chapter becomes scrollable only after the host admits and renders its bytes.
  if (typeof saved === 'number' && Number.isFinite(saved) && saved > 0) {
    const ready = new MutationObserver(() => {
      if (!document.querySelector(article)) return;
      ready.disconnect();
      window.scrollTo({ top: saved, behavior: 'instant' });
    });
    ready.observe(document, { childList: true, subtree: true });
    window.addEventListener('pagehide', () => ready.disconnect(), { once: true });
  }

  window.addEventListener('scrollend', () => {
    if (window.navigation.currentEntry !== entry || !document.querySelector(article)) return;
    // Choosing a translation at the top of the page is a detour from the passage.
    if (document.querySelector('details[data-slot="downloaded-chapters"]:is([open], :focus-within)')) return;
    window.navigation.updateCurrentEntry({ state: window.scrollY });
  });
}
