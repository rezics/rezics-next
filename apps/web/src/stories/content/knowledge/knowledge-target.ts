import { expect } from 'storybook/test';

/** Keep translated labels inside the control. Narrow or coarse-pointer layouts add a touch minimum. */
export function targetSize(element: HTMLElement) {
  expect(element).toBeVisible();
  if (window.matchMedia('(width < 48rem), (pointer: coarse)').matches) {
    const box = element.getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
}
