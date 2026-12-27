// Same record boundaries as Kernel's list-import-goodreads-parser. Keep the file in this tab.
export function* libraryCsvRecords(csv: string, maxColumns: number) {
  let cursor = 0;
  while (cursor < csv.length) {
    if (csv[cursor] === '\n' || csv[cursor] === '\r') {
      cursor++;
      continue;
    }
    const cells: string[] = [];
    while (true) {
      if (cells.length === maxColumns) throw new Error('Extra column');
      if (csv[cursor] === '"') {
        const start = ++cursor;
        while (true) {
          cursor = csv.indexOf('"', cursor);
          if (cursor === -1) throw new Error('Unclosed quote');
          if (csv[cursor + 1] !== '"') break;
          cursor += 2;
        }
        cells.push(csv.slice(start, cursor++).replaceAll('""', '"'));
      } else {
        const start = cursor;
        while (cursor < csv.length && !',\n\r'.includes(csv[cursor]!)) {
          if (csv[cursor] === '"') throw new Error('Unexpected quote');
          cursor++;
        }
        cells.push(csv.slice(start, cursor));
      }
      const separator = csv[cursor++];
      if (separator === ',') continue;
      if (separator !== undefined && separator !== '\r' && separator !== '\n') throw new Error('Invalid separator');
      yield cells;
      break;
    }
  }
}
