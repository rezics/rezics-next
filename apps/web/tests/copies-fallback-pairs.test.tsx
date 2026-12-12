import { afterAll, expect, test } from 'bun:test';
import { dirname } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { CopiesFallback } from '../src/library/copies-fallback';
import type { CopiesPageData } from '../src/library/copies-read';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window();
afterAll(() => window.happyDOM.close());

const kinds = [
  {
    id: 'print',
    condition: 'physical-v1' as const,
    label: 'Print edition',
    statuses: [
      { id: 'owned', label: 'On shelf' },
      { id: 'lent', label: 'On loan' },
    ],
  },
  { id: 'digital', label: 'Digital edition', statuses: [{ id: 'owned', label: 'Available online' }] },
];
const page: CopiesPageData = {
  signedIn: true,
  subjectId: 'edition',
  copies: [],
  next: null,
  addKey: 'original-key',
  sendKind: true,
  profile: { kinds },
};
function render(data = page, csrfToken: string | null = 'current-token') {
  const host: HTMLElement = window.document.createElement('main');
  host.innerHTML = renderToStaticMarkup(<CopiesFallback page={data} csrfToken={csrfToken} />);
  return host;
}

test('each edition format exposes its own labelled statuses and submits only its own fields without JavaScript', () => {
  const host = render();
  const forms = [...host.querySelectorAll<HTMLFormElement>('form[method="post"]')];
  expect(forms).toHaveLength(kinds.length);
  const ids = new Set<string>();
  for (const kind of kinds) {
    const form = forms.find((candidate) => candidate.querySelector('legend')?.textContent === kind.label)!;
    expect(form.getAttribute('aria-labelledby')).toBe(form.querySelector('legend')!.id);
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    for (const field of form.querySelectorAll('select')) {
      expect(field.id).not.toBe('');
      expect(ids.has(field.id)).toBe(false);
      ids.add(field.id);
      const label = [...form.querySelectorAll('label')].find((item) => item.htmlFor === field.id);
      expect(label?.textContent?.trim()).toBeTruthy();
    }
    const status = form.querySelector<HTMLSelectElement>('select[name="status"]')!;
    expect(status.required).toBe(true);
    expect([...status.options].map((option) => [option.value, option.textContent])).toEqual(
      kind.statuses.map(({ id, label }) => [id, label]),
    );
    expect(status.value).toBe(kind.statuses[0]!.id);
    const chosen = kind.statuses.at(-1)!.id;
    status.value = chosen;
    expect(Object.fromEntries(new window.FormData(form))).toEqual({
      csrf_token: 'current-token',
      idempotencyKey: page.addKey,
      sendKind: 'true',
      subjectId: page.subjectId,
      intent: 'create',
      kind: kind.id,
      status: chosen,
      ...(kind.condition ? { mediaCondition: '', packagingCondition: '' } : {}),
    });
  }
});

test('single-kind submission preserves its sendKind flag and missing CSRF token', () => {
  const single = render({ ...page, sendKind: false, profile: { kinds: [kinds[1]!] } }, null);
  const form = single.querySelector('form')!;
  expect(Object.fromEntries(new window.FormData(form))).toMatchObject({
    kind: 'digital',
    status: 'owned',
    csrf_token: '',
    sendKind: 'false',
  });
});

test('a missing edition offers a required GET lookup and incomplete choices never offer a write', () => {
  const lookup = render({ ...page, subjectId: null });
  const input = lookup.querySelector<HTMLInputElement>('form[method="get"] input[name="subjectId"]')!;
  expect(input.required).toBe(true);
  expect(lookup.querySelector('label')?.htmlFor).toBe(input.id);
  expect(lookup.querySelector('form[method="post"]')).toBeNull();
  for (const profile of [undefined, { kinds: [] }, { kinds: [{ ...kinds[0]!, statuses: [] }] }]) {
    expect(render({ ...page, profile }).querySelector('form')).toBeNull();
  }
});
