import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, test } from 'bun:test';
import { act, useState } from 'react';
import { chooseSelect } from './select-interaction';

// Install the browser before the shared rendering preload initializes portal support.
const { Window } = await import('happy-dom');
const browser = new Window({ url: 'https://site.test/en/creator/offers/new' });
const restoreDomGlobals = installLayoutGlobals(browser, {}, { preserveWritability: true });

test('application choices keep submitted names, currency reset, required state and manual queue navigation', async () => {
  const { createRoot } = await import('react-dom/client');
  const { CreatorPriceFields } = await import('../src/checkout/creator-offer-editor');
  const { configuredPriceExample } = await import('../src/kernel/fake/creator-offers');
  const { ManualModerationScope } = await import('../src/moderation/workbench-queue/manual-scope');
  const { workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
  const { m } = await import('../src/paraglide/messages.js');
  const { setLocale } = await import('../src/paraglide/runtime.js');
  setLocale('en', { reload: false });
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  function Price({ disabled = false }: { disabled?: boolean }) {
    const [intent, onChange] = useState({ currency: '', text: '' });
    return (
      <form>
        <CreatorPriceFields
          rules={configuredPriceExample.configuredSaleCurrencies}
          intent={intent}
          onChange={onChange}
          locale="en"
          disabled={disabled}
        />
      </form>
    );
  }
  try {
    await act(async () => root.render(<Price />));
    const trigger = host.querySelector<HTMLButtonElement>('[role=combobox]')!;
    const form = host.querySelector('form')!;
    expect(host.querySelector(`label[for="${trigger.id}"]`)!.textContent).toBe(m.creator_currency());
    expect(form.checkValidity()).toBe(false);
    await chooseSelect(trigger, 'USD');
    const price = host.querySelector<HTMLInputElement>('input[name=price]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, 'value')!.set!.call(price, '12.99');
      price.dispatchEvent(new browser.Event('input', { bubbles: true }));
    });
    expect(new browser.FormData(form as never).get('currency')).toBe('usd');
    expect(form.checkValidity()).toBe(true);
    await chooseSelect(trigger, 'EUR');
    expect(price.value).toBe('');
    expect(new browser.FormData(form as never).get('currency')).toBe('eur');
    await act(async () => root.render(<Price disabled />));
    expect(trigger.disabled).toBe(true);
    expect(new browser.FormData(form as never).has('currency')).toBe(false);

    const moves: string[] = [];
    await act(async () =>
      root.render(
        <ManualModerationScope
          search={workbenchSearch({})}
          onSearch={(search) => moves.push(`${search.place}:${search.queue}`)}
        />,
      ),
    );
    const place = host.querySelector<HTMLInputElement>('input[name=place]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, 'value')!.set!.call(place, 'place-exact');
      place.dispatchEvent(new browser.Event('input', { bubbles: true }));
    });
    await chooseSelect(host.querySelector<HTMLElement>('[role=combobox]')!, m.moderation_workbench_queue_appeals());
    const navigation = host.querySelector('form')!;
    expect(new browser.FormData(navigation as never).get('queue')).toBe('appeals');
    await act(async () => {
      navigation.dispatchEvent(new browser.Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(moves).toEqual(['place-exact:appeals']);
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    await browser.happyDOM.close();
  }
});
