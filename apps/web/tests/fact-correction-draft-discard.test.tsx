import { chooseSelect, selectTrigger, selectValue } from './support/select';
import { expect, mock, test } from 'bun:test';
import { act, createElement as h, type ReactNode } from 'react';
import type { CandidateViewerActions } from '../src/subject/candidate-contract';
import { stageFact, type FactCommand, type FactDraft, type FactResult } from '../src/features/catalogue/subject-facts';

mock.module('cloudflare:workers', () => ({ env: {} }));

test('Generic, Manga, Game and People discard retains siblings, withdrawn holders and exact command locks', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.invalid/en' });
  const keys =
    'window document navigator HTMLElement HTMLInputElement HTMLSelectElement Element Node DocumentFragment MutationObserver ResizeObserver getComputedStyle requestAnimationFrame cancelAnimationFrame IS_REACT_ACT_ENVIRONMENT'.split(
      ' ',
    );
  const saved = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of keys) {
    const value = key === 'IS_REACT_ACT_ENVIRONMENT' ? true : window[key];
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: typeof value === 'function' && key[0] === key[0]!.toLowerCase() ? value.bind(window) : value,
    });
  }
  const { createRoot } = await import('react-dom/client');
  const { SubjectFacts, FactField } = await import('../src/features/catalogue/subject-facts-view');
  const { MangaCorrections } = await import('../src/features/catalogue/manga-profile-corrections');
  const { mangaFixture, mangaVolumeId } = await import('../src/kernel/fake/catalogue-manga-profile');
  const { readMangaProfile } = await import('../src/features/catalogue/manga-profile');
  const { shortenIdentifier } = await import('@rezics/ui/short-identifier');
  const { setLocale } = await import('../src/paraglide/runtime.js');
  const { m } = await import('../src/paraglide/messages.js');
  setLocale('en', { reload: false });
  const host = window.document.createElement('main') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const render = (node: ReactNode) => act(async () => root.render(node));
  const click = (node: HTMLElement) => act(async () => node.click());
  const button = (scope: ParentNode, text: string) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => !node.hidden && node.textContent?.trim() === text,
    )!;
  const enter = (row: HTMLElement, value: string) =>
    act(async () => {
      const input = row.matches('input')
        ? (row as HTMLInputElement)
        : row.querySelector<HTMLInputElement>('input:not([aria-hidden])')!;
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  const field = (property: string) =>
    [...host.querySelectorAll<HTMLElement>('section[aria-label]')].find(
      (node) => node.getAttribute('aria-label') === property,
    )!;
  const values = (scope: HTMLElement) =>
    [...scope.querySelectorAll<HTMLInputElement>('input')].map((input) => input.value);
  const scalarDelivery = (row: HTMLElement) => {
    const input = row.querySelector('input:not([aria-hidden])')!;
    const props = Reflect.get(
      input,
      Object.keys(input).find((key) => key.startsWith('__reactProps$'))!,
    );
    return () => props.onChange({ target: { value: '+999' } });
  };
  try {
    for (const manga of [false, true]) {
      const ready = await readMangaProfile(mangaFixture().client, mangaVolumeId);
      if (!ready.ok || !ready.public) throw new Error('Expected Manga fixture');
      const actions: CandidateViewerActions = {
        subject: { state: 'available', actions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }] },
        context: { state: 'available', actions: [{ action: 'statement:propose', operations: ['subject.propose'] }] },
      };
      const read = { ...ready, public: ready.public, source: null, actions };
      const property = 'schema:numberOfPages';
      const source = read.public.subject.statements[property]![0]!;
      const second = { ...structuredClone(source), id: crypto.randomUUID() };
      read.public.subject.statements[property]!.push(second);
      read.release.properties[property]!.multivalued = true;
      const properties = manga
        ? [property, 'schema:isbn']
        : [property, ...Array.from({ length: 12 }, (_, i) => `test:field${i}`)];
      for (const id of properties) {
        read.release.properties[id] ??= structuredClone(read.release.properties['schema:isbn']!);
        read.release.properties[id]!.labels = { en: id };
      }
      if (!manga) read.release.types[read.public.subject.type]!.properties = properties;
      let requests = 0;
      const commands: FactCommand[] = [];
      let resolve!: (result: FactResult) => void;
      const facts = {
        read: async () => read,
        propose: (command: FactCommand) => {
          commands.push(command);
          requests++;
          return new Promise<FactResult>((yes) => {
            resolve = yes;
          });
        },
      };
      const review = () => {
        throw new Error('Discard must not open review');
      };
      const node = manga
        ? h(MangaCorrections, {
            read,
            locale: 'en',
            disabled: false,
            reload: async () => {},
            ports: { facts, review, relations: null, authored: null },
          })
        : h(SubjectFacts, { initial: read, locale: 'en', transport: facts, review });
      await render(h('div', { key: String(manga) }, node));
      const row = field(property);
      const peers = [source.id, second.id];
      const cue = (id: string) => '+192 · ' + shortenIdentifier(id, peers);
      await chooseSelect(selectTrigger(row), cue(source.id));
      await click(button(row, 'Edit this field'));
      await enter(row, '+240');
      const discardedScalar = scalarDelivery(row);
      if (manga) await click(button(field(properties[1]!), 'Edit this field'));
      else {
        for (const id of properties.slice(1)) {
          const name = id === properties[12] ? m.facts_other_fields() : m.facts_add_field();
          const picker = [...host.querySelectorAll<HTMLElement>('summary')].find(
            (el) => el.textContent?.trim() === name,
          )!;
          await click(picker);
          await click(button(picker.closest('details')!, id));
        }
      }
      await enter(field(properties[1]!), 'private-sibling');
      await click(field(properties[1]!).querySelector<HTMLElement>('[data-slot="checkbox"]')!);
      const sibling = values(field(properties[1]!));
      const entered = values(row);
      const action = `Remove draft for ${property}`;
      if (!manga) expect(button(field(properties[12]!), 'Edit this field').disabled).toBe(true);
      await click(button(row, action));
      expect(window.document.activeElement?.textContent).toBe('Cancel');
      await click(button(row, 'Cancel'));
      expect(values(row)).toEqual(entered);
      expect(window.document.activeElement).toBe(button(row, action));
      await click(button(row, action));
      await act(async () =>
        button(row, 'Cancel').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      );
      expect(button(row, 'Cancel')).toBeUndefined();
      expect(values(row)).toEqual(entered);
      await click(button(row, action));
      await click(button(row, action));
      expect(selectValue(selectTrigger(row))).toBe(source.id);
      expect(window.document.activeElement).toBe(selectTrigger(row));
      expect(values(field(properties[1]!))).toEqual(sibling);
      expect(requests).toBe(0);
      if (!manga) expect(button(field(properties[12]!), 'Edit this field').disabled).toBe(false);
      await chooseSelect(selectTrigger(row), cue(second.id));
      expect(selectValue(selectTrigger(row))).toBe(second.id);
      await click(button(row, 'Edit this field'));
      expect(row.querySelector('[data-fact-holder]')?.textContent).toContain(cue(second.id));
      await enter(row, '+241');
      const restaged = values(row);
      await act(async () => discardedScalar());
      expect(values(row)).toEqual(restaged);
      expect(row.querySelector('[data-fact-holder]')?.textContent).toContain(cue(second.id));
      const beforeCitation = scalarDelivery(row);
      const citation = row.querySelector<HTMLInputElement>('input[aria-label="Value"]')!;
      await enter(citation, 'https://example.org/private-citation');
      await act(async () => beforeCitation());
      expect(citation.value).toBe('https://example.org/private-citation');
      expect(row.querySelector<HTMLInputElement>('input:not([aria-hidden])')!.value).toBe('+241');
      await enter(row, '+242');
      expect(citation.value).toBe('https://example.org/private-citation');
      const beforeSeal = scalarDelivery(row);
      const privateValues = values(row);
      await click(button(row, action));
      await act(async () =>
        host.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })),
      );
      expect(button(row, action).disabled).toBe(true);
      const original = commands[0]!;
      const exact = structuredClone(original);
      const expected = stageFact(read, property, second.id)!.statement;
      expected.value = { type: 'value', content: { amount: '+242', unit: '1' } };
      expected.references[0]!.parts[0]!.value = { type: 'value', content: 'https://example.org/private-citation' };
      expect(original.statement).toEqual(expected);
      await act(async () => {
        beforeSeal();
        scalarDelivery(row)();
      });
      expect(values(row)).toEqual(privateValues);
      await act(async () => resolve({ ok: false, reason: 'uncertain' }));
      await act(async () => {
        beforeSeal();
        scalarDelivery(row)();
      });
      expect(values(row)).toEqual(privateValues);
      expect(button(row, action).disabled).toBe(true);
      expect(values(field(properties[1]!))).toEqual(sibling);
      expect(field(properties[1]!).querySelector('[data-slot="checkbox"]')!.getAttribute('aria-checked')).toBe('false');
      await act(async () =>
        host.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })),
      );
      expect(commands).toHaveLength(2);
      expect(commands[1]).toBe(original);
      expect(commands[1]).toEqual(exact);
      await act(async () => resolve({ ok: false, reason: 'uncertain' }));
    }
    const { gameProfileFixture } = await import('../src/kernel/fake/catalogue-game-profile');
    const { peopleProfileFixture } = await import('../src/kernel/fake/catalogue-people-profile');
    const { peopleProfiles } = await import('../src/features/catalogue/people-profile');
    const { CatalogueCurrentReading } = await import('../src/features/catalogue/editor-lifetime');
    const callback = (node: HTMLElement) =>
      Reflect.get(
        node,
        Object.keys(node).find((key) => key.startsWith('__reactProps$'))!,
      ).onClick as () => void;
    for (const people of [false, true]) {
      const fixture = people ? peopleProfileFixture('ready', 'en', 'person') : gameProfileFixture();
      const publicRead = 'current' in fixture ? fixture.current : fixture.publicRead;
      const read = {
        ok: true as const,
        public: structuredClone(publicRead),
        release: structuredClone(fixture.release),
        source: null,
      };
      const property = 'schema:url';
      const sibling = 'schema:inLanguage';
      read.public.subject.statements = {};
      read.release.types[read.public.subject.type]!.properties = [property, sibling];
      for (const id of [property, sibling]) read.release.properties[id]!.labels = { en: id };
      const withdrawn = structuredClone(read);
      delete withdrawn.release.properties[property];
      withdrawn.release.types[read.public.subject.type]!.properties = [sibling];
      let next = read;
      let revision = 0;
      const commands: FactCommand[] = [];
      const facts = {
        read: async () => next,
        propose: async (command: FactCommand): Promise<FactResult> => {
          commands.push(command);
          return { ok: false, reason: 'uncertain' };
        },
      };
      const show = (key: string) =>
        render(
          h(
            CatalogueCurrentReading,
            { visible: true, ready: true, revision: String(revision) },
            h(SubjectFacts, {
              key,
              initial: read,
              locale: 'en',
              transport: facts,
              review: () => {
                throw new Error('No retired public review');
              },
              ...(people
                ? {
                    profile: {
                      title: 'People',
                      intro: '',
                      empty: '',
                      path: 'people',
                      properties: (current: typeof read) =>
                        peopleProfiles(current.release, 'en').find((item) => item.id === current.public.subject.type)
                          ?.fields ?? [],
                    },
                  }
                : {}),
            }),
          ),
        );
      const reload = async (value: typeof read) => {
        next = value;
        await click(button(host, m.correction_reload()));
      };
      const submit = () =>
        act(async () =>
          host.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })),
        );
      for (const locked of [false, true]) {
        await show(`${people}/${locked}`);
        await click(button(field(property), 'Edit this field'));
        await enter(field(property), 'https://example.org/private');
        await click(button(field(sibling), 'Edit this field'));
        await enter(field(sibling), 'ja');
        const include = field(sibling).querySelector<HTMLElement>('[data-slot="checkbox"]')!;
        await click(include);
        const siblingValues = values(field(sibling));
        if (locked) await submit();
        const original = commands.at(-1);
        const exact = original && structuredClone(original);
        await reload(withdrawn);
        const recovery = field(property);
        const action = `Remove draft for ${property}`;
        expect(recovery.querySelector('pre')!.textContent).toContain('https://example.org/private');
        expect(recovery.querySelector('a, input, [role="combobox"]')).toBeNull();
        await submit();
        expect(commands.length).toBe(locked ? 1 : 0);
        if (locked) {
          expect(button(recovery, action).disabled).toBe(true);
          await act(async () => callback(button(recovery, action))());
          expect(button(recovery, 'Cancel')).toBeUndefined();
          await reload(read);
          await submit();
          expect(commands.at(-1)).toBe(original);
          expect(commands.at(-1)).toEqual(exact);
          continue;
        }
        await click(button(recovery, action));
        expect(window.document.activeElement).toBe(button(recovery, 'Cancel'));
        await act(async () =>
          button(recovery, 'Cancel').dispatchEvent(
            new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
          ),
        );
        expect(window.document.activeElement).toBe(button(recovery, action));
        await click(button(recovery, action));
        const oldConfirm = callback(button(recovery, action));
        const oldCancel = callback(button(recovery, 'Cancel'));
        revision++;
        await show(`${people}/${locked}`);
        const focus = window.document.activeElement;
        await act(async () => {
          oldConfirm();
          oldCancel();
        });
        expect(window.document.activeElement).toBe(focus);
        expect(button(recovery, 'Cancel')).toBeUndefined();
        await reload(read);
        expect(values(field(property))).toContain('https://example.org/private');
        expect(values(field(sibling))).toEqual(siblingValues);
        expect(field(sibling).querySelector('[data-slot="checkbox"]')!.getAttribute('aria-checked')).toBe('false');
        await reload(withdrawn);
        await click(button(field(property), action));
        await click(button(field(property), action));
        expect(field(property)).toBeUndefined();
        expect(values(field(sibling))).toEqual(siblingValues);
        expect(window.document.activeElement?.closest('fieldset')?.disabled).toBe(false);
        expect(commands).toEqual([]);
      }
    }
    const ready = await readMangaProfile(mangaFixture().client, mangaVolumeId);
    if (!ready.ok || !ready.public) throw new Error('Expected fixture');
    const read = { ...ready, public: ready.public, source: null };
    const property = 'schema:isbn';
    const draft = stageFact(read, property, read.public.subject.statements[property]![0]!.id)!;
    let removed = 0;
    const noop = () => {};
    const common = {
      property,
      read,
      locale: 'en',
      canStage: true,
      href: '/',
      onStage: noop,
      onChange: noop,
      onReview: noop,
      onDiscard: () => {
        removed++;
      },
    };
    const show = (draft: FactDraft, busy = false) => render(h(FactField, { ...common, draft, busy }));
    await show(draft);
    const action = `Remove draft for ${read.release.properties[property]!.labels.en}`;
    await click(button(host, action));
    await show({ ...draft });
    expect(button(host, 'Cancel')).toBeUndefined();
    for (const locked of [
      {
        ...draft,
        command: { id: mangaVolumeId, key: 'sealed', statement: draft.statement },
        result: { ok: false as const, reason: 'stale' as const },
      },
      ...(['uncertain', 'unavailable'] as const).map((reason) => ({
        ...draft,
        result: { ok: false as const, reason },
      })),
    ]) {
      await show(locked);
      expect(button(host, action).disabled).toBe(true);
    }
    await show(draft, true);
    expect(button(host, action).disabled).toBe(true);
    expect(removed).toBe(0);
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.abort();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
