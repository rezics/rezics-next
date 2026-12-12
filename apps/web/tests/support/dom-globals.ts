import type { Window } from 'happy-dom';

type Options = { preserveWritability?: boolean };

// Install only the globals needed by this fixture. Restore the original descriptor,
// including getters on host globals such as navigator, even if setup fails part way.
export function installDomGlobals(globals: Record<string, unknown>, { preserveWritability = false }: Options = {}) {
  const previous = new Map<string, PropertyDescriptor | undefined>();
  function restore() {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    previous.clear();
  }
  try {
    for (const [key, value] of Object.entries(globals)) {
      previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      // Omitting writable preserves an existing data property's flag and makes a new one read-only.
      Object.defineProperty(
        globalThis,
        key,
        preserveWritability ? { configurable: true, value } : { configurable: true, writable: true, value },
      );
    }
  } catch (error) {
    restore();
    throw error;
  }
  return restore;
}

export function installReactGlobals(window: Window, extra: Record<string, unknown> = {}, options?: Options) {
  return installDomGlobals(
    {
      window,
      document: window.document,
      navigator: window.navigator,
      HTMLElement: window.HTMLElement,
      Element: window.Element,
      Node: window.Node,
      IS_REACT_ACT_ENVIRONMENT: true,
      ...extra,
    },
    options,
  );
}

export function installLayoutGlobals(window: Window, extra: Record<string, unknown> = {}, options?: Options) {
  return installReactGlobals(
    window,
    {
      Document: window.Document,
      DocumentFragment: window.DocumentFragment,
      MutationObserver: window.MutationObserver,
      ResizeObserver: window.ResizeObserver,
      getComputedStyle: window.getComputedStyle.bind(window),
      requestAnimationFrame: window.requestAnimationFrame.bind(window),
      cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
      ...extra,
    },
    options,
  );
}
