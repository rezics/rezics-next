import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, readlink, realpath, rm, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { developmentProfileName } from '../src/development-profile';
import { pinMenuId } from '../src/public-subject-pin';
import { isBookChapterCheckpoint } from '../src/protocol';
import type { WorkspacePin, WorkspaceState } from '../src/workspace-restore';

type Chapter = { path: string; text: string };
type ChapterFixture = { cold: Chapter; warm: Chapter; refusalText?: string };

const desktopRoot = resolve(import.meta.dirname, '..');
const bookChapters = chapterFixture(process.env.REZICS_DESKTOP_ACCEPT_BOOK_CHAPTERS);
const fixture = [
  { id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01', title: 'Kokoro', frenchTitle: 'Le Pauvre Cœur des hommes' },
  { id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03', title: 'The Tale of the Bamboo Cutter' },
] as const;
const [coldId = fixture[0].id, warmId = fixture[1].id] = process.argv.slice(2);
const coldTitle = process.env.REZICS_DESKTOP_COLD_TITLE ?? (coldId === fixture[0].id ? fixture[0].title : undefined);
const warmTitle = process.env.REZICS_DESKTOP_WARM_TITLE ?? (warmId === fixture[1].id ? fixture[1].title : undefined);
const pinTitle =
  process.env.REZICS_DESKTOP_PIN_TITLE ?? (coldId === fixture[0].id ? fixture[0].frenchTitle : undefined);
const coldPin = { id: coldId, locale: 'fr' };
const warmPin = { id: warmId, locale: 'en' };
const acceptPinWithdrawal = process.env.REZICS_DESKTOP_ACCEPT_PIN_WITHDRAWAL === '1';
assert.equal(process.platform, 'linux', 'This acceptance launches a Linux package through GIO.');
assert.ok(process.env.DISPLAY || process.env.WAYLAND_DISPLAY, 'A Linux graphical session is required.');
if (!bookChapters)
  assert.ok(
    coldId !== warmId && [coldId, warmId].every((id) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(id)),
    'Supply two distinct Subject IDs.',
  );

const unpacked = process.arch === 'x64' ? 'linux-unpacked' : 'linux-' + process.arch + '-unpacked';
const binary = await realpath(resolve(desktopRoot, '.temp/installers-dev', unpacked, 'rezics-desktop'));
await access(resolve(binary, '../resources/app.asar'));
const stagedOrigins = await readFile(resolve(desktopRoot, '.temp/app/origins.json'), 'utf8').catch(
  (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  },
);
const bakedOrigins = stagedOrigins
  ? (JSON.parse(stagedOrigins) as { webOrigin: string; authOrigin: string })
  : undefined;
const webOrigin = process.env.REZICS_DESKTOP_WEB_ORIGIN ?? bakedOrigins?.webOrigin ?? 'http://127.0.0.1:3000';
const authOrigin = process.env.REZICS_DESKTOP_AUTH_ORIGIN ?? bakedOrigins?.authOrigin ?? 'http://127.0.0.1:4200';
assert.match(webOrigin, /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/u);
await until('The packaged Web origin did not accept a local connection', () => reachable(new URL(webOrigin)));

const profile = await mkdtemp(join(desktopRoot, '.temp/accept-linux-'));
const childConfig = join(profile, 'config');
await mkdir(childConfig, { mode: 0o700 });
const userData = join(childConfig, developmentProfileName(webOrigin, authOrigin));
const env = {
  ...process.env,
  PATH: dirname(binary) + ':' + (process.env.PATH ?? '/usr/bin:/bin'),
  XDG_CONFIG_HOME: childConfig,
  XDG_DATA_HOME: profile,
};
const logPath = join(profile, 'launch.log');
const log = openSync(logPath, 'a', 0o600);

let inspector: WebSocket | undefined;
let pid: number | undefined;
let requestId = 0;
let externalRequests = 0;
const external = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch() {
    externalRequests++;
    return new Response('Desktop navigation canary');
  },
});
try {
  if (bookChapters) await acceptChapters(bookChapters);
  else await acceptSubjects();
} catch (error) {
  const lines = (await readFile(logPath, 'utf8')).split('\n');
  for (const line of lines.filter((line) =>
    /sandbox|Unable to open X display|could not start\.|gtk initialization/iu.test(line),
  ))
    console.error(line);
  throw error;
} finally {
  external.stop(true);
  await stop().catch(() => {});
  const lock = await readlink(join(userData, 'SingletonLock')).catch(() => '');
  const lockPid = Number(/-(\d+)$/u.exec(lock)?.[1]);
  if (lockPid && (await realpath('/proc/' + lockPid + '/exe').catch(() => '')) === binary) {
    await until(
      'The acceptance instance did not exit',
      async () => {
        if (!(await running(lockPid))) return true;
        try {
          process.kill(lockPid, 'SIGTERM');
        } catch {}
        return false;
      },
      4_000,
    ).catch(() => {});
  }
  closeSync(log);
  await rm(profile, { recursive: true, force: true });
}

