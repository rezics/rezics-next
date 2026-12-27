import { pickText } from '@rezics/composition';
import { expect, within } from 'storybook/test';
import definitions from '../../../../kernel/recorded/definitions-release.json';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';

export function releasedTypeLabel(type: 'schema:Book' | 'schema:Movie') {
  return pickText(definitions.release.types[type].labels, getLocale()).text;
}

/** The closed choice has a field label and a released display label. The rule keeps the identifier. */
export async function ruleType(canvas: ReturnType<typeof within>, type: 'schema:Book' | 'schema:Movie') {
  const control = await canvas.findByRole('combobox', { name: m.condition_value({ number: 1 }) });
  await expect(control).toBeVisible();
  await expect(control.querySelector('[data-slot="select-value"]')?.textContent).toBe(releasedTypeLabel(type));
  return control;
}
