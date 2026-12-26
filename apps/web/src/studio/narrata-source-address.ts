import { canonicalLanguageKey } from '@rezics/definitions/language';
import type { DocumentSnapshot } from '@rezics/document';
import { readChoice, readVariant, type StoryLocation } from '@rezics/narrata';
import * as v from 'valibot';
import { hostedId } from './hosted-contract';

export const storyAddress = v.strictObject({
  occurrenceId: hostedId,
  markerId: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(256))),
  choicePointId: v.exactOptional(v.pipe(v.string(), v.regex(/^choice-point:[0-9a-f]{32}$/))),
  optionId: v.exactOptional(v.pipe(v.string(), v.regex(/^option:[0-9a-f]{32}$/))),
  variantId: v.exactOptional(v.pipe(v.string(), v.regex(/^variant:[0-9a-f]{32}$/))),
  language: v.exactOptional(
    v.pipe(
      v.string(),
      v.check((tag) => canonicalLanguageKey(tag) === tag),
    ),
  ),
});
const jump = v.strictObject({
  ...storyAddress.entries,
  field: v.exactOptional(v.picklist(['destination', 'rules'])),
});
export type StoryJump = v.InferOutput<typeof jump>;

export function sourceHash(address: StoryJump) {
  const hash = new URLSearchParams();
  for (const key of Object.keys(jump.entries) as (keyof StoryJump)[]) {
    const value = address[key];
    if (value) hash.set(key, value);
  }
  return '#' + hash;
}

/** A fragment is only a focus hint. The host must admit the chapter and language independently. */
export function readSourceHash(hash: string, occurrenceId: string): StoryJump | undefined {
  if (hash.length > 4096) return;
  const parsed = v.safeParse(jump, Object.fromEntries(new URLSearchParams(hash.replace(/^#/, ''))));
  if (parsed.success && parsed.output.occurrenceId === occurrenceId) return parsed.output;
}

export function sourceMarker(body: DocumentSnapshot, address: StoryLocation) {
  const block = body.doc.content?.find(
    (item) =>
      (address.markerId && item.attrs?.id === address.markerId) ||
      (address.choicePointId && readChoice(item)?.choicePointId === address.choicePointId) ||
      (address.variantId && readVariant(item)?.variantId === address.variantId),
  );
  return typeof block?.attrs?.id === 'string' ? block.attrs.id : undefined;
}

function focusOption(editor: HTMLElement, optionId: string, field: StoryJump['field']) {
  const label = '[role="dialog"] [id$="' + CSS.escape(optionId) + '"]';
  const focus = () => {
    if (!editor.isConnected) return;
    const input = editor.ownerDocument.querySelector<HTMLElement>(label);
    if (!input) return;
    const row = input.closest('fieldset');
    if (field && row) {
      const group = row.querySelector('details');
      if (group) group.open = true;
      if (field === 'rules') {
        const rules = group?.querySelector('details');
        if (rules) rules.open = true;
      }
    }
    const selector =
      field === 'destination'
        ? '[data-option-target], [role="combobox"], select[data-outcome]'
        : field === 'rules'
          ? 'input[type="number"]'
          : null;
    const control = selector ? row?.querySelector<HTMLElement>(selector) : null;
    const target = control?.getClientRects().length ? control : input;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  };
  // The responsive dialog transfers its portal to the active phone or desktop primitive on mount.
  requestAnimationFrame(() => requestAnimationFrame(focus));
}

export function focusStoryBlock(editor: HTMLElement, marker: string, optionId?: string, field?: StoryJump['field']) {
  const block = editor.querySelector<HTMLElement>('[data-block-id="' + CSS.escape(marker) + '"]');
  if (!block) return false;
  const trigger = block.querySelector<HTMLButtonElement>('[data-choice-edit], [data-variant-edit]');
  block.scrollIntoView({ block: 'center' });
  if (trigger) {
    trigger.focus({ preventScroll: true });
    trigger.click();
    if (optionId) focusOption(editor, optionId, field);
  } else {
    block.tabIndex = -1;
    block.focus({ preventScroll: true });
  }
  return true;
}