async function acceptSubjects(): Promise<void> {
  await launchPackaged(link(coldId, coldPin.locale));
  const cold = await observeSubject(coldId, pinTitle, coldPin.locale);
  console.log('Cold GIO activation rendered ' + coldId + '.');
  await pinCurrentSubject(coldPin);

  await evaluate(
    "void require('electron').app.on('second-instance', () => { globalThis.deliveries = (globalThis.deliveries ?? 0) + 1; })",
  );
  const activation = await desktopEntry('activation');
  launch(activation, webOrigin + '/en/subjects/' + warmId);
  await until('Existing instance did not receive the warm activation', () => deliveryCount(1));
  const warm = await observeSubject(warmId, warmTitle);
  assert.equal(warm.id, cold.id, 'Warm activation replaced the Web view.');
  console.log('Warm GIO activation of a Web URL rendered ' + warmId + ' in the existing view.');

  await evaluate(
    "void require('electron').webContents.fromId(" +
      warm.id +
      ").on('did-start-navigation', (details) => { if (details.isMainFrame) globalThis.navigations = (globalThis.navigations ?? 0) + 1; })",
  );
  launch(activation, 'rezics-desktop://open/en/subjects/malformed');
  await until('Existing instance did not receive the malformed activation', () => deliveryCount(2));
  await Bun.sleep(250);
  assert.equal(await evaluate("require('electron').webContents.fromId(" + warm.id + ').getURL()'), warm.url);
  assert.equal(await evaluate('globalThis.navigations ?? 0'), 0, 'Malformed link initiated navigation.');
  assert.equal(await evaluate("require('electron').BrowserWindow.getAllWindows().length"), 1);
  console.log('Malformed GIO activation left the window and route unchanged.');

  const popup = 'window.open(' + JSON.stringify(external.url.href + 'popup') + ', "_blank") === null';
  assert.equal(
    await evaluate(websiteAction(warm.id, popup), 'test external popups', true),
    true,
    'External popup was opened.',
  );
  const redirect = 'void (window.location.href = ' + JSON.stringify(external.url.href + 'navigate') + ')';
  await evaluate(websiteAction(warm.id, redirect), 'test external top-level navigation', true);
  await Bun.sleep(350);
  assert.equal((await observeSubject(warmId, warmTitle)).url, warm.url, 'External navigation changed the route.');
  assert.equal(await evaluate("require('electron').BrowserWindow.getAllWindows().length"), 1);
  assert.equal(externalRequests, 0, 'External navigation reached the canary.');
  console.log('External top-level navigation and popups stayed outside the native window and reached no canary.');

  const internalLink = `(() => {
    const link = document.createElement('a');
    link.href = ${JSON.stringify(`${webOrigin}/en/subjects/${coldId}`)};
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open acceptance Subject';
    link.id = 'desktop-acceptance-subject';
    document.body.prepend(link);
    link.focus();
    return document.activeElement === link;
  })()`;
  assert.equal(
    await evaluate(websiteAction(warm.id, internalLink), 'focus the first-party new-window link', true),
    true,
  );
  await evaluate(
    `(async () => {
      const view = require('electron').webContents.fromId(${warm.id});
      view.focus();
      view.debugger.attach('1.3');
      try {
        for (const type of ['keyDown', 'keyUp']) {
          await view.debugger.sendCommand('Input.dispatchKeyEvent', {
            type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
          });
        }
      } finally {
        view.debugger.detach();
      }
    })()`,
    'open a first-party new-window link',
    true,
  );
  const child = await observeSubject(coldId, coldTitle);
  assert.notEqual(child.id, warm.id, 'The first-party link replaced the active Web view.');
  assert.equal((await observeSubject(warmId, warmTitle)).url, warm.url);
  const childPin = { id: coldId, locale: 'en' };
  await pinCurrentSubject(childPin, child.id);
  assert.equal(await evaluate(`Boolean(${pinnedSubjectItem(warmPin)})`), false, 'The popup pinned the main window.');
  await clickMenuItem(`${pinnedSubjectItem(childPin)}.submenu.items.find(item => item.label === 'Remove Pin')`);
  await evaluate(websiteAction(warm.id, "document.getElementById('desktop-acceptance-subject').remove()"));
  await evaluate(
    `require('electron').BrowserWindow.fromWebContents(require('electron').webContents.fromId(${child.id})).close()`,
  );
  await until(
    'The first-party window did not close',
    async () => (await evaluate<number>("require('electron').BrowserWindow.getAllWindows().length")) === 1,
  );
  console.log('A first-party link opened an isolated Web window and preserved the active route.');

  // A cancelled dialog must release this window for the next transfer.
  for (const [mediaType, filename] of [
    ['application/json', 'rezics-study-cards.json'],
    ['application/ld+json', 'collection-acceptance.jsonld'],
  ] as const) {
    assert.deepEqual(
      await observeDownload(warm.id, mediaType, filename),
      { prevented: false, defaultPath: filename, path: '', state: 'cancelled' },
      'The export did not reach native Save options without a preset destination.',
    );
  }
  const rejectedDownload = await observeDownload(warm.id, 'text/html', 'unselected.html');
  assert.equal(rejectedDownload.prevented, true, 'An unrelated download was admitted.');
  console.log('Cancelling a Study export allowed a Collection export. An unrelated download was refused.');
  await pinCurrentSubject(warmPin);

  const size = { width: 910, height: 670 };
  assert.notDeepEqual(await windowSize(), size, 'The clean profile already has the requested acceptance size.');
  await evaluate(
    "require('electron').BrowserWindow.getAllWindows()[0].setSize(" + size.width + ', ' + size.height + ')',
  );
  await until('Window did not resize to the acceptance dimensions', async () => {
    const actual = await windowSize();
    return actual.width === size.width && actual.height === size.height;
  });
  await stop();
  const saved = await savedWorkspace();
  assert.equal(saved.subject?.id, warmId, 'Wrong Subject in the persisted checkpoint.');
  assert.deepEqual(saved.pins, [coldPin, warmPin], 'A persisted pin must contain only its Subject ID and locale.');

  await launchPackaged();
  await observeSubject(warmId, warmTitle);
  assert.deepEqual(await windowSize(), size, 'The restored window dimensions differ from the saved dimensions.');
  assert.equal(externalRequests, 0, 'External navigation reached the canary after the denial check.');
  console.log('GIO restart restored ' + warmId + ' and ' + size.width + '×' + size.height + ' window dimensions.');

  await openPinnedSubject(coldPin);
  const reopened = await observeSubject(coldId, pinTitle, coldPin.locale);
  assert.equal(reopened.url, cold.url, 'The saved pin reopened a different canonical address.');
  assert.deepEqual(reopened.headings, cold.headings, 'The reopened Subject headings differ from the original.');
  console.log('The native menu reopened the exact ' + coldPin.locale + ' pin after restart: ' + coldId + '.');
  await openPinnedSubject(warmPin);
  await observeSubject(warmId, warmTitle);

  const shell = await evaluate<number>("require('electron').BrowserWindow.getAllWindows()[0].webContents.id");
  await clickMenuItem(fileMenuItem('Open REZICS Link…'));
  await until('The local link form did not appear', () =>
    evaluate<boolean>(websiteAction(shell, "document.querySelector('#link-entry').hidden === false")),
  );
  await submitLinkEntry(shell, 'file:///unselected.jsonld');
  await until('The link form did not refuse a file URL', () =>
    evaluate<boolean>(websiteAction(shell, "document.querySelector('#link-error').hidden === false")),
  );
  assert.equal((await observeSubject(warmId, warmTitle)).url, warm.url);
  await submitLinkEntry(shell, `${webOrigin}/en/subjects/${coldId}`);
  await observeSubject(coldId, coldTitle);
  console.log('The native link form refused a file URL and opened an existing Web Subject URL.');

  if (acceptPinWithdrawal) {
    await openPinnedSubject(warmPin);
    const beforeWithdrawal = await observeSubject(warmId, warmTitle);
    await waitForFixtureWithdrawal('pin', coldPin);
    await evaluate(`(() => {
      const { dialog, webContents } = require('electron');
      const show = dialog.showMessageBox;
      dialog.showMessageBox = async (...args) => {
        dialog.showMessageBox = show;
        globalThis.withdrawalNotice = args.at(-1).message;
        return { response: 0, checkboxChecked: false };
      };
      webContents.fromId(${beforeWithdrawal.id}).on('did-start-navigation', (details) => {
        if (details.isMainFrame) globalThis.withdrawalNavigation = true;
      });
    })()`);
    await openPinnedSubject(coldPin);
    await until('The withdrawn pin did not show a native notice', () =>
      evaluate<string>('globalThis.withdrawalNotice'),
    );
    assert.equal(await evaluate('globalThis.withdrawalNotice'), 'This Subject is no longer public.');
    assert.equal(
      await evaluate(`Boolean(${pinnedSubjectItem(coldPin)})`),
      false,
      'The withdrawn pin stayed in the menu.',
    );
    assert.equal(
      await evaluate('Boolean(globalThis.withdrawalNavigation)'),
      false,
      'The withdrawn pin initiated a navigation.',
    );
    assert.equal((await observeSubject(warmId, warmTitle)).url, beforeWithdrawal.url);
    await stop();
    assert.deepEqual((await savedWorkspace()).pins, [warmPin], 'The workspace retained the withdrawn pin.');
    await launchPackaged();
    await observeSubject(warmId, warmTitle);
    assert.equal(
      await evaluate(`Boolean(${pinnedSubjectItem(coldPin)})`),
      false,
      'The withdrawn pin returned after restart.',
    );
    assert.equal(
      await evaluate(`Boolean(${pinnedSubjectItem(warmPin)})`),
      true,
      'The public pin disappeared after restart.',
    );
    console.log(
      'Fresh Web admission refused the withdrawn pin. It stayed removed across restart while the public pin remained.',
    );
  }
  await stop();
}

