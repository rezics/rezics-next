import { capturePage, confirmPage, pageUrl } from './page';
import { nativeMessaging } from '../native';
import { saveSources, sourceLinks } from '../workspace/store';
import { registerTabMembership } from '../workspace/tabMembership';
import { receiveUpdates } from '../workspace/shared';
import { openReaderTab } from './reader-tabs';
import { registerKeyword } from './omnibox';
import { check } from '@rezics/updater/client';
import { browserUpdates } from '../updates';

// The native bridge only requests work. Approval and disclosure belong to the
// top-level workspace. A stopped worker loses its port, approvals and pending data.
const storageReady = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
receiveUpdates(storageReady);
registerKeyword();
registerTabMembership();

const alarm = 'application-updates';
function refreshUpdates() {
  void storageReady.then(() => check(browserUpdates, 'background')).catch(() => {});
}
function scheduleUpdates() {
  void chrome.alarms?.create(alarm, { periodInMinutes: 360 });
  refreshUpdates();
}
chrome.runtime.onInstalled.addListener(scheduleUpdates);
chrome.runtime.onStartup.addListener(scheduleUpdates);
chrome.alarms?.onAlarm.addListener(({ name }) => {
  if (name === alarm) refreshUpdates();
});

// Opening the reader never selects a source, requests a site grant or starts
// inference. Android packages omit the desktop side panel permission.
chrome.action.onClicked.addListener((tab) => {
  if (tab.incognito !== false || chrome.extension?.inIncognitoContext) return;
  const openTab = () => openReaderTab('reader', tab.windowId);
  if (chrome.sidePanel?.open && chrome.runtime.getManifest().side_panel)
    void chrome.sidePanel.open({ windowId: tab.windowId }).catch(openTab);
  else void openTab();
});

const tasks = new Map();
let port;
let connected = false;

function changed() {
  // Views fetch their own state. Never broadcast URLs or excerpts.
  void chrome.runtime.sendMessage({ method: 'tasks.changed' }).catch(() => {});
}

function log(task, status, event) {
  task.status = status;
  task.events.push(new Date().toLocaleTimeString() + ' · ' + event);
  task.events = task.events.slice(-20);
  task.generation++;
  changed();
}

function finish(task, error, text, committed = false) {
  if (['complete', 'stopped'].includes(task.status)) return;
  // Once local storage has accepted a write, disconnecting can't roll it back.
  if (task.status === 'saving' && !committed) {
    task.detached = true;
    return;
  }
  clearTimeout(task.timer);
  const saving = task.kind === 'save_sources';
  log(task, error ? 'stopped' : 'complete', error || (saving ? 'Saved approved links' : 'Shared the reviewed text'));
  task.preview = undefined;
  task.title = saving ? 'Save sources' : 'Read ' + task.origin;
  delete task.url;
  delete task.urls;
  if (connected && !task.detached) port.postMessage({ id: task.id, error, text });
}

function receive(message) {
  if (message.type === 'ready') {
    connected = true;
    changed();
    return;
  }
  const { id } = message;
  if (message.type === 'cancel' && tasks.has(id)) return finish(tasks.get(id), 'Request cancelled');
  if (!connected || tasks.has(id)) return;
  const task = { id, kind: message.type, events: [], generation: 0, expires: Date.now() + 285000 };
  if (task.kind === 'read') {
    const url = pageUrl(message.url);
    if (!url)
      return port.postMessage({ id, error: 'Use a standard HTTPS URL without credentials, query or fragment.' });
    task.origin = url.origin;
    task.url = url.href;
    task.title = 'Open ' + url.href;
    log(task, 'waiting', 'Requested a single page');
  } else if (task.kind === 'save_sources') {
    try {
      task.urls = sourceLinks(message.urls);
    } catch {
      return port.postMessage({ id, error: 'Invalid or duplicate source links.' });
    }
    task.title = 'Save sources to a new workspace';
    log(task, 'waiting', 'Proposed links for local review');
  } else return;
  task.timer = setTimeout(() => finish(task, 'Approval expired'), 285000);
  tasks.set(id, task);
  while (tasks.size > 32) {
    const old = [...tasks.values()].find((t) => ['complete', 'stopped'].includes(t.status));
    if (!old) break;
    tasks.delete(old.id);
  }
}

