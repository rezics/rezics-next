export function plainLabel(value: string) {
  return value
    .toWellFormed()
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/<(?=[a-z/!?])/gi, '‹')
    .trim();
}
