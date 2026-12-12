/** Raise individual controls, preserving positioned cover actions and leaving plain content in the primary hit area. */
export const independentControlsClassName = 'content-item-controls';

/** A selection gesture must not intercept a nested native or composite control's activation. */
export const independentControlSelector =
  'a, button, input, select, textarea, summary, label, [tabindex], [contenteditable="true"], [role="button"], [role="checkbox"], [role="menuitem"]';
