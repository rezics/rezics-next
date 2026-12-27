import { normalizeBookIsbn } from '../../../books/catalogue/isbn-intake';
import { authorLimit, prepareAuthors, type Author } from './authors';
import type { FileItem } from './intake';
import { line } from './render';

export type RisCredits = { editors: string; others: string };
type Fields = Map<string, string[]>;

// Preserve an unsplit name as printed. Do not guess suffixes or combine competing bylines.
function primaryNames(values: string[]): Author[] | undefined {
  if (!values.length || values.length > authorLimit) return;
  const names: Author[] = [];
  for (const value of values) {
    if (!value || value.includes(';')) return;
    const parts = value.split(',').map((part) => part.trim());
    if (parts.length === 1) names.push({ literal: value });
    else if (parts.length === 2 && parts[0] && parts[1]) names.push({ family: parts[0], given: parts[1] });
    else return;
  }
  return prepareAuthors(names);
}

function describeRis(type: string, fields: Fields, position: number): FileItem {
  const all = (tag: string) => fields.get(tag) ?? [];
  const display = (values: string[], limit = 256) => {
    const text = [...new Set(values.filter(Boolean))].join(' · ');
    return text.length <= limit ? text : '';
  };
  const whole = ['BOOK', 'EBOOK', 'EDBOOK'].includes(type);
  const titles = [...all('TI'), ...all('T1')].filter(Boolean);
  const title = display(titles.length || !whole ? titles : all('BT'), 1024);
  const book = whole && !!title;
  const numbers = all('SN');
  // SN can also hold an ISSN. Require agreement even when one spelling is unusable.
  const keys = new Set(numbers.map((value) => normalizeBookIsbn(value.replace(/^ISBN(?:-1[03])?[ :]+/iu, ''))));
  const isbn = book && keys.size === 1 ? keys.values().next().value : undefined;

  const au = all('AU');
  const a1 = all('A1');
  const primary = au.length ? au : a1;
  const competing =
    au.length && a1.length && (au.length !== a1.length || au.some((name, i) => name !== a1[i]));
  const edited = type === 'EDBOOK';
  const authors = book && !edited && !competing ? primaryNames(primary) : undefined;
  // EndNote can put editors in AU for EDBOOK. A2–A4 have different roles across exporters.
  const editorial = edited ? [...all('ED'), ...au, ...a1] : all('ED');
  const other = ['A2', 'A3', 'A4'].flatMap((tag) => all(tag).map((name) => tag + ' ' + name));
  const dates = [...all('PY'), ...all('Y1')].map((date) =>
    /^\d{4}(?:\/\d{1,2}){0,2}\/{0,3}$/u.test(date) ? date.replace(/\/+$/u, '').replaceAll('/', '-') : date,
  );
  const editors = display(editorial, 1024);
  const others = display(other, 1024);

  return {
    position,
    type,
    title,
    book,
    isbn,
    number: display(numbers),
    edition: display(all('ET')),
    volume: display(all('VL')),
    publication: [display(all('PB')), display(dates), display(all('LA'))].filter(Boolean).join(' · '),
    authors,
    translators: undefined,
    unsupportedNames:
      (book && !edited && !!primary.length && !authors) ||
      (!!editorial.length && !editors) ||
      (!!other.length && !others),
    ris: { editors, others },
  };
}

const retained = new Set(['TI', 'T1', 'BT', 'AU', 'A1', 'A2', 'A3', 'A4', 'ED', 'PB', 'PY', 'Y1', 'ET', 'LA', 'VL', 'SN']);

// Reject broken record boundaries as a file. Resynchronizing could lend a chapter the next book's ISBN.
export function readRis(text: string, limit: number): FileItem[] {
  const items: FileItem[] = [];
  let fields = new Map<string, string[]>();
  let type = '';
  let tag = '';
  const parts: string[] = [];
  function finishField() {
    if (retained.has(tag)) {
      const values = fields.get(tag) ?? [];
      values.push(line(parts.join(' ')));
      fields.set(tag, values);
    }
    parts.length = 0;
  }
  for (const row of text.split(/\r\n?|\n/u)) {
    if (!row.trim()) continue;
    const match = /^([A-Z][A-Z0-9])[ \t]{1,2}-(?:[ \t](.*))?$/u.exec(row);
    if (!match) {
      if (
        !tag ||
        tag === 'TY' ||
        /^[ \t]*[A-Za-z][A-Za-z0-9][ \t]*-/u.test(row) ||
        (retained.has(tag) && !/^[ \t]/u.test(row))
      )
        throw new Error('Invalid RIS field');
      if (retained.has(tag)) parts.push(row.trim());
      continue;
    }
    finishField();
    tag = match[1]!;
    const value = match[2]?.trim() ?? '';
    if (tag === 'TY') {
      if (type || !/^[A-Z0-9]{1,64}$/u.test(value) || items.length >= limit) throw new Error('Invalid RIS record');
      type = value;
    } else if (!type) throw new Error('Expected RIS type');
    else if (tag === 'ER') {
      if (value) throw new Error('Invalid RIS terminator');
      items.push(describeRis(type, fields, items.length + 1));
      fields = new Map();
      type = tag = '';
    } else if (retained.has(tag)) parts.push(value);
  }
  if (type || !items.length) throw new Error('Expected complete RIS records');
  return items;
}