function chapterFixture(value: string | undefined): ChapterFixture | undefined {
  if (value === undefined) return;
  const input: unknown = JSON.parse(value);
  assert.ok(input && typeof input === 'object' && 'cold' in input && 'warm' in input, 'Supply cold and warm chapters.');
  const validate = (chapter: unknown): Chapter => {
    assert.ok(chapter && typeof chapter === 'object' && 'path' in chapter && 'text' in chapter);
    const { path, text } = chapter;
    assert.ok(
      typeof text === 'string' && text.trim() === text && text.length > 0,
      'Supply a visible chapter paragraph.',
    );
    assert.ok(typeof path === 'string', 'Supply a relative exact chapter path.');
    assert.ok(isBookChapterCheckpoint(path), 'Supply the exact canonical chapter coordinates.');
    assert.ok(new URL(path, 'http://127.0.0.1').searchParams.has('bodyLanguage'), 'Pin the fixture language.');
    return { path, text };
  };
  const cold = validate(input.cold);
  const warm = validate(input.warm);
  assert.notEqual(cold.path, warm.path, 'Supply two different exact chapter addresses.');
  assert.ok(
    !cold.text.includes(warm.text) && !warm.text.includes(cold.text),
    'Supply two distinct chapter paragraphs.',
  );
  const refusalText = 'refusalText' in input ? input.refusalText : undefined;
  assert.ok(refusalText === undefined || (typeof refusalText === 'string' && refusalText.trim().length > 0));
  return { cold, warm, ...(refusalText === undefined ? {} : { refusalText }) };
}

