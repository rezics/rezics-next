import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { ImportReviewJump } = await import('../src/library/personal-list-import/review-jump');
const { m } = await import('../src/paraglide/messages.js');

afterAll(async () => dom.restore());

test('the finder keeps identical titles separate and only moves focus within the displayed list', async () => {
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const rows = [
    { title: 'Nocturne', reviewed: true },
    { title: 'Nocturne', reviewed: false },
    { title: 'Ballade', reviewed: false },
  ];
  const show = async (page: number, busy = false) => {
    await act(async () => {
      root.render(
        <>
          <ImportReviewJump key={page} offset={(page - 1) * 8} rows={rows} listId="review" busy={busy} />
          <ul id="review">
            {rows.map((row, index) => (
              <li key={index}>
                <h3>{row.title}</h3>
                <textarea defaultValue="" />
              </li>
            ))}
          </ul>
        </>,
      );
    });
  };
  try {
    await show(1);
    const draft = host.querySelector('textarea')!;
    draft.value = 'my unfinished correction';
    const headings = host.querySelectorAll('h3');
    const find = () => host.querySelector<HTMLInputElement>('input[type=search]')!;
    const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!;
    async function search(query: string) {
      await act(async () => {
        setValue.call(find(), query);
        find().dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
    }
    await search('  ＮＯＣ  ');
    expect(host.querySelectorAll('ol button').length).toBe(2);
    find().focus();
    find().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(document.activeElement).toBe(headings[0]!);
    host.querySelectorAll<HTMLButtonElement>('ol button')[1]!.click();
    expect(document.activeElement).toBe(headings[1]!);
    await search('ballade');
    const firstMissing = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent === m.rwimportjump_next(),
    )!;
    firstMissing.focus();
    firstMissing.click();
    expect(document.activeElement).toBe(headings[1]!);
    expect(host.querySelector('textarea')).toBe(draft);
    expect(draft.value).toBe('my unfinished correction');
    await show(1, true);
    expect(host.querySelector<HTMLButtonElement>('ol button')!.disabled).toBe(true);
    await show(2);
    expect(find().value).toBe('');
    expect(host.querySelector('ol')).toBeNull();
    await search('nocturne');
    const second = host.querySelectorAll<HTMLButtonElement>('ol button')[1]!;
    expect(second.textContent).toContain(m.rwimportjump_position({ position: 10 }));
    second.click();
    expect(document.activeElement).toBe(host.querySelectorAll('h3')[1]!);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
