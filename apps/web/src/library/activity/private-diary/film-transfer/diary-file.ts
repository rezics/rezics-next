export type Ticket = {
  number: number;
  name: string;
  year: string;
  watched: string;
  logged: string;
  rewatch: boolean;
  entry: string;
  duplicate?: number;
  similar?: number;
};

const columns = ['Date', 'Name', 'Year', 'Letterboxd URI', 'Rating', 'Rewatch', 'Tags', 'Watched Date'];

// Same record boundaries as Kernel's list-import-goodreads-parser. Keep the file in this tab.
function* records(csv: string) {
  let cursor = 0;
  while (cursor < csv.length) {
    if (csv[cursor] === '\n' || csv[cursor] === '\r') {
      cursor++;
      continue;
    }
    const cells: string[] = [];
    while (true) {
      if (cells.length === columns.length) throw new Error('Extra column');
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
      if (cells.length !== columns.length) throw new Error('Incomplete record');
      yield cells;
      break;
    }
  }
}

export async function readDiaryFile(file: File) {
  if (file.size > 2 * 1024 * 1024) throw new Error('File too large');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  if (text.includes('\0')) throw new Error('Invalid text');
  const reader = records(text);
  const header = reader.next().value;
  if (!header || !columns.every((name) => header.includes(name))) throw new Error('Expected diary.csv');
  const rows: Ticket[] = [];
  const seen = new Map<string, number>();
  const days = new Map<string, number>();
  for (const cells of reader) {
    const number = rows.length + 1;
    const field = (name: string) => cells[header.indexOf(name)]!.trim();
    const name = field('Name');
    const year = field('Year');
    const watched = field('Watched Date');
    const logged = field('Date');
    const rewatch = field('Rewatch');
    if (
      number > 5000 ||
      !name ||
      name.length > 512 ||
      (year && !/^\d{4}$/.test(year)) ||
      watched.length > 32 ||
      logged.length > 32 ||
      !/^(yes|no)?$/i.test(rewatch)
    )
      throw new Error('Invalid row');
    // Short links are opaque diary entry references. Never resolve or render them as links.
    const entry = /^https?:\/\/boxd\.it\/([a-zA-Z0-9]{1,64})\/?$/.exec(field('Letterboxd URI'))?.[1] ?? '';
    const key = JSON.stringify([name.toLowerCase(), year, watched]);
    const duplicate = entry ? seen.get(entry) : undefined;
    const similar = days.get(key);
    if (entry && !duplicate) seen.set(entry, number);
    if (!similar) days.set(key, number);
    rows.push({
      number,
      entry,
      name,
      year,
      watched,
      logged,
      rewatch: /^yes$/i.test(rewatch),
      ...(duplicate && { duplicate }),
      ...(similar && { similar }),
    });
  }
  return rows;
}