async function acceptChapters({ cold, warm, refusalText }: ChapterFixture): Promise<void> {
  const coldUrl = webOrigin + cold.path;
  const warmUrl = webOrigin + warm.path;
  const observe = (url: string, text: string) =>
    until(
      `The Web Reader did not render the exact chapter at ${url}`,
      async () => {
        const view = await chapterView(cold.text, warm.text, text);
        if (view?.url !== url || !view.exactParagraph) return;
        assert.equal(
          view.bodyLanguage,
          new URL(url).searchParams.get('bodyLanguage'),
          'The Reader mounted a different body language.',
        );
        assert.equal(view.textFound[text === cold.text ? 1 : 0], false, `Another chapter body appeared at ${url}.`);
        assert.equal(view.bridge, false, 'The Web Reader exposed a native bridge.');
        assert.match(await readFile(`/proc/${view.rendererPid}/status`, 'utf8'), /(?:^|\n)Seccomp:\s+2\n/u);
        return view;
      },
      120_000,
    );

  await launchPackaged('rezics-desktop://open' + cold.path);
  const opened = await observe(coldUrl, cold.text);
  console.log('Cold GIO activation rendered the exact hosted chapter ' + cold.path + '.');

  const shell = await evaluate<number>("require('electron').BrowserWindow.getAllWindows()[0].webContents.id");
  for (const [url, text] of [
    [warmUrl, warm.text],
    [coldUrl, cold.text],
  ] as const) {
    await clickMenuItem(fileMenuItem('Open REZICS Link…'));
    await until('The link form did not receive focus', () =>
      evaluate<boolean>(websiteAction(shell, "document.activeElement.id === 'link-url'")),
    );
    await submitLinkEntry(shell, url);
    assert.equal((await observe(url, text)).id, opened.id, 'Pasting a chapter replaced the Web view.');
  }

  await evaluate(
    "void require('electron').app.on('second-instance', () => { globalThis.deliveries = (globalThis.deliveries ?? 0) + 1; })",
  );
  const activation = await desktopEntry('activation');
  launch(activation, warmUrl);
  await until('Existing instance did not receive the warm chapter activation', () => deliveryCount(1));
  const current = await observe(warmUrl, warm.text);
  assert.equal(current.id, opened.id, 'Warm chapter activation replaced the Web view.');
  console.log('Warm GIO activation rendered the exact hosted chapter ' + warm.path + ' in the existing view.');

  await evaluate(`void require('electron').webContents.fromId(${current.id}).on('did-start-navigation', details => {
    if (details.isMainFrame) globalThis.navigations = (globalThis.navigations ?? 0) + 1;
  })`);
  const malformed = new URL(warmUrl);
  malformed.searchParams.delete('bodySha256');
  const unsupported = new URL(warmUrl);
  unsupported.searchParams.set('view', 'contents');
  const refused = [
    [external.url.origin + warm.path, 'off-origin'],
    ['rezics-desktop://open' + malformed.pathname + malformed.search, 'malformed'],
    [unsupported.href, 'unsupported'],
  ] as const;
  for (const [index, [address, reason]] of refused.entries()) {
    launch(activation, address);
    await until(`Existing instance did not receive the ${reason} chapter activation`, () => deliveryCount(index + 2));
    await Bun.sleep(250);
    assert.equal(
      await evaluate('globalThis.navigations ?? 0'),
      0,
      `${reason} chapter activation initiated navigation.`,
    );
    assert.equal(await evaluate(`require('electron').webContents.fromId(${current.id}).getURL()`), warmUrl);
    assert.equal(await evaluate("require('electron').BrowserWindow.getAllWindows().length"), 1);
  }
  assert.equal(externalRequests, 0, 'An off-origin chapter activation reached the canary.');
  console.log('Off-origin, malformed and unsupported chapter activations left the current Web view in place.');

  await stop();
  const saved = await savedWorkspace();
  assert.equal(saved.chapter, warm.path, 'Workspace did not retain the exact canonical chapter coordinates.');
  assert.equal(
    [cold.text, warm.text].some((text) => JSON.stringify(saved).includes(text)),
    false,
    'Workspace retained chapter text.',
  );
  await launchPackaged();
  await observe(warmUrl, warm.text);
  console.log('A no-URL GIO restart reopened the exact warm chapter.');

  await stop();
  await waitForFixtureWithdrawal('chapter', { path: warm.path });
  await launchPackaged();
  const fallback = await until(
    'A withdrawn chapter did not fall back to Web home on restart',
    async () => {
      const view = await chapterView(cold.text, warm.text);
      if (view?.main && /^\/(?:(?:en|zh-Hans|zh-Hant|ja|ko|de|fr|es)\/?)?$/u.test(new URL(view.url).pathname))
        return view;
    },
    120_000,
  );
  assert.deepEqual(fallback.textFound, [false, false], 'Restart fallback exposed a chapter body.');
  console.log('A no-URL GIO restart fell back from the withdrawn chapter to Web home.');

  launch(activation, warmUrl);
  const denied = await until(
    'Explicit replay did not mount the Web Reader refusal for the exact withdrawn chapter',
    async () => {
      const view = await chapterView(cold.text, warm.text);
      if (view?.url === warmUrl && view.refusal && (refusalText === undefined || view.refusal === refusalText))
        return view;
    },
    120_000,
  );
  assert.equal(denied.id, fallback.id, 'Explicit replay replaced the Web view.');
  assert.deepEqual(denied.textFound, [false, false], 'The withdrawn chapter displayed an exact or fallback body.');
  await stop();
  assert.equal((await savedWorkspace()).chapter, undefined, 'Workspace persisted a withdrawn chapter.');
  console.log(
    'Explicit replay mounted the ordinary Web refusal. No chapter body rendered or remained in the workspace.',
  );
}

