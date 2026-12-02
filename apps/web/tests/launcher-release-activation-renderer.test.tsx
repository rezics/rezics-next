import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act, StrictMode, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  Instance,
  LauncherReleaseActivation,
  OpenSourceReleaseReview,
} from '../../../packages/launcher-contract/src/index';
import type { ReleaseActivation } from '../../launcher/src/renderer/release-activation';

const activation: LauncherReleaseActivation = {
  subjectId: '55eb3baf-52a2-4640-941f-ba89103940e4',
  packageId: 'fixture.fieldnotes',
  releaseId: 'fieldnotes-1.4',
  ticket: `original.${'1'.repeat(43)}`,
};
const wrongVersion = { ...activation, releaseId: 'fieldnotes-1.5' };
const withdrawn = { ...activation, releaseId: 'fieldnotes-1.3', ticket: `withdrawn.${'3'.repeat(43)}` };
const instance: Instance = {
  id: 'game-1',
  kind: 'local',
  name: 'Fieldnotes',
  openSource: { packageId: activation.packageId, releaseId: activation.releaseId, version: '1.4' },
};
const artifact = { platform: 'win32', arch: 'x64', size: 1024, sha256: 'b'.repeat(64) } as const;
const build = { ...artifact, url: 'https://example.test/fieldnotes.exe' };
const review: OpenSourceReleaseReview = {
  revision: 'a'.repeat(64),
  package: { id: activation.packageId, kind: 'native-game', publisher: 'Fixture', title: 'Fieldnotes', summary: '' },
  release: {
    id: activation.releaseId,
    packageId: activation.packageId,
    version: '1.4',
    compatibility: { kind: 'native-game' },
    provenance: { repository: 'https://github.com/fixture/fieldnotes', commit: 'a'.repeat(40), license: 'MIT' },
    artifacts: [build],
    requires: [],
  },
  artifact: build,
};

test('reviews a cold activation, preserves warm state and reopens the confirmed receipt', async () => {
  const window = new Window();
  const domGlobals = {
    window,
    document: window.document,
    navigator: window.navigator,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(
    Object.keys(domGlobals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(domGlobals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let cold = true;
  let installed = false;
  let completeInstall: (() => void) | undefined;
  let receive: ((value: LauncherReleaseActivation) => void) | undefined;
  const resolutions: LauncherReleaseActivation[] = [];
  const confirmations: { request: LauncherReleaseActivation; revision: string }[] = [];
  const receipts: string[] = [];
  const unsupported = async (): Promise<never> => {
    throw new Error('Unexpected ordinary catalogue operation.');
  };
  const api: ComponentProps<typeof ReleaseActivation>['api'] = {
    onReleaseActivation(listener) {
      receive = listener;
      if (cold) {
        cold = false;
        listener(activation);
      }
      return () => {
        receive = undefined;
      };
    },
    async resolveReleaseActivation(value) {
      resolutions.push(value);
      if (value === wrongVersion) throw new Error('This release does not match the Web visit.');
      if (value === withdrawn) throw new Error('This release was withdrawn.');
      return installed ? { kind: 'installed', instance } : { kind: 'review', review };
    },
    async installReleaseActivation(request, revision) {
      confirmations.push({ request, revision });
      await new Promise<void>((resolve) => {
        completeInstall = resolve;
      });
      installed = true;
      return instance;
    },
    async readInstalledOpenSourceRelease(id) {
      receipts.push(id);
      return { status: 'published', installed: { ...instance.openSource!, artifact } };
    },
    reviewOpenSourceRelease: unsupported,
    installOpenSourceRelease: unsupported,
    openOpenSourceCommit: unsupported,
    cancelPackageInstall: unsupported,
    onPackageInstallProgress: () => () => {},
  };

  function button(label: string) {
    return [...window.document.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  }

  async function click(label: string) {
    const target = button(label);
    expect(target, label).toBeDefined();
    await act(async () => target!.click());
  }

  const text = () => window.document.body.textContent;
  try {
    const { ReleaseActivation } = await import('../../launcher/src/renderer/release-activation');
    await act(async () => {
      root.render(
        <StrictMode>
          <input aria-label="Unfinished settings" defaultValue="draft" />
          <ReleaseActivation api={api} onInstalled={() => {}} openGame={() => {}} />
        </StrictMode>,
      );
    });
    const settings = window.document.querySelector('input')!;
    settings.value = 'unsaved';
    expect(text()).toContain('Review game installation');
    expect(text()).toContain('Windows x64');
    expect(text()).toContain(artifact.sha256);
    expect(confirmations).toEqual([]);

    await click('Confirm install');
    expect(confirmations).toEqual([{ request: activation, revision: review.revision }]);
    await act(async () => receive!(wrongVersion));
    expect(text()).toContain('Another release link is ready.');
    expect(resolutions).not.toContain(wrongVersion);
    await act(async () => completeInstall!());
    expect(text()).toContain('Installation receipt');
    expect(text()).toContain(activation.releaseId);
    expect(text()).toContain(artifact.sha256);
    expect(receipts).toContain(instance.id);

    await click('Close');
    expect(text()).toContain('This release does not match the Web visit.');
    expect(button('Confirm install')).toBeUndefined();
    await click('Close');
    await act(async () => receive!(withdrawn));
    expect(text()).toContain('This release was withdrawn.');
    expect(button('Confirm install')).toBeUndefined();
    await click('Close');

    await act(async () => receive!(activation));
    expect(text()).toContain('Installation receipt');
    expect(text()).toContain(activation.releaseId);
    expect(new Set(receipts)).toEqual(new Set([instance.id]));
    expect(confirmations).toHaveLength(1);
    await click('Close');
    expect(window.document.querySelector('input')).toBe(settings);
    expect(settings.value).toBe('unsaved');
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