async function connect() {
  if (connected) return;
  if (port) throw Error('Already connecting.');
  if (!nativeMessaging()) throw Error('Local agent connections require desktop REZICS Browser.');
  const bridge = chrome.runtime.connectNative('org.rezics.browser.agent');
  port = bridge;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (port !== bridge) return reject(Error('Connection cancelled.'));
      if (connected) return;
      bridge.disconnect();
      port = undefined;
      reject(Error('The agent bridge did not respond.'));
    }, 8000);
    bridge.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      clearTimeout(timer);
      if (port !== bridge) return;
      port = undefined;
      connected = false;
      for (const task of tasks.values()) finish(task, 'Local agent disconnected');
      changed();
      reject(Error('Cannot connect. Check the native host and active browser profile.'));
    });
    bridge.onMessage.addListener((message) => {
      if (port !== bridge) return;
      receive(message);
      if (connected) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

async function snapshot(task) {
  if (task.status !== 'active' || task.reading === task.generation) return;
  const generation = task.generation;
  task.reading = generation;
  try {
    await storageReady;
    const tab = await chrome.tabs.get(task.tabId);
    if (generation !== task.generation || tab.status !== 'complete' || tab.pendingUrl) return;
    if (tab.url !== task.url) throw Error();
    const excerpt = await capturePage(tab.id, task.url);
    if (generation !== task.generation) return;
    task.preview = excerpt;
    log(task, 'review', 'Review the excerpt before sharing it with the local agent');
  } catch {
    if (generation === task.generation) finish(task, 'Page changed, sign-in required, or text unavailable');
  } finally {
    if (task.reading === generation) delete task.reading;
  }
}

chrome.tabs.onUpdated.addListener((id, change) => {
  for (const task of tasks.values()) {
    if (task.tabId !== id) continue;
    if (change.discarded || (change.url && change.url !== task.url) || (change.status === 'loading' && task.preview))
      finish(task, 'Page changed');
    else if (change.status === 'complete') void snapshot(task);
  }
});
chrome.tabs.onRemoved.addListener((id) => {
  for (const task of tasks.values()) if (task.tabId === id) finish(task, 'Tab closed');
});
chrome.permissions.onRemoved.addListener(({ origins }) => {
  if (origins?.length)
    for (const task of tasks.values())
      if (task.kind === 'read' && origins.includes(task.origin + '/*')) finish(task, 'Site access revoked');
});

async function approveSources(task, name, urls) {
  const version = task.generation;
  const links = sourceLinks(urls);
  if (typeof name !== 'string' || links.some((link, i) => link !== urls[i] || !task.urls.includes(link)))
    throw Error('Review the proposed links again.');
  await storageReady;
  let committing = false;
  try {
    await saveSources(name.trim(), links, () => {
      if (
        !connected ||
        tasks.get(task.id) !== task ||
        task.generation !== version ||
        task.status !== 'waiting' ||
        Date.now() >= task.expires
      )
        throw Error('This approval is no longer valid.');
      committing = true;
      clearTimeout(task.timer);
      log(task, 'saving', 'Saving approved links');
      delete task.urls;
    });
  } catch (error) {
    if (committing) finish(task, 'Could not save the approved links', undefined, true);
    throw error;
  }
  finish(task, undefined, 'The approved links were saved in a new workspace.', true);
}

async function handle({ method, id, name, urls, generation, details }, sender) {
  if (method === 'tasks.list') {
    const all = [...tasks.values()];
    const waiting = all.filter((task) => ['waiting', 'review', 'paused'].includes(task.status)).length;
    const entries =
      details === true && sender.tab.active
        ? all
            .reverse()
            .map(({ id, kind, generation, title, status, origin, urls, tabId, events, preview }) => ({
              id,
              kind,
              generation,
              title,
              status,
              origin,
              urls,
              tabId,
              events,
              preview: preview?.text,
            }))
        : [];
    return { connected, waiting, tasks: entries };
  }
  if (method === 'tasks.disconnect') {
    const bridge = port;
    connected = false;
    port = undefined;
    for (const task of tasks.values()) finish(task, 'Disconnected by user');
    bridge?.disconnect();
    changed();
    return { ok: true };
  }
  if (sender.tab.active !== true) throw Error('Review this request in the active workspace tab.');
  if (method === 'tasks.connect') {
    await connect();
    return { ok: true };
  }
  const task = tasks.get(id);
  if (!task || !connected || task.status === 'saving' || Date.now() >= task.expires)
    throw Error('The request is no longer available.');
  if (method === 'tasks.stop') finish(task, task.status === 'waiting' ? 'Declined by user' : 'Stopped by user');
  else if (task.kind === 'save_sources') {
    if (method !== 'tasks.save' || task.status !== 'waiting')
      throw Error('Review this request in the active workspace tab.');
    await approveSources(task, name, urls);
  } else if (generation !== task.generation) {
    // Another workspace window may have resumed and captured a different excerpt.
    throw Error('The request changed. Review the latest text before sharing.');
  } else if (method === 'tasks.pause' && task.status === 'active') {
    log(task, 'paused', 'Paused by user');
  } else if (
    method === 'tasks.takeOver' &&
    task.tabId != null &&
    ['active', 'review', 'paused'].includes(task.status)
  ) {
    delete task.preview;
    log(task, 'paused', 'User took control. Resume to review a fresh excerpt.');
    const tab = await chrome.tabs.update(task.tabId, { active: true });
    if (tab && chrome.windows) await chrome.windows.update(tab.windowId, { focused: true });
  } else if (
    (method === 'tasks.approve' && task.status === 'waiting') ||
    (method === 'tasks.resume' && task.status === 'paused') ||
    (method === 'tasks.share' && task.status === 'review' && task.preview)
  ) {
    const version = task.generation;
    if (!(await chrome.permissions.contains({ origins: [task.origin + '/*'] })) || version !== task.generation)
      throw Error('Approval changed. Review this request again.');
    if (method === 'tasks.share') {
      const excerpt = task.preview;
      try {
        await confirmPage(excerpt);
      } catch {
        if (version === task.generation) finish(task, 'Document or site access changed');
        throw Error('Review the page again before sharing.');
      }
      if (version !== task.generation || Date.now() >= task.expires) throw Error('The request changed.');
      finish(task, undefined, excerpt.text);
    } else {
      log(
        task,
        'active',
        method === 'tasks.resume' ? 'Resumed on the approved page' : 'Opening the approved page for local review',
      );
      try {
        if (task.tabId === undefined) {
          const tab = await chrome.tabs.create({ url: task.url, active: false });
          task.tabId = tab.id;
          changed();
        }
        void snapshot(task);
      } catch {
        finish(task, 'Unable to open page');
      }
    }
  } else throw Error('The task changed. Refresh and try again.');
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.tab ||
    sender.url !== chrome.runtime.getURL('index.html') ||
    sender.tab.incognito
  )
    return;
  handle(message, sender).then(reply, (error) => reply({ ok: false, error: error.message }));
  return true;
});
