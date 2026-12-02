import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

const meta = { title: 'Probe/Unnamed control', render: () => <button type="button" /> } satisfies Meta;
export default meta;
export const UnnamedControl: StoryObj<typeof meta> = {
  async play({ globals }) {
    // Reach the intentionally failing axe check only after verifying the browser project actually applied its viewport.
    const viewport = globals.viewport?.value;
    await expect(['phone390', 'desktop1280']).toContain(viewport);
    await expect({ width: window.innerWidth, height: window.innerHeight }).toEqual(
      viewport === 'phone390' ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    );
  },
};