function chapterView(coldText: string, warmText: string, paragraph?: string) {
  const read = `(() => {
    const visible = element => element && element.getClientRects().length > 0;
    const article = document.querySelector('[data-slot="hosted-book-reader"] article');
    const status = document.querySelector('[data-slot="hosted-book-visit"] [role="status"]');
    return {
      main: Boolean(document.querySelector('main')),
      exactParagraph: Array.from(article?.querySelectorAll('p') ?? []).some(p =>
        visible(p) && p.textContent.trim() === ${JSON.stringify(paragraph ?? '')}),
      bodyLanguage: article?.lang ?? null,
      refusal: visible(status) ? status.textContent.trim() : null,
      textFound: ${JSON.stringify([coldText, warmText])}.map(text => document.body.textContent.includes(text) || document.body.innerHTML.includes(text)),
      bridge: 'desktopShell' in window || 'require' in window,
    };
  })()`;
  return evaluate<{
    id: number;
    url: string;
    rendererPid: number;
    main: boolean;
    exactParagraph: boolean;
    bodyLanguage: string | null;
    refusal: string | null;
    textFound: [boolean, boolean];
    bridge: boolean;
  } | null>(
    `(async () => {
    const { webContents } = require('electron');
    const view = webContents.getAllWebContents().find(candidate => URL.parse(candidate.getURL())?.origin === ${JSON.stringify(webOrigin)});
    if (!view || view.isLoadingMainFrame()) return null;
    const url = view.getURL();
    const state = await view.executeJavaScript(${JSON.stringify(read)});
    return { id: view.id, url, rendererPid: view.getOSProcessId(), ...state };
  })()`,
    'read the live Book Web view',
    true,
  );
}

