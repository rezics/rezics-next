import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { fireEvent, getByRole, queryByRole } = await import('@testing-library/dom');
const { DraftWordTargetSettings, useDraftWordTarget } = await import('./draft-word-target');
afterAll(() => dom.restore());

const labels = {
  label: 'Word target on this device',
  save: 'Set target',
  remove: 'Remove target',
  invalid: 'Enter a whole number.',
  unavailable: 'Word targets are unavailable on this device.',
  updateFailed: 'Could not update the target on this device.',
};

function DraftTarget({
  accountId,
  postId,
  authorized = true,
}: {
  accountId: string;
  postId: string;
  authorized?: boolean;
}) {
  const preference = useDraftWordTarget({ accountId, postId }, () => authorized);
  return (
    <>
      <output aria-label="Current target">{preference.target ?? 'None'}</output>
      <DraftWordTargetSettings preference={preference} labels={labels} />
    </>
  );
}

test('word target is explicit and persisted only for the authorized account and draft', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const inp = () => getByRole(host, 'textbox', { name: labels.label }) as HTMLInputElement;
  const target = () => getByRole(host, 'status', { name: 'Current target' }).textContent;
  const submit = () => fireEvent.submit(inp().form!);
  try {
    await act(async () => root.render(<DraftTarget accountId="alice" postId="draft-1" />));
    expect(target()).toBe('None');
    await act(async () => fireEvent.change(inp(), { target: { value: '1000001' } }));
    await act(async () => submit());
    expect(inp().getAttribute('aria-invalid')).toBe('true');
    expect(target()).toBe('None');

    await act(async () => fireEvent.change(inp(), { target: { value: '500' } }));
    expect(target()).toBe('None');
    await act(async () => submit());
    expect(target()).toBe('500');

    await act(async () => root.render(<DraftTarget accountId="alice" postId="draft-2" />));
    expect(target()).toBe('None');
    await act(async () => root.render(<DraftTarget accountId="bob" postId="draft-1" />));
    expect(target()).toBe('None');
    await act(async () => root.render(<DraftTarget accountId="alice" postId="draft-1" authorized={false} />));
    expect(queryByRole(host, 'textbox', { name: labels.label })).toBeNull();
    expect(target()).toBe('None');
    await act(async () => root.render(<DraftTarget key="reopen" accountId="alice" postId="draft-1" />));
    expect(target()).toBe('500');
    expect(inp().value).toBe('500');
    await act(async () => getByRole(host, 'button', { name: labels.remove }).click());
    expect(target()).toBe('None');
    await act(async () => root.render(<DraftTarget key="reopen-again" accountId="alice" postId="draft-1" />));
    expect(inp().value).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    window.localStorage.clear();
  }
});

test('blocked storage leaves the admitted draft open without a false word target', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const originalStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage access denied');
    },
  });
  try {
    await act(async () => root.render(<DraftTarget accountId="alice" postId="draft-1" />));
    expect(getByRole(host, 'status', { name: 'Current target' }).textContent).toBe('None');
    expect(queryByRole(host, 'textbox', { name: labels.label })).toBeNull();
    expect(host.textContent).toContain(labels.unavailable);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    if (originalStorage) Object.defineProperty(window, 'localStorage', originalStorage);
    else Reflect.deleteProperty(window, 'localStorage');
  }
});
