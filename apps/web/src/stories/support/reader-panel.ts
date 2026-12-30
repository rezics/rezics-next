import { expect, userEvent, waitFor } from 'storybook/test';

/** Keyboard focus summons the reader bar even when the text fills the viewport. */
export async function openReaderPanel(
  canvasElement: HTMLElement,
  slot: 'chapter-outline' | 'chapter-tools' | 'checkpoint-panel' | 'book-display-settings',
) {
  if (slot === 'chapter-outline') {
    const drawer = () => canvasElement.ownerDocument.querySelector<HTMLElement>('[data-slot="chapter-outline"]');
    if (!drawer()) {
      const open = await waitFor(() => {
        const button = canvasElement.querySelector<HTMLElement>('[data-open-outline]');
        if (!button) throw new Error('Waiting for the chapter list control');
        return button;
      });
      open.focus({ preventScroll: true });
      await userEvent.click(open);
    }
    return waitFor(() => {
      const panel = drawer();
      if (!panel) throw new Error('Waiting for the chapter list');
      return panel;
    });
  }
  const panel = await waitFor(() => {
    const disclosure = canvasElement.querySelector<HTMLDetailsElement>(`details[data-slot="${slot}"]`);
    if (!disclosure) throw new Error(`Waiting for ${slot}`);
    return disclosure;
  });
  if (!panel.open) {
    const summary = panel.querySelector<HTMLElement>(':scope > summary')!;
    summary.focus({ preventScroll: true });
    await userEvent.click(summary);
    await expect(panel).toHaveAttribute('open');
  }
  return panel;
}
