import { expect, userEvent, waitFor, within } from 'storybook/test';

function submittedValueInput(trigger: HTMLElement) {
  let input = trigger.nextElementSibling;
  // A portal can leave focus guards behind until its exit animation finishes.
  while (input?.matches('span[data-base-ui-focus-guard],span[aria-owns]')) input = input.nextElementSibling;
  if (input?.tagName !== 'INPUT' || input.getAttribute('aria-hidden') !== 'true') {
    throw new Error('Missing the submitted value for the shared Select trigger');
  }
  return input as HTMLInputElement;
}

export function readSelectValue(trigger: HTMLElement) {
  return submittedValueInput(trigger).value;
}

async function openOptions(trigger: HTMLElement) {
  if (trigger.getAttribute('aria-expanded') !== 'true') await userEvent.click(trigger);
  // Another popup can still be closing. Follow the trigger to its own list, even inside a dialog.
  return waitFor(
    () => {
      const id = trigger.getAttribute('aria-controls');
      const list = id && trigger.ownerDocument.getElementById(id);
      if (!list || !list.matches('[role="listbox"]')) throw new Error('Waiting for this field’s options');
      return within(list);
    },
    { container: trigger.ownerDocument.body },
  );
}

export async function chooseSelectValue(trigger: HTMLElement, selection: string) {
  const list = await openOptions(trigger);
  const option = await waitFor(
    () => {
      const match = list.queryAllByRole('option').find((item) => item.getAttribute('data-value') === selection);
      if (!match) throw new Error(`Select option not found for value: ${selection}`);
      return match;
    },
    { container: trigger.ownerDocument.body },
  );
  await userEvent.click(option);
}

export async function chooseSelectOptionByName(trigger: HTMLElement, name: string | RegExp) {
  const list = await openOptions(trigger);
  await userEvent.click(await list.findByRole('option', { name }));
}

export async function chooseCurrentSelectOption(trigger: HTMLElement) {
  const list = await openOptions(trigger);
  await userEvent.click(await list.findByRole('option', { selected: true }));
}

export async function expectSelectValue(trigger: HTMLElement, value: string) {
  await expect(submittedValueInput(trigger)).toHaveValue(value);
}

export async function expectSelectOptionAvailability(trigger: HTMLElement, value: string, available: boolean) {
  const list = await openOptions(trigger);
  const found = (await list.findAllByRole('option')).some((item) => item.getAttribute('data-value') === value);
  expect(found).toBe(available);
  await userEvent.keyboard('{Escape}');
}
