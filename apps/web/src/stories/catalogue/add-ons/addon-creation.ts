import { pickText } from '@rezics/composition';
import { expect, userEvent, within } from 'storybook/test';
import { addonProfileFixture } from '../../../kernel/fake/catalogue-addon-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';

export async function chooseAddonBase(scope: HTMLElement) {
  const canvas = within(scope);
  const picker = await canvas.findByRole('combobox', { name: m.addon_base() });
  const title = pickText(addonProfileFixture().work.subject.labels, getLocale()).text;
  await userEvent.type(picker, title);
  const list = await within(scope.ownerDocument.body).findByRole('listbox');
  await userEvent.click(await within(list).findByText(title));
  await expect(await canvas.findByText(m.addon_base_draft_note())).toBeVisible();
}

export async function confirmAddonCreation(scope: HTMLElement) {
  const canvas = within(scope);
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
  await expect(await canvas.findByRole('region', { name: m.addon_create_review_title() })).toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
}
