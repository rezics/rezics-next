// A composition can start before React listens. Record its presence on the native field, never its contents.
export const nativeSearchComposition = String.raw`(() => {
  const mark = ({ target, type }) => {
    if (target instanceof HTMLInputElement && target.hasAttribute('data-native-search'))
      target.rezicsComposing = type === 'compositionstart';
  };
  document.addEventListener('compositionstart', mark, true);
  document.addEventListener('compositionend', mark, true);
  document.addEventListener('rezics:search-ready', () => {
    document.removeEventListener('compositionstart', mark, true);
    document.removeEventListener('compositionend', mark, true);
  }, { once: true });
})();`;

export function retireNativeSearchComposition() {
  document.dispatchEvent(new Event('rezics:search-ready'));
}

export function takeNativeComposition(field: HTMLInputElement & { rezicsComposing?: boolean }): boolean {
  const composing = field.rezicsComposing === true;
  delete field.rezicsComposing;
  return composing;
}
