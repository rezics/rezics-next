/** The worker serializes this function into the SDK's isolated world. Keep it self-contained. */
export function createScriptPanel(name: string, container?: HTMLElement) {
  let host: HTMLDivElement | undefined;
  let panel: HTMLElement | undefined;
  let menu: HTMLDetailsElement | undefined;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function append<T extends HTMLElement>(element: T): T {
    if (!panel) {
      host = document.createElement('div');
      const root = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = `
        :host {
          all: initial;
          position: ${container ? 'absolute' : 'fixed'};
          color-scheme: ${container ? 'inherit' : 'light dark'};
          z-index: 2147483646;
          bottom: 16px;
          right: 16px;
        }
        section { display: grid; justify-items: end; gap: 6px; font: 500 14px/1.4 system-ui, sans-serif; }
        span, button, summary { display: block; max-width: min(320px, 75vw); overflow-wrap: anywhere;
          border-radius: 12px; border: 1px solid light-dark(#c7dbd7, #375452); padding: 8px 12px;
          background: light-dark(white, #153132); color: light-dark(#103630, #e6faf7);
          box-shadow: 0 2px 8px #102b3020; font: inherit; }
        button, summary { cursor: pointer; }
        button:hover { background: light-dark(#e5f7f2, #245352); }
        summary { color: white; background: #125f57; border-color: #c7dbd7; }
        summary:hover { background: #0b4942; }
        details > button { margin-top: 4px; width: 100%; }
      `;
      panel = document.createElement('section');
      panel.setAttribute('aria-label', name);
      root.append(style, panel);
      (container ?? document.documentElement).append(host);
    }
    panel.append(element);
    return element;
  }

  function button(label: string, callback: () => void) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', (event) => {
      if (event.isTrusted) callback();
    });
    return control;
  }

  return {
    ui: {
      button: (label: string, callback: () => void) => append(button(label, callback)),
      label(text: string) {
        const label = document.createElement('span');
        label.textContent = text;
        return append(label);
      },
    },
    notification(message: string) {
      const notice = document.createElement('span');
      notice.setAttribute('role', 'status');
      notice.textContent = message;
      append(notice);
      const timer = setTimeout(() => {
        timers.delete(timer);
        notice.remove();
      }, 5000);
      timers.add(timer);
    },
    registerMenuCommand(label: string, callback: () => void) {
      if (!menu) {
        menu = append(document.createElement('details'));
        const title = document.createElement('summary');
        title.textContent = name + ' ▾';
        menu.append(title);
      }
      const item = button(label, () => {
        menu!.open = false;
        callback();
      });
      menu.append(item);
      return () => item.remove();
    },
    dispose() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      host?.remove();
    },
  };
}
