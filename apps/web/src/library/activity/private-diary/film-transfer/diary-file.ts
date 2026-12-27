import { libraryCsvRecords } from '../../../csv-records';

export type Ticket = {
  number: number;
  name: string;
  year: string;
  watched: string;
  logged: string;
  rewatch: boolean;
  entry: string;
  duplicate?: number;
  conflict?: true;
  similar?: number;
};

const columns = ['Date', 'Name', 'Year', 'Letterboxd URI', 'Rating', 'Rewatch', 'Tags', 'Watched Date'];

export async function readDiaryFile(file: File) {
  if (file.size > 2 * 1024 * 1024) throw new Error('File too large');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  if (text.includes('\0')) throw new Error('Invalid text');
  const reader = libraryCsvRecords(text, columns.length);
  const header = reader.next().value;
  if (!header || !columns.every((name) => header.includes(name))) throw new Error('Expected diary.csv');
  const rows: Ticket[] = [];
  const seen = new Map<string, number>();
  const days = new Map<string, number>();
  for (const cells of reader) {
    if (cells.length !== columns.length) throw new Error('Incomplete record');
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
    if (duplicate) {
      const earlier = rows[duplicate - 1]!;
      if (
        earlier.name !== name ||
        earlier.year !== year ||
        earlier.watched !== watched ||
        earlier.rewatch !== /^yes$/i.test(rewatch)
      )
        earlier.conflict = true;
    }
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
