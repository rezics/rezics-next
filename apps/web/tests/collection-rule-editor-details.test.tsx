import { awaitVisibleRead } from './support/await-visible-read';
import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { selectValue, selectOptions } from './support/select';
import { SavedQueryConditionInput } from '../src/search/saved-query-condition-input';
import { expect, test } from 'bun:test';
import { act, StrictMode, type ComponentProps } from 'react';
import type { FilterDocument } from '@rezics/filter';
import { CollectionRuleEditor } from '../src/library/collections/editor/rules/collection-rule-editor';
import type { RuleChoices, RulePage } from '../src/library/collections/editor/rules/collection-rule-read';
import type { RuleWrite } from '../src/library/collections/editor/rules/collection-rule-actions';
import type { CollectionWriteResult } from '../src/library/collections/collection-records';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';

type Props = ComponentProps<typeof CollectionRuleEditor>;
type Ready = Extract<RulePage, { state: 'ready' }>;
const key = '10000000-0000-4000-8000-000000000001';
const stateLabels = {
  en: 'Reading',
  de: 'Wird gelesen',
  es: 'Leyendo',
  fr: 'En lecture',
  ja: '読書中',
  ko: '읽는 중',
  'zh-Hans': '在读',
  'zh-Hant': '閱讀中',
};
const choices: RuleChoices = {
  release: {
    state: 'ready',
    digest: 'sha256:original-immutable-release',
    metadata: { types: {}, properties: {} },
    profiles: [
      {
        id: 'profile.books',
        entryStateSet: { id: 'states.books.v2', states: [{ id: 'state.reading', labels: stateLabels }] },
        progress: { allowed: [] },
        copies: {
          kinds: [
            {
              id: 'copy:paper',
              labels: { en: 'Paper copy' },
              statuses: [{ id: 'copy:owned', labels: { en: 'Owned' } }],
            },
          ],
        },
      },
    ],
  },
  labels: {
    state: 'ready',
    values: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Weekend reading' }],
    next: null,
  },
};
const state: FilterDocument = {
  owner: { state: { profileId: 'profile.books', stateSetId: 'states.books.v2', in: ['state.reading'] } },
};
function ready(filter: FilterDocument = state): Ready {
  return {
    state: 'ready',
    viewerId: 'alice',
    id: 'private-rule',
    title: 'Private reading',
    intent: key,
    address: { collectionId: 'private-rule' },
    choices,
    accepted: {
      state: 'ready',
      digest: 'sha256:original-immutable-release',
      metadata: choices.release.metadata,
      profiles: choices.release.profiles,
    },
    rule: {
      filter,
      sort: 'id',
      revision: 7,
      collectionRevision: 9,
      releaseDigest: 'sha256:original-immutable-release',
      sourceGeneration: '12345678901234567890',
    },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

// Authored source outcomes only; execution is deferred by this slice's launch contract.
async function mount(initial: Partial<Props> = {}, locale = getLocale()) {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: `https://site.test/${locale}/collections/private-rule/rule` });
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    ShadowRoot: window.ShadowRoot,
    NodeFilter: window.NodeFilter,
    HTMLInputElement: window.HTMLInputElement,
  });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('div') as unknown as HTMLDivElement;
  window.document.body.append(host);
  const root = createRoot(host);
  let props: Props = {
    ConditionInput: SavedQueryConditionInput,
    page: ready(),
    locale,
    viewerId: 'alice',
    collectionId: 'private-rule',
    csrfToken: 'csrf-alice',
    admitted: ['collection.create', 'collection_rule.get', 'collection_rule.update', 'library_label.list'],
    save: async () => ({ ok: false, reason: 'unavailable' }),
    reload: async () => ready(),
    ...initial,
  };
  let lastSave: Promise<CollectionWriteResult> | undefined;
  function trackedSave(value: RuleWrite, csrf: string) {
    lastSave = props.save(value, csrf);
    return lastSave;
  }
  async function render(patch: Partial<Props> = {}) {
    props = { ...props, ...patch };
    await act(async () =>
      root.render(
        <StrictMode>
          <CollectionRuleEditor {...props} save={trackedSave} />
        </StrictMode>,
      ),
    );
  }
  await render();
  return {
    host,
    render,
    select(label: string) {
      const field = [...host.querySelectorAll('label')].find((node) => node.textContent === label);
      expect(field?.htmlFor).toBeTruthy();
      return window.document.getElementById(field!.htmlFor) as unknown as HTMLButtonElement;
    },
    async click(name: string) {
      const button = [...host.querySelectorAll('button')].find(
        (node) => (node.getAttribute('aria-label') ?? node.textContent?.trim()) === name,
      );
      expect(button).toBeDefined();
      await act(async () => button!.click());
    },
    async submit(waitForSave = true) {
      const form = host.querySelector('form');
      expect(form).not.toBeNull();
      lastSave = undefined;
      await act(async () => {
        form!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }) as unknown as Event);
        if (waitForSave && lastSave) await lastSave;
      });
    },
    async close() {
      await act(async () => root.unmount());
      restoreDomGlobals();
      await window.happyDOM.close();
    },
  };
}

