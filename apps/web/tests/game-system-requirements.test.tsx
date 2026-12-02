import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import {
  gameRequirementsExample,
  requirementExampleCopy as copy,
} from '../src/features/catalogue/game-requirements/examples';
import {
  gameRequirementsScope,
  readGameRequirementsWindow,
  readGameReleaseRequirements,
} from '../src/features/catalogue/game-requirements/read';
import { subjectHref } from '../src/subject/load-subject';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { GameReleaseRequirements, GameRequirementsEditions } =
  await import('../src/features/catalogue/game-requirements/section');

test('only current exact releases supply requirements and only admitted platform labels supply filters', () => {
  const { definitions, exact, sparse, work, digest, body } = gameRequirementsExample();
  expect(gameRequirementsScope(definitions, 'schema:VideoGame')).toBe('work');
  expect(gameRequirementsScope(definitions, 'wd:Q689445')).toBe('work');
  expect(gameRequirementsScope(definitions, 'wd:Q209163')).toBe('work');
  expect(gameRequirementsScope(definitions, 'schema:SoftwareApplication')).toBeNull();
  expect(readGameReleaseRequirements(work, definitions, 'en')).toEqual([]);
  expect(readGameReleaseRequirements(sparse, definitions, 'en')).toEqual([]);
  const requirements = readGameReleaseRequirements(exact, definitions, 'en');
  expect(requirements.map(({ platform, tiers }) => [platform.label, tiers.length])).toEqual([
    ['Windows', 2],
    ['Linux', 1],
  ]);
  expect(requirements[0]?.tiers[1]?.statements[0]?.rezics.release).toBe(digest);
  expect(requirements[0]?.tiers[1]?.statements[0]?.references[0]?.parts[0]?.value).toEqual({
    type: 'value',
    content: 'https://harbour.example/releases/system-requirements',
  });
  delete exact.related[requirements[0]!.platform.id];
  expect(readGameReleaseRequirements(exact, definitions, 'en').map(({ platform }) => platform.label)).toEqual([
    'Linux',
  ]);

  // The composed work descriptor contains the edition Type but no edition-only requirement fields.
  const workDefinitions = {
    types: definitions.types,
    properties: { 'schema:exampleOfWork': definitions.properties['schema:exampleOfWork']! },
  };
  expect(gameRequirementsScope(workDefinitions, 'schema:VideoGame')).toBe('work');
  expect(gameRequirementsScope(workDefinitions, exact.subject.type)).toBeNull();
  const input = { read: work, definitions: workDefinitions, digest, locale: 'en', status: 200, body };
  const window = readGameRequirementsWindow(input);
  expect(window?.ok && window.editions.map(({ platforms }) => platforms[0]?.label)).toEqual(['Windows', 'Linux']);
  expect(window?.ok && window.next).toBe(body.next);
  const sparseWindow = readGameRequirementsWindow({
    ...input,
    body: { ...body, workReleaseCards: { state: 'unavailable' } },
  });
  expect(sparseWindow?.ok && sparseWindow.editions.map(({ platforms }) => platforms)).toEqual([[], []]);
  expect(readGameRequirementsWindow({ ...input, status: 503 })).toEqual({ ok: false, reason: 'unavailable' });
  const [first, second] = body.links;
  const withheldWindow = readGameRequirementsWindow({
    ...input,
    body: { ...body, links: [{ ...first, summary: null }, second], workReleaseCards: undefined },
  });
  expect(withheldWindow?.ok && withheldWindow.editions.map(({ id }) => id)).toEqual([second?.subject]);
});

test('mounted release and work sections support filtering, sparse evidence and exact links', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const browser = new Window({ url: 'https://site.example/en/subjects/game/harbour-game/requirements' });
  const globals = {
    window: browser,
    document: browser.document,
    HTMLElement: browser.HTMLElement,
    Event: browser.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    const { definitions, digest, exact, sparse, work, body } = gameRequirementsExample();
    const release = (read = exact) => (
      <GameReleaseRequirements read={read} definitions={definitions} digest={digest} locale="en" copy={copy} />
    );
    const filter = async (label: string) => {
      const select = host.querySelector('select')!;
      select.value = [...select.options].find((option) => option.textContent === label)!.value;
      await act(async () => select.dispatchEvent(new Event('change', { bubbles: true })));
    };
    await act(async () => root.render(release()));
    expect(host.textContent).toContain('8 GiB');
    expect(host.textContent).toContain('16 GiB');
    expect(host.querySelector('details:not([open]) a')?.getAttribute('href')).toBe(
      'https://harbour.example/releases/system-requirements',
    );
    await filter('Linux');
    expect(host.textContent).toContain('4 GiB');
    expect(host.textContent).toContain('20 GB');
    expect(host.textContent).not.toContain('16 GiB');
    await act(async () => root.render(release(sparse)));
    expect(host.textContent).toContain(copy.emptyRelease);
    expect(host.querySelector('select')).toBeNull();

    const window = readGameRequirementsWindow({ read: work, definitions, digest, locale: 'en', status: 200, body });
    if (!window?.ok) throw new Error('Expected an admitted edition window');
    await act(async () =>
      root.render(
        <GameRequirementsEditions
          editions={window.editions}
          locale="en"
          copy={copy}
          releaseHref={(edition) => `${subjectHref(edition, 'en').href}/requirements?context=fixture`}
        />,
      ),
    );
    await filter('Linux');
    const links = [...host.querySelectorAll('a')];
    expect(links.map((anchor) => anchor.textContent)).toEqual(['Harbour standalone release']);
    expect(links[0]?.getAttribute('href')).toContain(
      `/${sparse.subject.id}/harbour-standalone-release/requirements?context=fixture`,
    );
  } finally {
    await act(async () => root.unmount());
    host.remove();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await browser.happyDOM.close();
  }
});
