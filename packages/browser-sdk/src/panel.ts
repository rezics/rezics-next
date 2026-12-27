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
          gap: 8px 12px; padding: 6px 12px;
          font: 500 14px/20px ui-sans-serif, system-ui, sans-serif;
          background: light-dark(white, #171717); color: light-dark(#0a0a0a, #fafafa);
          border-bottom: 1px solid light-dark(#e5e5e5, #ffffff1a);
          overflow-wrap: anywhere;
        }
        section:empty { display: none; }
        /* Selection tools need their commands near the passage, even far down the page. */
        section:not(:empty, :has(> button, > span:not(.notice))) {
          position: ${container ? 'absolute' : 'fixed'}; z-index: 2147483646;
          bottom: 16px; right: 16px; max-width: min(320px, 75vw);
          display: block; box-sizing: border-box; padding: 6px;
          max-height: min(100% - 32px, 100dvh - 32px); overflow: auto;
          border: 1px solid light-dark(#e5e5e5, #ffffff1a); border-radius: 16px;
          box-shadow: 0 4px 16px #0002;

          & > details + .notice { margin-top: 6px; border-top: 1px solid light-dark(#e5e5e5, #ffffff1a); }
        }
        span { display: block; padding: 8px 6px; }
        .notice { font-weight: 400; color: light-dark(oklch(0.52 0 0), #a1a1a1); }
        details { max-width: 100%; }
        button, summary {
          display: block; box-sizing: border-box; max-width: 100%; cursor: pointer;
          min-height: 36px; padding: 4px 12px; border: 1px solid transparent; border-radius: 32px;
          color: inherit; font: inherit; text-align: center; overflow-wrap: anywhere;
        }
        @media (width < 48rem), (pointer: coarse) {
          button, summary { min-width: 44px; min-height: 44px; }
        }
        button:focus-visible, summary:focus-visible {
          outline: 2px solid light-dark(#a1a1a1, #737373); outline-offset: 2px;
        }
        section > button {
          background: light-dark(#171717, #e5e5e5); color: light-dark(#fafafa, #171717);
        }
        section > button:is(:hover, :active) { background: light-dark(#171717cc, #e5e5e5cc); }
        summary {
          display: flex; align-items: center; justify-content: center; gap: 10px;
          border-color: light-dark(#e5e5e5, #ffffff1a); background: light-dark(#e5e5e54d, #ffffff0b);
        }
        summary::after {
          content: ''; width: 7px; height: 7px; flex-shrink: 0;
          border: solid currentColor; border-width: 0 1.5px 1.5px 0;
          transform: translateY(-2px) rotate(45deg);
        }
        details[open] summary::after { transform: translateY(2px) rotate(225deg); }
        details > button {
          margin-top: 4px; width: 100%; border-radius: 12px; text-align: start;
          background: transparent;
        }
        details[open] summary, summary:hover, details > button:is(:focus-visible, :hover, :active) {
          background: light-dark(#f5f5f5, #262626);
        }
        details > button:focus-visible { outline-offset: -2px; }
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
