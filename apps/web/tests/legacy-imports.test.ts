import { expect, test } from 'bun:test';

test('byline initials respect the visible name and script', async () => {
  const { initials } = await import('../src/threads/initials.ts');
  expect(initials('Alice Brown')).toBe('AB');
  expect(initials('alice')).toBe('A');
  expect(initials('élodie')).toBe('É');
  expect(initials('陈丹尼')).toBe('陈');
  expect(initials('김민지')).toBe('김');
  expect(initials('Daniel Chen 陈丹尼')).toBe('DC');
  expect(initials('Daniel 陈丹尼')).toBe('D');
  expect(initials('Lin·Mei')).toBe('LM');
  expect(initials('  ')).toBe('?');
  expect(initials('@@')).toBe('?');
  expect(initials('42')).toBe('4');
});