function link(id: string, locale: string): string {
  return `rezics-desktop://open/${locale}/subjects/${id}`;
}

function fileMenuItem(label: string): string {
  return (
    `require('electron').Menu.getApplicationMenu().items.find(item => item.label === 'File')` +
    `.submenu.items.find(item => item.label === ${JSON.stringify(label)})`
  );
}

function pinnedSubjectItem(pin: WorkspacePin): string {
  return `${fileMenuItem('Pinned Subjects')}.submenu.items.find(item => item.id === ${JSON.stringify(pinMenuId(pin))})`;
}

async function clickMenuItem(item: string, source?: number): Promise<void> {
  assert.equal(
    await evaluate(
      `(() => {
    const item = ${item};
    if (!item?.enabled) return false;
    const { BrowserWindow, webContents } = require('electron');
    const source = ${source ?? 'undefined'};
    item.click(undefined, source === undefined ? undefined : BrowserWindow.fromWebContents(webContents.fromId(source)));
    return true;
  })()`,
      'activate the native menu item',
    ),
    true,
    'Expected an enabled native menu item.',
  );
}

async function pinCurrentSubject(pin: WorkspacePin, source?: number): Promise<void> {
  await clickMenuItem(fileMenuItem('Pin Current Subject'), source);
  await until(`The native menu did not retain ${pin.locale} · ${pin.id}`, () =>
    evaluate<boolean>(`Boolean(${pinnedSubjectItem(pin)})`),
  );
  const label = await evaluate<string>('(' + pinnedSubjectItem(pin) + ').label');
  assert.ok(label && !label.includes(pin.id), 'The native menu must distinguish pins without displaying the raw ID.');
}

function openPinnedSubject(pin: WorkspacePin): Promise<void> {
  return clickMenuItem(`${pinnedSubjectItem(pin)}.submenu.items.find(item => item.label === 'Open')`);
}

async function savedWorkspace(): Promise<WorkspaceState> {
  return JSON.parse(await readFile(join(userData, 'workspace.json'), 'utf8'));
}

async function waitForFixtureWithdrawal(
  kind: 'pin' | 'chapter',
  target: WorkspacePin | { path: string },
): Promise<void> {
  // The fixture verifies fresh anonymous denial before atomically writing the exact target.
  const marker = join(profile, kind === 'pin' ? 'withdrawal-complete.json' : 'chapter-withdrawal-complete.json');
  console.log(`Desktop ${kind} withdrawal ready ` + JSON.stringify({ ...target, marker }));
  await until(
    `The fixture did not acknowledge ${kind} withdrawal`,
    async () => {
      try {
        assert.deepEqual(
          JSON.parse(await readFile(marker, 'utf8')),
          target,
          'The fixture acknowledged a different target.',
        );
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        return false;
      }
    },
    120_000,
  );
}

function websiteAction(contents: number, script: string): string {
  return (
    "require('electron').webContents.fromId(" + contents + ').executeJavaScript(' + JSON.stringify(script) + ', true)'
  );
}

async function submitLinkEntry(contents: number, input: string): Promise<void> {
  await evaluate(
    websiteAction(
      contents,
      `document.querySelector('#link-url').value = ${JSON.stringify(input)};
       document.querySelector('#link-url').dispatchEvent(new Event('input'));
       document.querySelector('#link-entry').requestSubmit();`,
    ),
    'submit the local link form',
    true,
  );
}

async function observeDownload(contents: number, mediaType: string, filename: string) {
  const web = `(() => {
    const blob = new Blob(['{}'], { type: ${JSON.stringify(mediaType)} });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = ${JSON.stringify(filename)};
    document.body.append(link);
    link.click();
    link.remove();
  })()`;
  return evaluate<{ prevented: boolean; defaultPath?: string; path: string; state?: string }>(
    `new Promise((resolve, reject) => {
      const contents = require('electron').webContents.fromId(${contents});
      contents.session.once('will-download', (event, item) => {
        const result = { prevented: Boolean(event.defaultPrevented), defaultPath: item.getSaveDialogOptions()?.defaultPath, path: item.getSavePath() };
        if (event.defaultPrevented) return resolve(result);
        item.once('done', (_, state) => resolve({ ...result, state }));
        item.cancel();
      });
      contents.executeJavaScript(${JSON.stringify(web)}, true).catch(reject);
    })`,
    'observe the native download admission',
    true,
  );
}

