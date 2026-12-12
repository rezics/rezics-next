/** Follow the visible editing order, including a picker before its hidden form input. */
export function firstStatementControl(group: HTMLElement) {
  return [
    ...group.querySelectorAll<HTMLElement>('input:not([type="hidden"]), textarea, select, [role="combobox"]'),
  ].find(
    (control) =>
      !control.matches(':disabled, [aria-disabled="true"]') &&
      !control.closest('[hidden], [inert], [aria-hidden="true"]'),
  );
}
