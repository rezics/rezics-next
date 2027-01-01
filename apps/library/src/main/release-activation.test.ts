import { readFileSync } from 'node:fs';
import {
  launcherBuildPin,
  launcherReleaseActivationHref,
  launcherReleaseActivationScheme,
  type LauncherReleaseActivation,
  type LibraryActivation,
  libraryCopiesHref,
} from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import {
  createReleaseActivationInbox,
  releaseActivationArgument,
  secondInstanceReleaseActivation,
} from './release-activation';

const activation: LauncherReleaseActivation = {
  subjectId: '3c4d9380-d6c5-48e9-8bb7-eb763055baee',
  packageId: 'studio.fixture',
  releaseId: '1.2.3+build',
  ticket: `signed_fixture.${'a'.repeat(43)}`,
};

function activationLink(): string {
  const link = launcherReleaseActivationHref(activation);
  if (!link) throw new Error('The activation fixture could not produce a link.');
  return link;
}

test('cold process arguments and warm single-instance data resolve the same exact release', () => {
  const link = activationLink();
  const cold = releaseActivationArgument(['REZICS Library.exe', '--', link, '--original-process-start-time=1']);
  expect(cold).toEqual({ link, activation });
  expect(secondInstanceReleaseActivation({ releaseActivation: cold?.link })).toEqual(activation);

  expect(releaseActivationArgument(['REZICS Library.exe', link, link])).toBeUndefined();
  expect(
    releaseActivationArgument(['REZICS Library.exe', link, `${launcherReleaseActivationScheme}:bad`]),
  ).toBeUndefined();
  expect(releaseActivationArgument(['REZICS Library.exe', 'rezics-library://app/'])).toBeUndefined();
  expect(secondInstanceReleaseActivation({ releaseActivation: activation })).toBeUndefined();
  expect(secondInstanceReleaseActivation({ releaseActivation: `${link}#override` })).toBeUndefined();
});

test('a copied build selection survives both launch paths without accepting a second target', () => {
  const artifact = { platform: 'win32', arch: 'arm64', size: 123, sha256: 'f'.repeat(64) } as const;
  const payload = { size: 45, sha256: '9'.repeat(64) };
  const build = launcherBuildPin({ ...artifact, payload });
  expect(build).not.toBe(launcherBuildPin(artifact));
  expect(build).not.toBe(launcherBuildPin({ ...artifact, payload: { ...payload, sha256: '8'.repeat(64) } }));
  const pinned = { ...activation, build };
  const link = launcherReleaseActivationHref(pinned)!;
  expect(releaseActivationArgument([link])?.activation).toEqual(pinned);
  expect(secondInstanceReleaseActivation({ releaseActivation: link })).toEqual(pinned);
  expect(releaseActivationArgument([link + '&build=' + build])).toBeUndefined();
});

test('the renderer receives a held cold activation and subsequent warm activation once acknowledged', () => {
  const inbox = createReleaseActivationInbox();
  const deliveries: [number, LibraryActivation][] = [];
  const capture = (id: number, target: LibraryActivation) => deliveries.push([id, target]);
  inbox.offer(activation);
  expect(deliveries).toEqual([]);
  inbox.connect(capture);
  expect(deliveries).toEqual([[1, activation]]);
  inbox.acknowledge(1);

  const warm = { ...activation, releaseId: '2.0.0' };
  inbox.offer(warm);
  expect(deliveries).toEqual([
    [1, activation],
    [2, warm],
  ]);
  inbox.acknowledge(2);
  inbox.disconnect();
  inbox.connect(capture);
  expect(deliveries).toHaveLength(2);
});

test('a late acknowledgement cannot retire the newer activation during a renderer reload', () => {
  const inbox = createReleaseActivationInbox();
  const deliveries: [number, LibraryActivation][] = [];
  const capture = (id: number, target: LibraryActivation) => deliveries.push([id, target]);
  inbox.connect(capture);
  inbox.offer(activation);
  inbox.disconnect();
  const warm = { ...activation, releaseId: '2.0.0' };
  inbox.offer(warm);
  inbox.acknowledge(1);
  inbox.connect(capture);
  expect(deliveries).toEqual([
    [1, activation],
    [2, warm],
  ]);
});

test('the Windows installer registers the external scheme used by the desktop parser', () => {
  const nsis = readFileSync(new URL('../../scripts/windows-installer.nsh', import.meta.url), 'utf8');
  expect(nsis).toContain(`!define RELEASE_ACTIVATION_SCHEME "${launcherReleaseActivationScheme}"`);
});

test('copy links select a catalogue identity without a release request', () => {
  const link = libraryCopiesHref(activation.subjectId)!;
  const copies = { kind: 'copies', subjectId: activation.subjectId };
  expect(releaseActivationArgument([link])).toEqual({ link, activation: copies });
  expect(secondInstanceReleaseActivation({ releaseActivation: link })).toEqual(copies);
  expect(releaseActivationArgument([link + '?launch=1'])).toBeUndefined();
  expect(releaseActivationArgument([link, activationLink()])).toBeUndefined();
});
