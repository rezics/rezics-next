import { expect, test } from 'bun:test';
import { customShelves, parseBookTransfer } from '@rezics/client/book-transfer';

test('StoryGraph native columns keep exact quarter stars, named tags and private multiline text', () => {
  const source = parseBookTransfer(
    '\uFEFF"Title",Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,' +
      'Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,' +
      'Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?\r\n' +
      '"Vol. 1, sample","A, B",C,9780306406157,paperback,read,2020/01/02,2024/02/29,2023/12/30-2024/02/29,1,' +
      'calm,slow,Plot,Yes,No,Yes,No,3.75," <div>One, ""two""</div>\nThree ",Other,,"read, Club, Club",Yes',
  );
  expect(source.provider).toBe('storygraph');
  expect(source.ignored).toContain('Date Added');
  expect(source.ignored).toContain('Content Warning Description');
  expect(source.rows).toEqual([
    {
      ordinal: 0,
      title: 'Vol. 1, sample',
      author: 'A, B',
      isbn: null,
      isbn13: '9780306406157',
      exclusiveShelf: 'read',
      state: 'completed',
      startDate: { year: 2023, month: 12, day: 30 },
      finishDate: { year: 2024, month: 2, day: 29 },
      units: 15,
      reflection: ' <div>One, "two"</div>\nThree ',
      labels: ['read', 'Club'],
      issues: [],
      duplicateOf: null,
    },
  ]);
});

test('one reading needs consistent dates and count, never a guessed last read', () => {
  const { rows } = parseBookTransfer(
    [
      'Title,Read Status,Read Count,Dates Read,Last Date Read,Date Added',
      'Single,read,1,2024/02/29,,2022/01/01',
      'Fallback,read,1,,2024-02-29,2023/02/01',
      'Repeat,read,2,"2024/02/29, 2023/12/01",2024/02/29,',
      'Uncounted,read,,"2024/02/29, 2023/12/01",2024/02/29,',
      'Contradiction,read,1,2024/02/29,2024/03/01,',
      'Started,currently-reading,0,2024/02/29-,,',
      'Reversed,read,1,2024/03/01-2024/02/29,2024/02/29,',
      'Partial,read,1,,2024/02,',
      'Impossible,read,1,,2023/02/29,',
      'Missing,read,1,,,2024/02/29',
      'Abandoned,did-not-finish,0,,2024/02/29,',
    ].join('\n'),
  );
  expect(rows.slice(0, 2).map((row) => row.finishDate)).toEqual(Array(2).fill({ year: 2024, month: 2, day: 29 }));
  expect(rows.slice(2).every((row) => row.startDate === null && row.finishDate === null)).toBe(true);
  expect(rows[2]!.issues).toContain('Read Count');
  expect(rows[3]!.issues).toContain('Dates Read');
  expect(rows[4]!.issues).toContain('Last Date Read');
  expect(rows[5]!.state).toBe('in_progress');
  expect(rows.at(-1)!.state).toBe('dropped');
});

test('unsupported StoryGraph values cannot turn into an ISBN match, a rounded score or truncated private data', () => {
  const { rows } = parseBookTransfer(
    'Title,Read Status,ISBN/UID,Star Rating,Tags,Review\n' +
      'Invalid,custom,B00ABC1234,3.7,"Club, Two  spaces",' +
      '漢'.repeat(1400) +
      '\nExplicit,read,9780306406158,0.0,,Private\nMissing,to-read,,,,',
  );
  expect(rows[0]).toMatchObject({ state: null, units: null, labels: ['Club'], reflection: null });
  expect(rows[0]!.issues.sort()).toEqual(['ISBN/UID', 'Read Status', 'Review', 'Star Rating', 'Tags']);
  expect(rows[1]).toMatchObject({ units: 0, reflection: 'Private', finishDate: null });
  expect(rows[1]!.issues.sort()).toEqual(['ISBN/UID', 'Last Date Read', 'Review', 'Star Rating']);
  expect(rows[2]).toMatchObject({ state: 'planned', units: null, issues: [] });
});

test('Goodreads distinguishes the unrated sentinel and custom shelves from journal evidence', () => {
  const { provider, rows } = parseBookTransfer(
    [
      'Title,Author,ISBN,ISBN13,Exclusive Shelf,Date Read,Read Count,My Rating,My Review,Bookshelves',
      'One,A,"=""0306406152""",9780306406157,read,2024/02/29,1,4,Private,"read, Club, to-read, Club"',
      'Two,B,,,read,2022/01/01,2,0,,"Club, "',
      'Three,C,080442957X,9780306406157,read,2024/01/02,1,0,,',
    ].join('\r\n'),
  );
  expect(provider).toBe('goodreads');
  expect(rows[0]).toMatchObject({
    isbn: '0306406152',
    finishDate: { year: 2024, month: 2, day: 29 },
    startDate: null,
    units: 16,
    reflection: 'Private',
    labels: ['Club'],
    duplicateOf: 2,
    issues: [],
  });
  expect(rows[1]).toMatchObject({ units: null, finishDate: null, labels: [] });
  expect(rows[1]!.issues).toContain('Read Count');
  expect(rows[1]!.issues).toContain('Bookshelves');
  expect(rows[2]).toMatchObject({ duplicateOf: 0, issues: ['ISBN', 'ISBN13'] });
  expect(customShelves('custom, read, A  B, A  B', 'CUSTOM')).toEqual(['A  B']);
});

test('an equivalent ISBN at the end of a large export holds both rows before review starts', () => {
  const source = ['Title,ISBN/UID,Read Status,Last Date Read,Review'];
  // Valid reviews keep this export over the older 2 MiB limit, even with just 1,000 books.
  const review = '漢'.repeat(800);
  for (let i = 0; i < 1000; i++) {
    const id = i === 0 ? '0-8044-2957-x' : i === 999 ? '9780804429573' : '';
    source.push(['Sample ' + i, id, 'read', '2024/02/29', review].join(','));
  }
  const { rows } = parseBookTransfer(source.join('\n'));
  expect(rows).toHaveLength(1000);
  expect(rows.filter((row) => row.duplicateOf === null && row.finishDate?.year === 2024)).toHaveLength(998);
  expect(rows[0]!.duplicateOf).toBe(999);
  expect(rows[999]!.duplicateOf).toBe(0);
});

test('a malformed or oversized source never returns a partial review', () => {
  const headings = 'Title,Read Status';
  for (const text of [
    'Title,Read Status,Exclusive Shelf\nA,read,read',
    'Title,Read Status,READ STATUS\nA,read,read',
    headings + '\nA,read\nB,"unfinished',
    headings + '\nA,read\nB,read,extra',
    headings + Array.from({ length: 63 }, (_, i) => ',extra' + i).join('') + '\nA,read' + ','.repeat(63),
    headings + '\nA,read'.repeat(5001),
    headings + ',Review\nA,read,' + '漢'.repeat(6_000_000),
  ])
    expect(() => parseBookTransfer(text)).toThrow();
});
