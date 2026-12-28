// Check extracted physical pages, retaining empty ones. The last form feed closes the last page.
export function inspectChapterStart(layout: string, heading: string) {
  const normalize = (value: string) => value.trim().replace(/\s+/gu, ' ');
  const title = normalize(heading);
  if (!title || !layout.includes('\f')) throw new Error('Use a heading and physical pages separated by form feeds');
  const separators = /\r\n?|\n|\f/g;
  let from = 0;
  let pages = 1;
  let occurrences = 0;
  let found = 0;
  let blank = true;
  let previousBlank = false;
  let followsBlank = false;
  while (from < layout.length) {
    const end = separators.exec(layout);
    const line = normalize(layout.slice(from, end?.index));
    if (line) blank = false;
    if (line === title) {
      occurrences++;
      found = pages;
      followsBlank = previousBlank;
    }
    if (!end) break;
    from = separators.lastIndex;
    if (end[0] === '\f' && from < layout.length) {
      pages++;
      previousBlank = blank;
      blank = true;
    }
  }
  const page = occurrences === 1 ? found : undefined;
  const action = !page
    ? 'check heading'
    : page % 2
      ? 'already on right'
      : followsBlank
        ? 'check previous blank'
        : 'insert blank before chapter';
  return { pages, occurrences, page, action };
}
