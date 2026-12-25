/** A source location on one Subject. The language and document block survive ordinary edits and reordering. */
export function stepLocator(value: unknown): string | undefined {
  if (
    typeof value === 'string' &&
    value.length <= 256 &&
    /^step:[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*:[a-zA-Z0-9_.~:-]+$/u.test(value)
  )
    return value;
}

export function stepAt(href: string | undefined) {
  if (!href) return;
  const fragment = href.indexOf('#');
  if (fragment !== -1) return stepLocator(href.slice(fragment + 1));
}
