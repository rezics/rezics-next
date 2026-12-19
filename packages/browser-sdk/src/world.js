// Bundled as text. The manager supplies settings and controls inside the script's isolated world.
const allowed = (grant) => settings.grants.includes(grant);

async function call(action, input, value) {
  const result = await chrome.runtime.sendMessage({ channel: settings.channel, action, input, value });
  if (!result?.ok) throw new Error(result?.error || 'Reload this page to reconnect the script.');
  return result.value;
}

const GM = {};
const RZ = {};
for (const method of ['setValue', 'deleteValue', 'listValues']) {
  const action = 'GM.' + method;
  if (allowed(action)) GM[method] = (key, value) => call(action, key, value);
}
if (allowed('GM.getValue')) {
  GM.getValue = async (key, fallback) => {
    const entry = await call('GM.getValue', key);
    return entry ? entry.value : fallback;
  };
}
if (allowed('GM.addStyle')) {
  GM.addStyle = (css) => {
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || document.documentElement).append(style);
    return style;
  };
}
if (allowed('GM.notification')) GM.notification = controls.notification;
if (allowed('GM.registerMenuCommand')) GM.registerMenuCommand = controls.registerMenuCommand;
if (allowed('RZ.ui')) RZ.ui = controls.ui;
// Both Tampermonkey spellings refer to the same explicitly granted function.
for (const [name, helper] of Object.entries(GM)) globalThis['GM_' + name] = helper;

if (allowed('RZ.i18n')) RZ.i18n = { language: navigator.language, languages: [...navigator.languages] };
if (allowed('RZ.extract')) {
  RZ.extract = {
    selection: () => window.getSelection()?.toString() || '',
    headings() {
      const headings = [];
      const tree = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
      for (let i = 0; i < 5000 && tree.nextNode() && headings.length < 100; i++) {
        const element = tree.currentNode;
        if (/^H[1-6]$/.test(element.tagName)) {
          headings.push({ level: Number(element.tagName[1]), text: element.innerText.trim().slice(0, 256) });
        }
      }
      return headings;
    },
  };
}
if (allowed('RZ.conversation')) RZ.conversation = (text) => call('RZ.conversation', text);
if (allowed('RZ.document')) RZ.document = (text) => call('RZ.document', text);
if (allowed('RZ.convert')) RZ.convert = (markdown) => call('RZ.convert', markdown);
if (allowed('RZ.subjects.search')) RZ.subjects = { search: (query) => call('RZ.subjects.search', query) };
if (allowed('RZ.library')) RZ.library = (title) => call('RZ.library', title);
if (allowed('RZ.notes')) RZ.notes = (text) => call('RZ.notes', text);
if (allowed('RZ.export')) RZ.export = (text) => call('RZ.export', text);
Object.assign(globalThis, { GM, RZ });
