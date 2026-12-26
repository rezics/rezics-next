import { expect } from 'storybook/test';

/** Shared controls size the element itself. Older compact actions can still have an extended hit area. */
export async function expectSubjectPointerTarget(control: HTMLElement) {
  control.scrollIntoView({ block: 'center', inline: 'nearest' });
  const view = control.ownerDocument.defaultView!;
  const rect = control.getBoundingClientRect();
  const touch = view.matchMedia('(width < 48rem), (pointer: coarse)').matches;
  const minimum = !touch && control.classList.contains('ui-control') ? 36 : 44;
  if (rect.width >= minimum && rect.height >= minimum) {
    // A rounded action has no painted corners. Check its center and the middle of each edge.
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    for (const [left, top] of [
      [x, y],
      [x, rect.top + 1],
      [x, rect.bottom - 1],
      [rect.left + 1, y],
      [rect.right - 1, y],
    ] as const) {
      await expect(control.contains(control.ownerDocument.elementFromPoint(left, top)), control.textContent ?? '').toBe(
        true,
      );
    }
    return;
  }
  const hit = view.getComputedStyle(control, '::before');
  const after = view.getComputedStyle(control, '::after');
  const beforeWidth = Number.parseFloat(hit.width);
  const beforeHeight = Number.parseFloat(hit.height);
  const afterWidth = Number.parseFloat(after.width);
  const afterHeight = Number.parseFloat(after.height);
  const beforeReaches = beforeWidth >= 44 && beforeHeight >= 44;
  const afterReaches = afterWidth >= 44 && afterHeight >= 44;
  const useAfter = !beforeReaches && afterReaches;
  const width = useAfter ? afterWidth : beforeWidth;
  const height = useAfter ? afterHeight : beforeHeight;
  const box = useAfter ? after : hit;
  await expect(width, control.textContent ?? '').toBeGreaterThanOrEqual(44);
  await expect(height, control.textContent ?? '').toBeGreaterThanOrEqual(44);
  const x = rect.left + control.clientLeft + Number.parseFloat(box.left);
  const y = rect.top + control.clientTop + Number.parseFloat(box.top);
  const doc = control.ownerDocument;
  const misses = [];
  for (const hitX of [x + 1, x + width / 2, x + width - 1]) {
    for (const hitY of [y + 1, y + height / 2, y + height - 1]) {
      const found = doc.elementFromPoint(hitX, hitY);
      if (!found || !control.contains(found)) misses.push([Math.round(hitX), Math.round(hitY)]);
    }
  }
  await expect(misses, `pointer reach for ${control.textContent}`).toEqual([]);
}
