import { Window } from 'happy-dom';
import { act } from 'react';

export async function withDesktop(run: (desktop: Awaited<ReturnType<typeof prepare>>) => Promise<void>) {
  const window = new Window();
  const globals = {
    window,
    navigator: window.navigator,
    document: window.document,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  async function prepare() {
    const { createRoot } = await import('react-dom/client');
    const root = createRoot(window.document.body as unknown as HTMLElement);
    const button = (label: string) =>
      [...window.document.querySelectorAll('button')].find(
        (node) => node.textContent?.trim() === label || node.getAttribute('aria-label') === label,
      );
    const click = async (label: string) => {
      const action = button(label);
      if (!action) throw new Error(`Missing button ${label}.`);
      await act(async () => action.click());
    };
    const input = async (name: string, value: string) => {
      const field = window.document.querySelector(`input[name="${name}"]`);
      if (!field) throw new Error(`Missing field ${name}.`);
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      await act(async () => {
        setter!.call(field, value);
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    };
    const network = async (online: boolean) => {
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: online });
      await act(async () => {
        window.dispatchEvent(new window.Event(online ? 'online' : 'offline'));
      });
    };
    return { window, root, button, click, input, network, text: () => window.document.body.textContent };
  }

  try {
    const desktop = await prepare();
    try {
      await run(desktop);
    } finally {
      await act(async () => desktop.root.unmount());
    }
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
}
