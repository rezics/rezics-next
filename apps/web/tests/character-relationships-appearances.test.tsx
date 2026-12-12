import { chooseSelect, selectTrigger, selectValue } from './support/select';
import { expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { act, createElement as h, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { bundledRelease } from '@rezics/definitions/bundled';

mock.module('cloudflare:workers', () => ({ env: {} }));

import {
  appearanceWorkA,
  appearanceWorkB,
  characterRelationshipsFixture,
  characterRelationshipsId,
  relatedCharacterId,
} from '../src/kernel/fake/character-relationships';
import { associationCorrection } from '../src/features/catalogue/character-relationships/correction';
import {
  appearanceAgeProperty,
  appearanceProperty,
  appearanceRoleProperty,
  characterAssociationStreams,
  identityProperty,
  unavailableConfigurations,
} from '../src/features/catalogue/character-relationships/reading';
import { characterType } from '../src/features/catalogue/character-profile';

async function withHost(run: (host: HTMLElement, render: (node: ReactNode) => Promise<void>) => Promise<void>) {
  const require = createRequire(import.meta.url);
  const { Window } = await import(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));
  const window = new Window({ url: 'https://site.invalid/en' });
  const keys = [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'HTMLButtonElement',
    'HTMLInputElement',
    'HTMLSelectElement',
    'Element',
    'Node',
    'DocumentFragment',
    'Document',
    'ShadowRoot',
    'MutationObserver',
    'ResizeObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'IS_REACT_ACT_ENVIRONMENT',
  ];
  const saved = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of keys)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: key === 'window' ? window : key === 'IS_REACT_ACT_ENVIRONMENT' ? true : window[key],
    });
  const { createRoot } = await import('react-dom/client');
  const { PageVisitBinding } = await import('../src/subject/page-visit-binding');
  const { setLocale } = await import('../src/paraglide/runtime.js');
  setLocale('en', { reload: false });
  const host = window.document.createElement('main') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  let generation = 0;
  const render = async (node: ReactNode) => {
    generation += 1;
    await act(async () =>
      root.render(
        h(
          QueryClientProvider,
          { key: generation, client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
          h(PageVisitBinding, { children: node }),
        ),
      ),
    );
  };
  try {
    await run(host, render);
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.abort();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test('bundled Character Type admits identity, appearance age and character relationships', () => {
  expect(unavailableConfigurations(bundledRelease)).toEqual([]);
  const streams = characterAssociationStreams(bundledRelease, characterType, 'en', characterRelationshipsId);
  expect(streams.some((stream) => stream.kind === 'appearance' && stream.property === appearanceProperty)).toBe(true);
  expect(streams.some((stream) => stream.kind === 'voice')).toBe(true);
  const identity = streams.find((stream) => stream.property === identityProperty);
  expect(identity).toMatchObject({ kind: 'relationship', direction: 'forward' });
  expect(streams.some((stream) => stream.kind === 'relationship' && stream.property === 'wdt:P26')).toBe(true);
  expect(streams.some((stream) => stream.property === appearanceRoleProperty)).toBe(false);
  const old = structuredClone(bundledRelease);
  delete old.properties[identityProperty];
  delete old.properties[appearanceAgeProperty];
  delete old.properties['wdt:P26'];
  delete old.properties['wdt:P3373'];
  delete old.properties['wdt:P22'];
  delete old.properties['wdt:P25'];
  delete old.properties['wdt:P451'];
  delete old.properties['rezics:characterRival'];
  old.properties[appearanceProperty] = {
    ...old.properties[appearanceProperty]!,
    qualifiers: old.properties[appearanceProperty]!.qualifiers.filter((id) => id !== appearanceAgeProperty),
  };
  expect(
    unavailableConfigurations(old)
      .map((item) => item.id)
      .sort(),
  ).toEqual(['age-at-appearance', 'character-relationship', 'main-character-linkage']);
});

test('directed relationship, age-by-work, role, spoiler, vanished, unreadable and correction stay on the selected slot', async () => {
  const related = characterRelationshipsFixture('relationship');
  const relatedRead = await related.transport.read(`forward:${related.relationshipProperty}`);
  if (!relatedRead.ok || !relatedRead.stream) throw new Error('Expected relationship stream');
  expect(relatedRead.stream.kind).toBe('relationship');
  expect(relatedRead.stream.direction).toBe('forward');
  expect(relatedRead.rows[0]?.summary?.id).toBe(relatedCharacterId);
  expect(relatedRead.unavailable.map((item) => item.id)).not.toContain('character-relationship');
  const correction = associationCorrection(relatedRead.rows[0]!, relatedRead.stream);
  expect(correction).toMatchObject({
    id: characterRelationshipsId,
    slot: { property: related.relationshipProperty, target: relatedCharacterId },
    kind: 'relationship',
  });
  expect(correction?.statement.value).toEqual({ type: 'value', content: relatedCharacterId });

  const ages = characterRelationshipsFixture('age');
  const ageRead = await ages.transport.read();
  if (!ageRead.ok) throw new Error('Expected appearances');
  const amounts = ageRead.rows.map((row) => {
    const qualifier = row.statement?.qualifiers.find((part) => part.property.id === ages.ageProperty);
    return [row.holder, qualifier?.value.type === 'value' ? qualifier.value.content : undefined] as const;
  });
  expect(amounts).toEqual([
    [appearanceWorkA, { amount: '+16', unit: ages.ageUnit }],
    [appearanceWorkB, { amount: '+18', unit: ages.ageUnit }],
  ]);
  expect(ageRead.public.subject.statements[ages.ageProperty]).toBeUndefined();

  const roles = characterRelationshipsFixture('appearances');
  const roleRead = await roles.transport.read();
  if (!roleRead.ok) throw new Error('Expected role appearances');
  expect(roleRead.rows.every((row) => row.statement?.qualifiers.some((part) => part.property.id === 'wdt:P3831'))).toBe(
    true,
  );
  const roleCorrection = associationCorrection(roleRead.rows[0]!, roleRead.stream!);
  expect(roleCorrection?.id).toBe(appearanceWorkA);
  expect(roleCorrection?.returnWork).toBe(appearanceWorkA);
  expect(roleCorrection?.statement.qualifiers.some((part) => part.property.id === 'wdt:P3831')).toBe(true);

  const spoilers = characterRelationshipsFixture('spoiler');
  const spoilerRead = await spoilers.transport.read();
  if (!spoilerRead.ok) throw new Error('Expected spoiler appearance');
  expect(
    spoilerRead.rows[0]?.statement?.qualifiers.some(
      (part) =>
        part.property.id === 'rezics:spoilerLevel' &&
        part.value.type === 'value' &&
        typeof part.value.content === 'object' &&
        part.value.content &&
        'amount' in part.value.content &&
        part.value.content.amount === '+2',
    ),
  ).toBe(true);

  const vanished = characterRelationshipsFixture('vanished');
  const vanishedRead = await vanished.transport.read();
  if (!vanishedRead.ok) throw new Error('Expected vanished endpoint');
  expect(vanishedRead.rows[0]?.summary).toBeNull();
  expect(associationCorrection(vanishedRead.rows[0]!, vanishedRead.stream!)).toBeDefined();

  const unreadable = characterRelationshipsFixture('unreadable');
  const unreadableRead = await unreadable.transport.read();
  if (!unreadableRead.ok) throw new Error('Expected character identity with unreadable stream');
  expect(unreadableRead.public.subject.id).toBe(characterRelationshipsId);
  expect(unreadableRead.independentlyUnreadable?.key).toBe(`inverse:${appearanceProperty}`);
  expect(unreadableRead.rows).toEqual([]);

  const { m } = await import('../src/paraglide/messages.js');
  const { CharacterRelationshipsView } = await import('../src/features/catalogue/character-relationships/view');
  await withHost(async (host, render) => {
    await render(
      h(CharacterRelationshipsView, {
        id: ages.id,
        locale: 'en',
        transport: ages.transport,
        search: ages.search,
        initial: ageRead,
      }),
    );
    expect(host.textContent).toContain('Spring work');
    expect(host.textContent).toContain('Autumn work');
    expect(host.textContent).toContain('+16');
    expect(host.textContent).toContain('+18');
    expect(host.textContent).toContain(m.character_relationships_kind_appearance());
    const spring = [...host.querySelectorAll('[data-slot=list-row]')].find((row) =>
      row.textContent?.includes('Spring work'),
    )!;
    expect(spring.querySelector('[data-appearance-age=true]')?.textContent).toContain('+16');
    expect(spring.textContent).not.toContain('+18');
    const isolate = [...spring.querySelectorAll('button')].find(
      (button) => button.textContent === m.character_relationships_switch(),
    );
    await act(async () => isolate?.click());
    const autumn = [...host.querySelectorAll('[data-slot=list-row]')].find((row) =>
      row.textContent?.includes('Autumn work'),
    )!;
    expect(autumn.querySelector('[data-content-item-slot=preview]')?.hasAttribute('hidden')).toBe(true);
    const relationship = ageRead.streams.find((stream) => stream.key === `forward:${ages.relationshipProperty}`);
    if (!relationship) throw new Error('Expected the outgoing relationship choice');
    const picker = selectTrigger(host);
    await chooseSelect(picker, `${relationship.label.text} · ${m.character_relationships_direction_forward()}`);
    expect(selectValue(picker)).toBe(relationship.key);
    const changedRow = host.querySelector('[data-relationship-row="0"]');
    expect(changedRow?.textContent).toContain('The companion');
    expect(changedRow?.textContent).not.toContain('Spring work');
    const correct = [...(changedRow?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === m.character_relationships_correct(),
    );
    if (!correct) throw new Error('Expected a correction on the new holder');
    await act(async () => correct.click());
    const draft = host.querySelector('section[id$="-draft-1"]');
    expect(draft?.textContent).toContain('The traveler');
    const open = [...draft!.querySelectorAll('button')].find((button) => button.textContent === m.relation_open())!;
    await act(async () => open.click());
    expect(ages.calls.find((call) => call.path.endsWith('/candidates'))).toMatchObject({
      method: 'GET',
      path: `/v1/subjects/${ages.id}/candidates`,
      query: { property: ages.relationshipProperty, target: relatedCharacterId },
    });
    expect(draft?.querySelector('h2')?.textContent).toBe(m.relation_title());
    expect(draft?.getAttribute('aria-label')).toBe(m.rw_relations_draft({ number: '1' }));

    await render(
      h(CharacterRelationshipsView, {
        id: spoilers.id,
        locale: 'en',
        transport: spoilers.transport,
        search: spoilers.search,
        initial: spoilerRead,
      }),
    );
    expect(host.textContent).toContain(m.character_relationships_spoiler_show());

    await render(
      h(CharacterRelationshipsView, {
        id: vanished.id,
        locale: 'en',
        transport: vanished.transport,
        search: vanished.search,
        initial: vanishedRead,
      }),
    );
    expect(host.textContent).toContain(m.character_relationships_vanished());
    expect(
      [...host.querySelectorAll('button')].some((button) => button.textContent === m.character_relationships_correct()),
    ).toBe(true);

    await render(
      h(CharacterRelationshipsView, {
        id: unreadable.id,
        locale: 'en',
        transport: unreadable.transport,
        search: unreadable.search,
        initial: unreadableRead,
      }),
    );
    expect(host.textContent).toContain(
      m.character_relationships_endpoint_unreadable({ stream: unreadableRead.stream!.label.text }),
    );

    await render(
      h(CharacterRelationshipsView, {
        id: related.id,
        locale: 'en',
        transport: related.transport,
        search: related.search,
        initial: relatedRead,
      }),
    );
    expect(host.textContent).toContain(m.character_relationships_kind_relationship());
    expect(host.textContent).toContain('The companion');
    expect(host.textContent).toContain(m.character_relationships_direction_forward());
    expect(
      [...host.querySelectorAll('button')].some((button) => button.textContent === m.character_relationships_correct()),
    ).toBe(true);
  });
});

test('admitted identity stays distinct from the protagonist role, and unsupported or withheld controls stay named', async () => {
  const identity = characterRelationshipsFixture('identity');
  const identityRead = await identity.transport.read(`forward:${identityProperty}`);
  if (!identityRead.ok || !identityRead.stream) throw new Error('Expected identity stream');
  expect(identityRead.stream).toMatchObject({ kind: 'relationship', property: identityProperty, direction: 'forward' });
  expect(identityRead.unavailable.map((item) => item.id)).not.toContain('main-character-linkage');
  expect(identityRead.rows[0]?.statement?.property.id).toBe(identityProperty);
  expect(identityRead.rows[0]?.statement?.qualifiers.some((part) => part.property.id === appearanceRoleProperty)).toBe(
    false,
  );

  const roles = characterRelationshipsFixture('appearances');
  const roleRead = await roles.transport.read();
  if (!roleRead.ok || !roleRead.stream) throw new Error('Expected appearance stream');
  expect(roleRead.stream.kind).toBe('appearance');
  expect(roleRead.stream.property).toBe(appearanceProperty);
  expect(roleRead.rows[0]?.statement?.qualifiers.some((part) => part.property.id === appearanceRoleProperty)).toBe(
    true,
  );
  expect(roleRead.rows[0]?.statement?.property.id).not.toBe(identityProperty);

  const unsupported = characterRelationshipsFixture('unreleased');
  const unsupportedRead = await unsupported.transport.read();
  if (!unsupportedRead.ok) throw new Error('Expected unreleased configuration');
  expect(unsupportedRead.unavailable.map((item) => item.id).sort()).toEqual([
    'age-at-appearance',
    'character-relationship',
    'main-character-linkage',
  ]);

  const withheld = characterRelationshipsFixture('withheld');
  const withheldRead = await withheld.transport.read(`forward:${identityProperty}`);
  if (!withheldRead.ok) throw new Error('Expected withheld identity target');
  expect(withheldRead.rows[0]?.summary).toBeNull();
  expect(associationCorrection(withheldRead.rows[0]!, withheldRead.stream!)).toBeDefined();

  const denied = characterRelationshipsFixture('denied');
  const deniedRead = await denied.transport.read();
  expect(deniedRead).toEqual({ ok: false, reason: 'denied' });

  const { m } = await import('../src/paraglide/messages.js');
  const { CharacterRelationshipsView } = await import('../src/features/catalogue/character-relationships/view');
  await withHost(async (host, render) => {
    await render(
      h(CharacterRelationshipsView, {
        id: identity.id,
        locale: 'en',
        transport: identity.transport,
        search: identity.search,
        initial: identityRead,
      }),
    );
    expect(host.textContent).toContain(m.character_relationships_kind_relationship());
    expect(host.textContent).toContain(m.character_relationships_direction_forward());
    expect(host.textContent).not.toContain(m.character_relationships_main_unreleased());

    await render(
      h(CharacterRelationshipsView, {
        id: unsupported.id,
        locale: 'en',
        transport: unsupported.transport,
        search: unsupported.search,
        initial: unsupportedRead,
      }),
    );
    expect(host.textContent).toContain(m.character_relationships_age_unreleased());
    expect(host.textContent).toContain(m.character_relationships_main_unreleased());
    expect(host.textContent).toContain(m.character_relationships_relation_unreleased());

    await render(
      h(CharacterRelationshipsView, {
        id: withheld.id,
        locale: 'en',
        transport: withheld.transport,
        search: withheld.search,
        initial: withheldRead,
      }),
    );
    expect(host.textContent).toContain(m.character_relationships_vanished());
    expect(host.innerHTML).not.toContain(relatedCharacterId);
    expect(host.textContent).not.toContain('The companion');

    await render(
      h(CharacterRelationshipsView, {
        id: denied.id,
        locale: 'en',
        transport: denied.transport,
        search: denied.search,
        initial: deniedRead,
        signedIn: false,
      }),
    );
    expect(host.textContent).toContain(m.candidate_denied());
    expect(
      [...host.querySelectorAll('button')].some((button) => button.textContent === m.character_relationships_correct()),
    ).toBe(false);
  });
});
