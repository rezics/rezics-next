/** Keep the settings label as a short plain-text hint. Only the three identifiers select books. */
export function interestLabel(value: string): string {
  const text = value
    .toWellFormed()
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/<(?=[a-z/!?])/gi, '‹')
    .trim()
    .slice(0, 120);
  return (text.isWellFormed() ? text : text.slice(0, -1)).trimEnd();
}
