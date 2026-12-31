import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import { installLayoutGlobals } from './support/dom-globals';

// The browser can finish creating a session after access to a still-mounted document changes.
test('losing access while the browser model starts prevents prompt delivery and retires the request', async () => {
  const window = new Window({ url: 'https://site.test/en/knowledge/new' });
  const restore = installLayoutGlobals(window, {
    Event: window.Event,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    location: window.location,
  });
  const host = document.createElement('div');
  document.body.append(host);
  const model = { prompt: mock(async () => '{}'), destroy: mock(() => {}) };
  const pending = Promise.withResolvers<typeof model>();
  const create = mock(() => pending.promise);
  Object.assign(window, { LanguageModel: { availability: async () => 'available', create } });
  let root: import('react-dom/client').Root | undefined;
  let current = true;
  try {
    mock.module('../src/ai/hosted', () => ({
      HostedAction: () => {
        throw new Error('Unexpected hosted request');
      },
    }));
    const [{ createRoot }, { HandoffExchange }, { m }] = await Promise.all([
      import('react-dom/client'),
      import('../src/ai/handoff'),
      import('../src/paraglide/messages.js'),
    ]);
    const mount = createRoot(host);
    root = mount;
    await act(async () => {
      mount.render(
        <HandoffExchange
          context={{ kind: 'notes', baseVersion: null, draft: true, parts: ['Private draft'] }}
          current={() => current}
          onReview={() => {
            throw new Error('Unexpected review');
          }}
        />,
      );
    });
    await act(async () => {
      const field = host.querySelector('textarea')!;
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Shorten');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const run = Array.from(host.querySelectorAll('button')).find((button) => button.textContent === m.feeds_ai_run());
    await act(async () => {
      run!.click();
    });
    expect(create).toHaveBeenCalledTimes(1);
    current = false;
    await act(async () => {
      pending.resolve(model);
    });
    expect(model.prompt).not.toHaveBeenCalled();
    expect(model.destroy).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role=alert]')).toBeTruthy();
    expect(host.querySelector('textarea[readonly]')).toBeNull();
  } finally {
    await act(async () => root?.unmount());
    mock.restore();
    restore();
    await window.happyDOM.abort();
  }
});