test('available choices use supplied localized names, with exact saved and field references in closed accessible details', async () => {
  const previous = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const ui = await mount(
        {
          page: ready({ and: [state, { owner: { label: { id: '00000000-0000-4000-8000-000000000001' } } }] }),
        },
        locale,
      );
      try {
        expect(ui.select(m.library_rule_state()).textContent).toBe(stateLabels[locale]);
        expect(ui.select(m.library_rule_label()).textContent).toBe('Weekend reading');
        // This is an honest numbered description, not a title inferred from the ID.
        expect(ui.select(m.library_rule_profile()).textContent).toBe(m.library_rule_profile_option({ number: 1 }));
        expect(ui.host.textContent).toContain(m.library_rule_profile_help());
        const technical = (name: string) => `${m.catalogue_technical_details()} · ${name}`;
        for (const [field, references] of [
          [m.library_rule_profile(), ['profile.books']],
          [m.library_rule_state(), ['states.books.v2', 'state.reading']],
          [m.library_rule_label(), ['00000000-0000-4000-8000-000000000001']],
        ] as const) {
          const dialog = await openResourceDetails(ui.host as unknown as HTMLElement, technical(field));
          const codes = [...dialog.querySelectorAll('code')].map((code) => code.textContent);
          for (const raw of references) expect(codes).toContain(raw);
          await closeResourceDetails(dialog);
        }
        const select = ui.select(m.library_rule_state());
        const control = [...ui.host.querySelectorAll('[data-slot="resource-details"]')].find(
          (node) => node.id === select.getAttribute('aria-details'),
        );
        expect(control?.getAttribute('data-details-label')).toBe(technical(m.library_rule_state()));
        expect(ui.host.textContent).not.toContain(m.library_rule_state_set_unavailable());
        const basis = [...ui.host.querySelectorAll('details')].find(
          (details) => details.querySelector('summary')?.textContent === m.library_rule_review_saved_basis(),
        )!;
        expect(basis.open).toBe(false);
        expect(basis.textContent).toContain(ready().rule.releaseDigest);
        expect(basis.textContent).toContain(ready().rule.sourceGeneration);
      } finally {
        await ui.close();
      }
    }
  } finally {
    setLocale(previous, { reload: false });
  }
});

test('criteria review preserves nested negative meaning and exact references when current metadata is unavailable', async () => {
  const filter: FilterDocument = {
    and: [
      { type: { in: ['schema:Book', 'schema:Removed'] } },
      {
        not: {
          or: [
            { statement: { property: 'schema:status', in: ['value:retired'] } },
            { owner: { label: { id: '00000000-0000-4000-8000-000000000009' } } },
          ],
        },
      },
    ],
  };
  const page = ready(filter);
  page.accepted = {
    state: 'ready',
    digest: page.rule.releaseDigest,
    metadata: {
      types: { 'schema:Book': { labels: { en: 'Book type' }, bases: [], facets: [] } },
      properties: { 'schema:status': { labels: { en: 'Reading status' }, datatype: 'string' } },
    },
    profiles: [],
  };
  page.choices = {
    release: { state: 'unavailable', profiles: [] },
    labels: { state: 'unavailable', values: [], next: null },
  };
  const ui = await mount({ page });
  try {
    const review = [...ui.host.querySelectorAll('section')].find(
      (section) => section.getAttribute('aria-labelledby') === 'rule-review-heading',
    );
    expect(review).toBeDefined();
    expect(review!.textContent).toContain(m.saved_filter_review_group_and());
    expect(review!.textContent).toContain(m.saved_filter_review_group_not());
    expect(review!.textContent).toContain(m.saved_filter_review_group_or());
    expect(review!.textContent).toContain('Book type');
    expect(review!.textContent).toContain('Reading status');
    expect(review!.textContent).toContain('schema:Removed');
    expect(review!.textContent).toContain('value:retired');
    expect(review!.textContent).toContain('00000000-0000-4000-8000-000000000009');
    expect(review!.textContent).toContain(m.library_rule_review_metadata_unavailable());
    expect(review!.textContent).toContain(m.library_rule_review_no_evaluation());
    expect(review!.textContent).not.toContain('0 results');
  } finally {
    await ui.close();
  }
});

