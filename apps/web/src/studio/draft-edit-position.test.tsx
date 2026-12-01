import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import type { EditorEditPosition } from '@rezics/editor';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { useDraftEditPosition, type DraftEditPositionScope } from './draft-edit-position';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
afterAll(() => dom.restore());

test('a reauthorized account and exact Post can explicitly resume their device position', async () => {
  const first = { accountId: 'account-a', postId: 'post-a' };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const restored: EditorEditPosition[] = [];
  let available = true;
  let targetExists = true;
  let renders = 0;
  let position!: ReturnType<typeof useDraftEditPosition>;
  function Visit({ scope }: { scope: DraftEditPositionScope | null }) {
    renders += 1;
    position = useDraftEditPosition(scope, () => available);
    position.restoreRef.current = (target) => {
      if (!targetExists) return false;
      restored.push(target);
      return true;
    };
    return null;
  }
  const render = (scope: DraftEditPositionScope | null) => act(async () => root.render(<Visit scope={scope} />));
  try {
    await render(first);
    expect(position.hasPosition).toBe(false);
    await act(async () => position.record({ blockId: 'paragraph-2', offset: 1 }));
    expect(position.hasPosition).toBe(true);
    const afterFirstEdit = renders;
    await act(async () => position.record({ blockId: 'paragraph-2', offset: 2 }));
    expect(renders).toBe(afterFirstEdit);

    const key = `rezics.studio.edit-position.v1:${JSON.stringify([first.accountId, first.postId])}`;
    expect(window.localStorage.getItem(key)).toBe('{"blockId":"paragraph-2","offset":2}');
    const retired = position;
    await render({ ...first, accountId: 'account-b' });
    expect(position.hasPosition).toBe(false);
    expect(retired.resume()).toBe(false);
    retired.record({ blockId: 'retired', offset: 0 });
    await render({ ...first, postId: 'post-b' });
    expect(position.hasPosition).toBe(false);
    await render(null);
    expect(position.resume()).toBe(false);
    await render(first);
    expect(position.hasPosition).toBe(true);
    expect(restored).toEqual([]);

    available = false;
    expect(position.resume()).toBe(false);
    available = true;
    targetExists = false;
    expect(position.resume()).toBe(false);
    targetExists = true;
    expect(position.resume()).toBe(true);
    expect(restored).toEqual([{ blockId: 'paragraph-2', offset: 2 }]);
    window.localStorage.removeItem(key);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
