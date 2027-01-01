import { afterAll, expect, test } from 'bun:test';
import { act, useLayoutEffect } from 'react';
import type { EditorEditPosition } from '@rezics/editor';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { useDraftEditPosition, type DraftEditPositionScope } from './draft-edit-position';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
afterAll(() => dom.restore());

test('only an untouched, current editing visit restores its own caret automatically', async () => {
  const first = { accountId: 'account-a', postId: 'post-a' };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const restored: EditorEditPosition[] = [];
  let available = true;
  let directPassage = false;
  let beforePaint: (() => void) | undefined;
  let renders = 0;
  let position!: ReturnType<typeof useDraftEditPosition>;
  function Visit({ scope }: { scope: DraftEditPositionScope | null }) {
    renders += 1;
    position = useDraftEditPosition(
      scope,
      () => available,
      () => !directPassage,
    );
    useLayoutEffect(
      () =>
        position.attach((target) => {
          if (!('blockId' in target)) return false;
          restored.push(target);
          return true;
        }),
      [position.attach],
    );
    useLayoutEffect(() => beforePaint?.());
    return null;
  }
  const render = (scope: DraftEditPositionScope | null) => act(async () => root.render(<Visit scope={scope} />));
  const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
  try {
    await render(first);
    await act(async () => position.record({ blockId: 'paragraph-2', offset: 1 }));
    const afterFirstEdit = renders;
    await act(async () => position.record({ blockId: 'paragraph-2', offset: 2 }));
    expect(renders).toBe(afterFirstEdit);

    const key = `rezics.studio.edit-position.v1:${JSON.stringify([first.accountId, first.postId])}`;
    expect(window.localStorage.getItem(key)).toBe('{"blockId":"paragraph-2","offset":2}');
    const retired = position;
    await render({ ...first, accountId: 'account-b' });
    retired.record({ blockId: 'retired', offset: 0 });
    await frame();
    await render({ ...first, postId: 'post-b' });
    await frame();
    await render(null);
    beforePaint = () => {
      available = false;
    };
    await render(first);
    beforePaint = undefined;
    await frame();
    available = true;
    await render(null);
    directPassage = true;
    await render(first);
    await frame();
    directPassage = false;
    await render(null);
    beforePaint = () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    };
    await render(first);
    beforePaint = undefined;
    await frame();
    expect(restored).toEqual([]);
    await render(null);
    await render(first);
    await frame();
    expect(restored).toEqual([{ blockId: 'paragraph-2', offset: 2 }]);
    window.localStorage.removeItem(key);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