async function desktopEntry(name: string, args: string[] = []): Promise<string> {
  const entry = join(profile, name + '.desktop');
  await writeFile(
    entry,
    [
      '[Desktop Entry]',
      'Type=Application',
      'Name=REZICS Desktop acceptance',
      'Exec=' + ['rezics-desktop', ...args].join(' ') + ' %u',
      'MimeType=x-scheme-handler/rezics-desktop;',
      'Terminal=false',
      '',
    ].join('\n'),
  );
  return entry;
}

function launch(entry: string, uri?: string): void {
  const result = spawnSync('gio', ['launch', entry, ...(uri ? [uri] : [])], {
    env,
    stdio: ['ignore', log, log],
    timeout: 5_000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'GIO did not launch the temporary desktop entry.');
}

async function launchPackaged(uri?: string): Promise<void> {
  const port = await loopbackPort();
  launch(await desktopEntry('launch', ['--inspect=127.0.0.1:' + port]), uri);
  const inspectUrl = await until('Packaged Electron did not start its loopback inspector', async () => {
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(1_000) });
      const [target] = (await response.json()) as { webSocketDebuggerUrl?: string }[];
      return target?.webSocketDebuggerUrl;
    } catch {
      return undefined;
    }
  });
  assert.ok(/^ws:\/\/127\.0\.0\.1:\d+\//u.test(inspectUrl), 'Expected a loopback inspector URL.');
  const socket = new WebSocket(inspectUrl);
  inspector = socket;
  await new Promise<void>((ready, fail) => {
    const deadline = setTimeout(() => fail(new Error('The packaged Electron inspector did not open.')), 3_000);
    socket.addEventListener(
      'open',
      () => {
        clearTimeout(deadline);
        ready();
      },
      { once: true },
    );
    socket.addEventListener(
      'error',
      () => {
        clearTimeout(deadline);
        fail(new Error('Could not attach the packaged Electron inspector.'));
      },
      { once: true },
    );
  });
  let startupObservation = 'the application did not report ready';
  const actual = await until(
    () => 'Packaged Electron did not finish startup (' + startupObservation + ')',
    async () => {
      if (socket.readyState !== WebSocket.OPEN)
        throw new Error('Packaged Electron closed its inspector during startup.');
      const result = await evaluate<{
        ready: boolean;
        packaged: boolean;
        sandbox: boolean;
        profile: string;
        pid: number;
        origin: string;
      }>(
        "(() => { const { app } = require('electron'); const originFile = require('node:path').join(app.getAppPath(), '.temp/app/origins.json');" +
          " const origin = JSON.parse(require('node:fs').readFileSync(originFile, 'utf8')).webOrigin;" +
          ' return { ready: app.isReady(), packaged: app.isPackaged, origin,' +
          " sandbox: !app.commandLine.hasSwitch('no-sandbox'), profile: app.getPath('userData'), pid: process.pid }; })()",
        'read package state',
      ).catch((error: Error) => {
        startupObservation = error.message;
        return undefined;
      });
      return result?.ready && result;
    },
  );
  assert.equal(await realpath('/proc/' + actual.pid + '/exe'), binary);
  pid = actual.pid;
  assert.equal(actual.packaged, true);
  assert.equal(actual.sandbox, true);
  assert.equal(actual.profile, userData);
  assert.equal(
    actual.origin,
    webOrigin,
    'REZICS_DESKTOP_WEB_ORIGIN must match the origin baked into the development package.',
  );
  console.log('GIO started the packaged Electron executable with sandboxing enabled.');
}

async function observeSubject(
  id: string,
  title: string | undefined,
  locale = 'en',
): Promise<{ id: number; url: string; headings: string[] }> {
  const path = `/${locale}/subjects/${id}`;
  const rendered = await until(
    'The Web view did not visibly render Subject ' + id,
    async () => {
      const result = await evaluate<{
        id: number;
        url: string;
        rendererPid: number;
        state: { headings: string[]; bridge: boolean };
      } | null>(
        "(async () => { const { webContents } = require('electron');" +
          ' const view = webContents.getAllWebContents().find(candidate => {' +
          ' const url = URL.parse(candidate.getURL()); return url?.origin === ' +
          JSON.stringify(webOrigin) +
          ' && (url.pathname === ' +
          JSON.stringify(path) +
          ' || url.pathname.startsWith(' +
          JSON.stringify(path + '/') +
          ')); });' +
          ' if (!view || view.isLoadingMainFrame()) return null; const url = view.getURL();' +
          ' const state = await view.executeJavaScript(' +
          JSON.stringify(
            '({ headings: Array.from(document.querySelectorAll("h1")).filter(h => h.getClientRects().length > 0)' +
              '.map(h => h.textContent.trim()), bridge: "desktopShell" in window || "require" in window })',
          ) +
          '); return { id: view.id, url, rendererPid: view.getOSProcessId(), state }; })()',
        'read the live Web view',
        true,
      );
      const headings = result?.state.headings;
      if (!headings || (title === undefined ? !headings.length : !headings.includes(title))) return undefined;
      return result;
    },
    60_000,
  );
  assert.match(
    await readFile('/proc/' + rendered.rendererPid + '/status', 'utf8'),
    /(?:^|\n)Seccomp:\s+2\n/u,
    'The Web renderer does not have a seccomp filter.',
  );
  assert.equal(rendered.state.bridge, false, 'The rendered Web view exposed a native bridge.');
  return { id: rendered.id, url: rendered.url, headings: rendered.state.headings };
}

