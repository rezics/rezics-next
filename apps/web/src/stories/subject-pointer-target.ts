import { expect } from 'storybook/test';

/** Measure the visible control or the explicit target extension used by compact tools. */
export async function expectSubjectPointerTarget(control: HTMLElement) {
  control.scrollIntoView({ block: 'center', inline: 'nearest' });
  const view = control.ownerDocument.defaultView!;
  const rect = control.getBoundingClientRect();
  let { left: x, top: y, width, height } = rect;
  if (width < 44 || height < 44) {
    const extension = ['::before', '::after']
      .map((pseudo) => view.getComputedStyle(control, pseudo))
      .find((box) => Number.parseFloat(box.width) >= 44 && Number.parseFloat(box.height) >= 44);
    if (extension) {
      width = Number.parseFloat(extension.width);
      height = Number.parseFloat(extension.height);
      x += control.clientLeft + Number.parseFloat(extension.left);
      y += control.clientTop + Number.parseFloat(extension.top);
    }
  }
  await expect(width, control.textContent ?? '').toBeGreaterThanOrEqual(44);
  await expect(height, control.textContent ?? '').toBeGreaterThanOrEqual(44);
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
