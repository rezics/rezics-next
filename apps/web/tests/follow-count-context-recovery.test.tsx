import { chooseSelect, selectOptions, selectTrigger, selectValue } from './support/select';
import { expect, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { FollowCountContextRecovery } from '../src/library/follow-count-context-recovery';
import { followCountsSearch } from '../src/library/private-follow-counts';
import { PrivateFollowCountsPageView } from '../src/library/private-follow-counts-page';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const targetId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';

test('malformed target context can be corrected with validated GET fields or cleared to own counts', () => {
  const window = new Window({ url: 'https://site.test/en/library/follow-counts' });
  const host: HTMLDivElement = window.document.createElement('div');
  window.document.body.append(host);
  host.innerHTML = renderToStaticMarkup(
    createElement(PrivateFollowCountsPageView, {
      page: { context: { invalidContext: true }, outgoing: { state: 'ready', count: 0 }, target: null },
    }),
  );

  const form = host.querySelector('form')!;
  const trigger = form.querySelector<HTMLButtonElement>('[role="combobox"]')!;
  const type = form.querySelector<HTMLInputElement>('input[name="targetType"]')!;
  const id = host.querySelector<HTMLInputElement>('input[name="targetId"]')!;
  expect(form.method).toBe('get');
  const destination = new URL(form.action);
  const clear = form.querySelector<HTMLAnchorElement>('a')!;
  expect(destination.pathname.endsWith('/library/follow-counts')).toBe(true);
  expect(new URL(clear.href).pathname).toBe(destination.pathname);
  expect(new URL(clear.href).search).toBe('');
  const labels = [...form.querySelectorAll('label')].filter((label) => label.htmlFor === trigger.id);
  expect(labels).toHaveLength(1);
  expect(labels[0]?.textContent).toBe(m.library_follow_count_context_type_label());
  expect(trigger.getAttribute('aria-labelledby')).toBe(labels[0]?.id);
  expect(trigger.getAttribute('aria-required')).toBe('true');
  expect(type.required).toBe(true);
  expect(id.labels).toHaveLength(1);
  expect(id.getAttribute('aria-describedby')).toBeTruthy();
  expect(window.document.getElementById(id.getAttribute('aria-describedby')!)?.textContent).toBe(
    m.library_follow_count_context_id_help(),
  );
  expect(form.getAttribute('autocomplete')).toBe('off');
  expect(id.getAttribute('autocomplete')).toBe('off');
  expect(id.value).toBe('');
  expect(type.value).toBe('');
  expect(form.checkValidity()).toBe(false);
  type.value = 'collection';
  id.value = 'malformed';
  let submitted = false;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitted = true;
  });
  trigger.focus();
  expect(window.document.activeElement).toBe(trigger);
  form.requestSubmit();
  expect(submitted).toBe(false);
  expect(window.document.activeElement).toBe(id);
  expect(id.value).toBe('malformed');
  id.value = targetId + 'x';
  expect(id.hasAttribute('maxlength')).toBe(false);
  expect(form.checkValidity()).toBe(false);
  id.value = targetId;
  expect(form.checkValidity()).toBe(true);
  expect([...new window.FormData(form)]).toEqual([
    ['targetType', 'collection'],
    ['targetId', targetId],
  ]);
  expect(clear.textContent).toBe(m.library_follow_count_context_clear());
  window.happyDOM.abort();
});

test('empty and malformed contexts never supply a previous resource to the correction form', () => {
  const render = (search: unknown) =>
    renderToStaticMarkup(
      <PrivateFollowCountsPageView
        page={{ context: followCountsSearch(search), outgoing: { state: 'ready', count: 0 }, target: null }}
      />,
    );
  expect(render({})).not.toContain('name="targetId"');
  for (const search of [
    { targetId },
    { targetType: 'space', targetId },
    { targetType: 'account', targetId },
    { targetType: 'realm', targetId, owner: 'another-viewer' },
  ]) {
    const html = render(search);
    expect(html).toContain('name="targetId"');
    expect(html).not.toContain(targetId);
    expect(html).not.toContain('another-viewer');
  }
});

test('correction focuses the first invalid control and offers only the three admitted resource types', async () => {
  const window = new Window({ url: 'https://site.test/en/library/follow-counts?targetType=space' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    FormData: window.FormData,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLFormElement: window.HTMLFormElement,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<FollowCountContextRecovery key="first" />));
    const form = host.querySelector('form')!;
    const trigger = selectTrigger(form);
    const input = form.querySelector<HTMLInputElement>('input[name="targetId"]')!;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit.focus();
    await act(async () => form.requestSubmit());
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(trigger.getAttribute('aria-describedby')!)?.textContent).toBe(m.rwcountfix_type());
    const options = await selectOptions(trigger);
    expect(
      options.filter((item) => !item.matches('[data-disabled],[aria-disabled="true"]')).map((item) => item.textContent),
    ).toEqual([
      m.library_follow_count_context_subject(),
      m.library_follow_count_context_collection(),
      m.library_following_kind_realm(),
    ]);
    await chooseSelect(trigger, m.library_following_kind_realm());
    expect(selectValue(trigger)).toBe('realm');
    expect(host.querySelector('[role="alert"]')).toBeNull();
    input.value = targetId + 'x';
    submit.focus();
    await act(async () => form.requestSubmit());
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(targetId + 'x');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(m.rwcountfix_id());
    expect(selectValue(trigger)).toBe('realm');
    await act(async () => {
      input.value = targetId;
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(form.checkValidity()).toBe(true);
    expect(followCountsSearch(Object.fromEntries(new window.FormData(form)))).toEqual({
      targetType: 'realm',
      targetId,
    });
    await act(async () => root.render(<FollowCountContextRecovery key="next" />));
    expect(selectValue(selectTrigger(host))).toBe('');
    expect(host.querySelector<HTMLInputElement>('input[name="targetId"]')!.value).toBe('');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