async function deliveryCount(count: number): Promise<boolean> {
  return (await evaluate<number>('globalThis.deliveries ?? 0')) === count;
}

async function windowSize(): Promise<{ width: number; height: number }> {
  return await evaluate(
    "(() => { const { width, height } = require('electron').BrowserWindow.getAllWindows()[0]" +
      '.getNormalBounds(); return { width, height }; })()',
  );
}

async function evaluate<T>(
  expression: string,
  operation = 'inspect the running desktop',
  awaitPromise = false,
): Promise<T> {
  const socket = inspector;
  assert.ok(socket, 'The packaged Electron inspector is disconnected.');
  assert.equal(socket.readyState, WebSocket.OPEN, 'The packaged Electron inspector is disconnected.');
  const id = ++requestId;
  const result = await new Promise<T>((success, failure) => {
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', receive);
      failure(new Error('The packaged Electron inspector did not reply to ' + operation + '.'));
    }, 15_000);
    const receive = ({ data }: MessageEvent) => {
      const message = JSON.parse(data) as {
        id?: number;
        error?: { code?: number };
        result?: { result?: { value?: T }; exceptionDetails?: { exception?: { className?: string } } };
      };
      if (message.id !== id) return;
      clearTimeout(timeout);
      socket.removeEventListener('message', receive);
      if (message.error || message.result?.exceptionDetails) {
        const cause =
          message.error?.code ?? message.result?.exceptionDetails?.exception?.className ?? 'inspector error';
        failure(new Error('Packaged Electron could not ' + operation + ' (' + cause + ').'));
      } else success(message.result?.result?.value as T);
    };
    socket.addEventListener('message', receive);
    socket.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: {
          expression:
            '(load => { const require = name => {' +
            ' if (name === "electron" && load.resolve(name).includes("/node_modules/")) {' +
            ' throw new Error("The Electron main module is still initializing."); }' +
            ' return load(name); }; return (' +
            expression +
            ');' +
            ' })(typeof require === "function" ? require : process.getBuiltinModule("node:module").createRequire(process.execPath))',
          includeCommandLineAPI: true,
          returnByValue: true,
          awaitPromise,
        },
      }),
    );
  });
  return result;
}

async function running(id: number): Promise<boolean> {
  return await realpath('/proc/' + id + '/exe').then(
    (exe) => exe === binary,
    () => false,
  );
}

async function stop(): Promise<void> {
  const instance = pid;
  if (inspector?.readyState === WebSocket.OPEN) {
    try {
      await evaluate(
        "(() => { const { app } = require('electron'); setTimeout(() => app.quit(), 100); })()",
        'quit the packaged app',
      );
    } finally {
      inspector.close();
    }
  }
  inspector = undefined;
  if (instance)
    await until('Packaged Electron did not exit after quit', async () => !(await running(instance)), 12_000);
  pid = undefined;
}

async function until<T>(
  diagnostic: string | (() => string),
  attempt: () => Promise<T | undefined | null | false>,
  timeout = 30_000,
): Promise<T> {
  const deadline = Date.now() + timeout;
  do {
    const value = await attempt();
    if (value) return value;
    await Bun.sleep(100);
  } while (Date.now() < deadline);
  throw new Error(typeof diagnostic === 'function' ? diagnostic() : diagnostic);
}

async function loopbackPort(): Promise<number> {
  const server = createServer();
  return await new Promise<number>((success, failure) => {
    server.once('error', failure);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      server.close((error) => (error ? failure(error) : success(address.port)));
    });
  });
}

async function reachable(origin: URL): Promise<boolean> {
  const host = origin.hostname.replace(/^\[|\]$/gu, '');
  const port = Number(origin.port || (origin.protocol === 'https:' ? 443 : 80));
  return await new Promise<boolean>((done) => {
    const socket = createConnection({ host, port });
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
    socket.once('timeout', () => {
      socket.destroy();
      done(false);
    });
  });
}
