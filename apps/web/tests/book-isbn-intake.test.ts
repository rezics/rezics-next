import { expect, test } from 'bun:test';
import { lookUpBookIsbn, normalizeBookIsbn, type ReadBookIsbn } from '../src/books/catalogue/isbn-intake';

const edition = { id: '01900000-0000-7000-8000-123400000001', label: 'Print edition' };
const anotherEdition = { id: '01900000-0000-7000-8000-123400000002', label: 'Translated edition' };
const isbn13 = '9780804429573';

test('pasted ISBN-10 and barcode digits use the same exact checked key', async () => {
  const signal = new AbortController().signal;
  const lookedUp: string[] = [];
  const read: ReadBookIsbn = async (key, locale, receivedSignal) => {
    lookedUp.push(key);
    expect(locale).toBe('en');
    expect(receivedSignal).toBe(signal);
    return { state: 'ready', complete: true, editions: [edition] };
  };

  for (const input of [' 0-8044-2957-x ', isbn13]) {
    expect(await lookUpBookIsbn(input, read, 'en', signal)).toEqual({ state: 'unique', edition });
  }
  expect(lookedUp).toEqual([isbn13, isbn13]);
});

test('invalid check digits and ISBN prefixes never call the edition reader', async () => {
  const signal = new AbortController().signal;
  let calls = 0;
  const read: ReadBookIsbn = async () => {
    calls++;
    return { state: 'ready', complete: true, editions: [edition] };
  };

  for (const input of ['0-8044-2958-X', '9780804429574', '9770804429574']) {
    expect(await lookUpBookIsbn(input, read, 'en', signal)).toEqual({ state: 'invalid' });
  }
  expect(calls).toBe(0);
  expect(normalizeBookIsbn('979-10-90636-07-1')).toBe('9791090636071');
});

test('an incomplete public lookup cannot open a singleton or report unknown', async () => {
  const signal = new AbortController().signal;
  for (const editions of [[], [edition]]) {
    const read: ReadBookIsbn = async () => ({ state: 'ready', complete: false, editions });
    expect(await lookUpBookIsbn(isbn13, read, 'en', signal)).toEqual({ state: 'unavailable' });
  }
  const read: ReadBookIsbn = async () => ({ state: 'ready', complete: true, editions: [] });
  expect(await lookUpBookIsbn(isbn13, read, 'en', signal)).toEqual({ state: 'unknown' });
});

test('canonical duplicates remain one result and distinct disclosed editions require a choice', async () => {
  const signal = new AbortController().signal;
  const duplicate: ReadBookIsbn = async () => ({ state: 'ready', complete: true, editions: [edition, edition] });
  expect(await lookUpBookIsbn(isbn13, duplicate, 'en', signal)).toEqual({ state: 'unique', edition });

  const editions = [edition, anotherEdition];
  for (const complete of [true, false]) {
    const ambiguous: ReadBookIsbn = async () => ({ state: 'ready', complete, editions });
    expect(await lookUpBookIsbn(isbn13, ambiguous, 'en', signal)).toEqual({ state: 'ambiguous', editions, complete });
  }
});
