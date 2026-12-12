import type { Window } from 'happy-dom';

type Options = {
  preserveWritability?: boolean;
  // A fixture may replace e.g. fetch only after importing the application.
  restoreAlso?: readonly string[];
};

// Install only the globals needed by this fixture. Restore the original descriptor,
// including getters on host globals such as navigator, even if setup fails part way.
export function installDomGlobals(
  globals: Record<string, unknown>,
  { preserveWritability = false, restoreAlso = [] }: Options = {},
) {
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
    for (const key of restoreAlso) {
      if (!previous.has(key)) previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    }
  } catch (error) {
    restore();
    throw error;
  }
  return restore;
}

// Copy the named window properties as-is. Layout fixtures that need bound methods use installLayoutGlobals.
export function installWindowGlobals(window: Window, names: readonly string[], options?: Options) {
  const globals = Object.fromEntries(
    names.map((name) => [
      name,
      name === 'window' ? window : name === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(window, name),
    ]),
  );
  return installDomGlobals(globals, options);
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
