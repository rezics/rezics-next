// Bundled as text. The manager supplies settings inside the script's isolated world.
const allowed = (grant) => settings.grants.includes(grant);

async function call(action, input, value) {
  const result = await chrome.runtime.sendMessage({ channel: settings.channel, action, input, value });
  if (!result?.ok) throw new Error(result?.error || 'Reload this page to reconnect the script.');
  return result.value;
}

let panel;
let menu;
function append(element) {
  if (!panel) {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; position: fixed; z-index: 2147483646; bottom: 16px; right: 16px; }
      section { display: grid; justify-items: end; gap: 6px; font: 500 14px/1.4 system-ui, sans-serif; }
      span, button, summary { display: block; max-width: min(320px, 75vw); overflow-wrap: anywhere;
        border-radius: 12px; border: 1px solid #c7dbd7; padding: 8px 12px; background: white; color: #103630;
        box-shadow: 0 2px 8px #102b3020; font: inherit; }
      button, summary { cursor: pointer; }
      button:hover, summary:hover { background: #e5f7f2; }
      summary { color: white; background: #125f57; }
      summary:hover { background: #0b4942; }
      details > button { margin-top: 4px; width: 100%; }
      @media (prefers-color-scheme: dark) {
        span, button { color: #e6faf7; border-color: #375452; background: #153132; }
        button:hover { background: #245352; }
      }
    `;
    panel = document.createElement('section');
    panel.setAttribute('aria-label', settings.name);
    root.append(style, panel);
    document.documentElement.append(host);
  }
  panel.append(element);
  return element;
}

function button(label, callback) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  control.addEventListener('click', (event) => {
    if (event.isTrusted) callback();
  });
  return control;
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
if (allowed('GM.notification')) {
  GM.notification = (message) => {
    const notice = document.createElement('span');
    notice.setAttribute('role', 'status');
    notice.textContent = message;
    append(notice);
    setTimeout(() => notice.remove(), 5000);
  };
}
if (allowed('GM.registerMenuCommand')) {
  GM.registerMenuCommand = (label, callback) => {
    if (!menu) {
      menu = append(document.createElement('details'));
      const title = document.createElement('summary');
      title.textContent = settings.name + ' ▾';
      menu.append(title);
    }
    const item = button(label, () => {
      menu.open = false;
      callback();
    });
    menu.append(item);
    return () => item.remove();
  };
}
if (allowed('RZ.ui')) {
  RZ.ui = {
    button: (label, callback) => append(button(label, callback)),
    label(text) {
      const label = document.createElement('span');
      label.textContent = text;
      return append(label);
    },
  };
}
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
