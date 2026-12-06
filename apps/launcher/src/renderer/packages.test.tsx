import { expect, mock, test } from 'bun:test';
import type { CatalogPackage, Page } from '@rezics/launcher-contract';
import { Window } from 'happy-dom';
import { act, type ComponentProps } from 'react';

test('a pending catalogue continuation retains the visible page and a failure retires its cursor', async () => {
  const window = new Window();
  const globals = {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const { createRoot } = await import('react-dom/client');
  const { OpenSourceGames } = await import('./packages');
  const root = createRoot(window.document.body as unknown as HTMLElement);
  try {
    const first: CatalogPackage = {
      id: 'harbor',
      kind: 'native-game',
      title: 'Harbor',
      publisher: 'Fixture publisher',
      summary: '',
    };
    const failed = Promise.withResolvers<Page<CatalogPackage>>();
    const listPackages = mock<ComponentProps<typeof OpenSourceGames>['api']['listPackages']>(
      async (_kind, _query, cursor) => (cursor ? failed.promise : { items: [first], nextCursor: 'second-page' }),
    );
    const unexpected = (): never => {
      throw new Error('Unexpected catalogue operation');
    };
    const api: ComponentProps<typeof OpenSourceGames>['api'] = {
      listPackages,
      listReleases: unexpected,
      readInstalledOpenSourceRelease: unexpected,
      reviewOpenSourceRelease: unexpected,
      installOpenSourceRelease: unexpected,
      openOpenSourceCommit: unexpected,
      cancelPackageInstall: unexpected,
      onPackageInstallProgress: unexpected,
    };
    const button = (label: string) =>
      [...window.document.querySelectorAll('button')].find((node) => node.textContent === label);
    await act(async () => root.render(<OpenSourceGames api={api} instances={[]} onInstall={unexpected} />));
    expect(window.document.body.textContent).toContain('Harbor');
    await act(async () => button('Next page')?.click());
    expect(listPackages).toHaveBeenLastCalledWith('native-game', '', 'second-page');
    expect(window.document.body.textContent).toContain('Harbor');
    expect(window.document.querySelector('ul[aria-busy="true"]')).not.toBeNull();
    expect(button('Next page')?.disabled).toBe(true);
    await act(async () => failed.reject(new Error('Catalogue unavailable')));

    expect(window.document.body.textContent).toContain('Catalogue unavailable');
    expect(window.document.body.textContent).not.toContain('Harbor');
    expect(button('Next page')?.disabled).toBe(true);
    await act(async () => button('Previous page')?.click());
    expect(window.document.body.textContent).toContain('Harbor');
  } finally {
    await act(async () => root.unmount());
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});