test('a mismatched state set retains distinct unknown states and exact identifiers without borrowing current labels', async () => {
  const filter: FilterDocument = {
    owner: {
      state: {
        profileId: 'profile.books',
        stateSetId: 'states.books.v1',
        in: ['state.reading', 'state.retired'],
      },
    },
  };
  const calls: RuleWrite[] = [];
  const ui = await mount({
    page: ready(filter),
    save: async (value) => {
      calls.push(value);
      return { ok: false, reason: 'invalid' };
    },
  });
  try {
    const select = ui.select(m.library_rule_state());
    const options = await selectOptions(select);
    expect(
      options.filter((option) => option.getAttribute('aria-selected') === 'true').map((option) => option.dataset.value),
    ).toEqual(['state.reading', 'state.retired']);
    expect(options[0]!.textContent).toContain(m.library_rule_unavailable_choice({ number: 1 }));
    expect(options[1]!.textContent).toContain(m.library_rule_unavailable_choice({ number: 2 }));
    expect(select.textContent).not.toContain(stateLabels[getLocale()]);
    expect(options).toHaveLength(2);
    expect(ui.host.querySelector(`[id="${select.getAttribute('aria-describedby')}"]`)!.textContent).toBe(
      m.library_rule_state_set_unavailable(),
    );
    await ui.submit();
    expect(calls[0]).toEqual({ id: 'private-rule', revision: 7, filter, sort: 'id', idempotencyKey: key });
    await ui.render();
    expect(ui.host.querySelector('form fieldset')!.disabled).toBe(false);
    await ui.click(`${m.library_subject_clear()} · ${m.library_rule_state()}`);
    expect(
      (await selectOptions(ui.select(m.library_rule_state()))).filter(
        (option) => option.getAttribute('aria-selected') === 'true',
      ),
    ).toHaveLength(0);
    const state = await openResourceDetails(
      ui.host as unknown as HTMLElement,
      `${m.catalogue_technical_details()} · ${m.library_rule_state()}`,
    );
    expect(state.textContent).toContain('states.books.v1');
    await closeResourceDetails(state);
    expect(ui.select(m.library_rule_state()).textContent).not.toContain(stateLabels[getLocale()]);
  } finally {
    await ui.close();
  }
});

test('retired profile, label, session and holding operands survive save with explicit unavailable labels', async () => {
  const filter: FilterDocument = {
    and: [
      { not: { owner: { state: { profileId: 'profile.retired', stateSetId: 'states.old', in: ['state.old'] } } } },
      { owner: { label: { id: '00000000-0000-4000-8000-000000000009' } } },
      { owner: { session: { profileId: 'profile.retired', lifecycle: 'abandoned' } } },
      { owner: { holding: { profileId: 'profile.retired', kind: 'copy.old', status: 'copy.missing' } } },
    ],
  };
  const calls: RuleWrite[] = [];
  const ui = await mount({
    page: ready(filter),
    save: async (value) => {
      calls.push(value);
      return { ok: false, reason: 'invalid' };
    },
  });
  try {
    expect(ui.select(m.library_rule_label()).textContent).toContain(m.library_rule_retained());
    expect(ui.select(m.library_rule_session()).textContent).toBe(m.library_rule_abandoned());
    expect(selectValue(ui.select(m.library_rule_holding_kind()))).toBe('copy.old');
    expect(selectValue(ui.select(m.library_rule_holding_status()))).toBe('copy.missing');
    await ui.submit();
    expect(calls[0]!.filter).toEqual(filter);
  } finally {
    await ui.close();
  }
});

