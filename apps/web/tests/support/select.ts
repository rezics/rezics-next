// Base UI captures its layout effect when the Web preload first imports it, before individual tests mount.
import './ensure-document.ts';
import { act } from 'react';

export function selectTrigger(root: ParentNode, index = 0): HTMLButtonElement {
  const control = root.querySelectorAll<HTMLButtonElement>('button[data-slot="select-trigger"]')[index];
  if (!control) throw new Error(`Missing Select trigger at index ${index}`);
  return control;
}

function selectControl(trigger: Element | null): HTMLButtonElement {
  const view = trigger?.ownerDocument.defaultView;
  if (!view || !(trigger instanceof view.HTMLButtonElement) || !trigger.matches('[role="combobox"]'))
    throw new Error('Expected a mounted Select trigger');
  return trigger;
}

export function selectValue(trigger: Element | null): string {
  const control = selectControl(trigger);
  // An open portal inserts focus guards between the trigger and its submitted input.
  let next = control.nextElementSibling;
  while (next?.matches('span[data-base-ui-focus-guard],span[aria-owns]')) next = next.nextElementSibling;
  const view = control.ownerDocument.defaultView;
  if (!view || !(next instanceof view.HTMLInputElement) || next.getAttribute('aria-hidden') !== 'true')
    throw new Error(`Missing submitted input for Select ${control.id}`);
  return next.value;
}

function disabled(element: Element) {
  if (element.matches(':disabled,[aria-disabled="true"],[data-disabled]') || element.closest('[inert]')) return true;
  // happy-dom allows clicks on disabled fieldset descendants. Only the first legend stays interactive.
  let fieldset = element.closest('fieldset[disabled]');
  while (fieldset) {
    const legend = [...fieldset.children].find((child) => child.tagName === 'LEGEND');
    if (!legend?.contains(element)) return true;
    fieldset = fieldset.parentElement?.closest('fieldset[disabled]') ?? null;
  }
  return false;
}

async function openOptions(control: HTMLButtonElement) {
  if (!control.isConnected || disabled(control)) throw new Error(`Cannot open inactive Select ${control.id}`);
  if (control.getAttribute('aria-expanded') !== 'true') {
    await act(async () => {
      control.focus();
      control.click();
    });
  }
  // The popup is portalled. Only the current trigger can identify its list, including during transitions.
  const deadline = performance.now() + 500;
  do {
    if (!control.isConnected) throw new Error(`Select ${control.id} was replaced while opening`);
    const id = control.getAttribute('aria-controls');
    const list = id ? control.ownerDocument.getElementById(id) : null;
    if (list?.matches('[role="listbox"]') && control.getAttribute('aria-expanded') === 'true') {
      const options = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
      if (options.length) return options;
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  } while (performance.now() < deadline);
  throw new Error(`Select ${control.id} did not open its listbox with options`);
}

async function dismiss(control: HTMLButtonElement) {
  const view = control.ownerDocument.defaultView;
  if (!view || !control.isConnected || control.getAttribute('aria-expanded') !== 'true') return;
  await act(async () => {
    control.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
}

export async function selectOptions(trigger: Element | null): Promise<HTMLElement[]> {
  const control = selectControl(trigger);
  try {
    return await openOptions(control);
  } finally {
    await dismiss(control);
  }
}

/** Installed Base UI items expose their label. Use the option index for repeated labels in distinct groups. */
export async function chooseSelect(trigger: Element | null, choice: string | number): Promise<void> {
  const control = selectControl(trigger);
  // Retained callbacks test attempts against disabled controls as well as enabled ones.
  if (disabled(control) || control.getAttribute('aria-readonly') === 'true') return;
  try {
    const options = await openOptions(control);
    const matches = options.filter((item, index) =>
      typeof choice === 'number'
        ? index === choice
        : item.dataset.value === choice || (item.getAttribute('aria-label') ?? item.textContent?.trim()) === choice,
    );
    const option = matches[0];
    if (!option || matches.length !== 1)
      throw new Error(`Expected one Select choice "${choice}" for ${control.id}, found ${matches.length}`);
    if (disabled(control) || disabled(option)) return;
    await act(async () => {
      option.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  } finally {
    await dismiss(control);
  }
}
