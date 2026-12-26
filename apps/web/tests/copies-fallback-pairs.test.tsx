import { afterAll, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { copiesQuery, copiesAddress } from '../src/library/copies-query';
import { CopiesFallback } from '../src/library/copies-fallback';
import type { CopiesPageData } from '../src/library/copies-read';

const { Window } = await import('happy-dom');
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
      subjectId: page.subjectId,
      intent: 'create',
      kind: kind.id,
      status: chosen,
      platformId: '',
      externalItemId: '',
      platformAccount: '',
      ...(kind.condition ? { mediaCondition: '', packagingCondition: '' } : {}),
    });
  }
});

test('single-kind submission sends the configured kind with a missing CSRF token', () => {
  const single = render({ ...page, profile: { kinds: [kinds[1]!] } }, null);
  const form = single.querySelector('form')!;
  expect(Object.fromEntries(new window.FormData(form))).toMatchObject({
    kind: 'digital',
    status: 'owned',
    csrf_token: '',
  });
});

test('a missing edition offers a required GET lookup and incomplete choices never offer a write', () => {
  const lookup = render({ ...page, subjectId: null });
  const input = lookup.querySelector<HTMLInputElement>('form[method="get"] input[name="work"]')!;
  expect(input.required).toBe(true);
  const id = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
  const lookupQuery = (link: string) => copiesAddress(copiesQuery({ [input.name]: link }), 'en');
  expect(lookupQuery('https://rezics.com/ja/subjects/' + id).subjectId).toBe(id);
  expect(lookupQuery('https://example.com/ja/subjects/' + id).issue).toBe('subject');
  expect(lookupQuery('/en/collections/' + id).issue).toBe('subject');
  expect(lookup.querySelector('label')?.htmlFor).toBe(input.id);
  expect(lookup.querySelector('form[method="post"]')).toBeNull();
  for (const profile of [undefined, { kinds: [] }, { kinds: [{ ...kinds[0]!, statuses: [] }] }]) {
    expect(render({ ...page, profile }).querySelector('form')).toBeNull();
  }
});