test('an uncertain save keeps its original binding, key and all operands through refresh and an explicit retry', async () => {
  const original = ready({ and: [state, { owner: { label: { id: '00000000-0000-4000-8000-000000000009' } } }] });
  const fresh = ready({ owner: { presence: true } });
  fresh.intent = '10000000-0000-4000-8000-000000000002';
  fresh.rule = { ...fresh.rule, revision: 11, releaseDigest: 'sha256:new-release', sourceGeneration: '99' };
  fresh.choices = { release: { state: 'ready', profiles: [] }, labels: { state: 'ready', values: [], next: null } };
  const writes: { value: RuleWrite; csrf: string }[] = [];
  const ui = await mount({
    page: original,
    reload: async () => fresh,
    save: async (value, csrf) => {
      writes.push({ value: structuredClone(value), csrf });
      return writes.length === 1 ? { ok: false, reason: 'unavailable' } : { ok: true, id: 'private-rule' };
    },
  });
  try {
    await ui.submit();
    expect(ui.host.textContent).toContain(m.library_rule_uncertain());
    expect(ui.host.querySelector('button[type="submit"]')!.textContent).toBe(m.library_rule_retry_save_original());
    await awaitVisibleRead(() => !!ui.host.querySelector('#rule-review-current-heading'));
    await ui.render({ csrfToken: 'csrf-rotated' });
    expect(writes).toHaveLength(1);
    expect(ui.host.querySelector('fieldset')!.disabled).toBe(true);
    expect(ui.host.querySelector('button[type="submit"]')!.textContent).toBe(m.library_rule_retry_save_original());
    const submitted = ui.host.querySelector('[aria-labelledby="rule-review-heading"]');
    const current = ui.host.querySelector('[aria-labelledby="rule-review-current-heading"]');
    expect(submitted?.textContent).toContain(original.rule.releaseDigest);
    expect(submitted?.textContent).not.toContain(fresh.rule.releaseDigest);
    expect(current?.textContent).toContain(fresh.rule.releaseDigest);
    expect(ui.select(m.library_rule_state()).textContent).toBe(stateLabels[getLocale()]);
    await ui.submit();
    expect(writes[1]!.value).toEqual(writes[0]!.value);
    expect(writes[1]!.value).toEqual({
      id: original.id,
      revision: 7,
      filter: original.rule.filter,
      sort: 'id',
      idempotencyKey: key,
    });
    expect(writes[1]!.csrf).toBe('csrf-alice');
    expect(ui.host.textContent).toContain(m.library_rule_saved());
    expect(ui.host.querySelectorAll('a')).toHaveLength(1);
  } finally {
    await ui.close();
  }
});

test('viewer, address, CSRF and admission retirement remove exact private details and reject late save completion', async () => {
  const losses = [
    { viewerId: 'bob' },
    { collectionId: 'other-rule' },
    { csrfToken: '' },
    { admitted: ['collection_rule.get'] },
  ];
  const authority = {
    viewerId: 'alice',
    collectionId: 'private-rule',
    csrfToken: 'csrf-alice',
    admitted: ['collection.create', 'collection_rule.get', 'collection_rule.update', 'library_label.list'],
  };
  let original = ready();
  let late = deferred<CollectionWriteResult>();
  const navigation: string[] = [];
  const ui = await mount({
    page: original,
    ...authority,
    save: async () => late.promise,
    navigate: (id) => navigation.push(id),
  });
  try {
    for (const [index, loss] of losses.entries()) {
      await ui.submit(false);
      await ui.render(loss);
      expect(ui.host.querySelector('form, details, code, select, a')).toBeNull();
      expect(ui.host.textContent).not.toContain(original.rule.releaseDigest);
      await act(async () => late.resolve({ ok: true, id: 'late-private-result' }));
      expect(navigation).toEqual([]);
      await ui.render(authority);
      expect(ui.host.querySelector('form, details, code')).toBeNull();
      if (index < losses.length - 1) {
        original = {
          ...ready(),
          intent: `10000000-0000-4000-8000-${String(index + 2).padStart(12, '0')}`,
        };
        late = deferred<CollectionWriteResult>();
        await ui.render({
          ...authority,
          page: original,
          save: async () => late.promise,
        });
        expect(ui.host.querySelector('form')).not.toBeNull();
      }
    }
  } finally {
    await ui.close();
  }
});
