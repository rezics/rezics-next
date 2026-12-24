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
          display: block;
          color-scheme: ${container ? 'inherit' : 'light dark'};
        }
        section {
          display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center;
          gap: 4px 16px; padding: 6px 12px; font: 500 14px/1.4 system-ui, sans-serif;
          background: light-dark(#edf6f4, #153132); color: light-dark(#103630, #e6faf7);
          overflow-wrap: anywhere;
        }
        section:empty { display: none; }
        /* Selection tools need their commands near the passage, even far down the page. */
        section:not(:has(> button, > span:not(.notice))) {
          position: ${container ? 'absolute' : 'fixed'}; z-index: 2147483646;
          bottom: 16px; right: 16px; max-width: min(320px, 75vw);
          flex-direction: column; align-items: stretch; border-radius: 12px;
        }
        span { padding-block: 8px; }
        details { max-width: 100%; }
        button, summary {
          display: block; box-sizing: border-box; max-width: 100%; cursor: pointer;
          border-radius: 8px; border: 1px solid light-dark(#bad5ce, #467470);
          padding: 10px 14px; background: light-dark(white, #153132);
          color: inherit; font: inherit; text-align: center; overflow-wrap: anywhere;
        }
        button:hover { background: light-dark(#dcefeb, #245352); }
        summary, section > button { color: white; background: #125f57; border-color: transparent; }
        summary:hover, section > button:hover { background: #0b4942; }
        summary::after { content: ' ▾'; }
        details[open] summary::after { content: ' ▴'; }
        details > button { margin-top: 4px; width: 100%; }
      `;
      panel = document.createElement('section');
      panel.setAttribute('aria-label', name);
      root.append(style, panel);
      // Stay outside the site's body layout and scroll with the document.
      if (container) container.prepend(host);
      else document.documentElement.insertBefore(host, document.body);
    }
    panel.append(element);
    return element;
  }

  function closeMenu() {
    if (!menu?.open) return;
    menu.open = false;
    menu.querySelector('summary')!.focus();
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
        label.setAttribute('aria-live', 'polite');
        label.textContent = text;
        return append(label);
      },
    },
    notification(message: string) {
      const notice = document.createElement('span');
      notice.className = 'notice';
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
        title.textContent = name;
        menu.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && menu?.open) {
            event.stopPropagation();
            closeMenu();
          }
        });
        menu.append(title);
      }
      const item = button(label, () => {
        closeMenu();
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
