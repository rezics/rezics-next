// Shared by the built-in reader and MCP. The only page operation is a top-frame
// read. An approval refers to one URL and a share refers to one document.
export function pageUrl(value?: string) {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[?#\\\s]/.test(value)) return;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      url.hostname.includes('*') ||
      /(^|\.)(auth|account|accounts|vault|vault-api)\.rezics\.com\.?$/.test(url.hostname) ||
      url.href.length > 2048
    )
      return;
    return url;
  } catch {
    return;
  }
}

export function readableTab(tab: chrome.tabs.Tab) {
  return (
    tab.id != null &&
    !tab.incognito &&
    !tab.discarded &&
    !tab.pendingUrl &&
    tab.status === 'complete' &&
    Boolean(pageUrl(tab.url))
  );
}

export function permissionFor(origin: string) {
  const url = pageUrl(origin);
  if (url?.origin !== origin) throw new Error('Only an exact HTTPS site can be approved.');
  return origin + '/*';
}

export type Excerpt = {
  tabId: number;
  url: string;
  documentId: string;
  text: string;
};

// Serialized for chrome.scripting. Do not reference anything in the extension
// context. A recheck only verifies document identity and eligibility.
function readVisiblePage(expected: string, recheck: boolean) {
  if (
    location.href !== expected ||
    window.top !== window ||
    !document.body ||
    document.body.isContentEditable ||
    !document.body.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
    !chrome.dom?.openOrClosedShadowRoot
  )
    return;

  // Check the entire document before reading text, including controls outside
  // the excerpt and in nested components. Never read values or shadow text.
  const sensitive =
    /(?:^|\s)(?:current-password|new-password|one-time-code|webauthn|cc-\S*|transaction-amount|transaction-currency)(?:\s|$)/i;
  const roots: (Document | ShadowRoot)[] = [document];
  let remaining = 50000;
  while (roots.length) {
    const elements = document.createTreeWalker(roots.pop()!, NodeFilter.SHOW_ELEMENT);
    for (let node = elements.nextNode(); node; node = elements.nextNode()) {
      if (--remaining < 0) return;
      if (!(node instanceof HTMLElement)) continue;
      if (node instanceof HTMLInputElement && node.type === 'password') return;
      const tokens = node.getAttribute('autocomplete');
      if (tokens && sensitive.test(tokens)) return;
      const root = chrome.dom.openOrClosedShadowRoot(node);
      if (root) roots.push(root);
    }
  }
  if (recheck) return true;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      const element = node as HTMLElement;
      if (
        element.matches(
          'form,input,select,textarea,button,output,script,style,noscript,iframe,object,embed,[hidden],[aria-hidden="true" i],[role="textbox"],[role="searchbox"],[role="combobox"]',
        ) ||
        element.isContentEditable ||
        !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      )
        return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_SKIP;
    },
  });
  let text = '';
  let count = 0;
  for (let node = walker.nextNode(); node && text.length < 24000 && count < 20000; node = walker.nextNode(), count++) {
    const line = node.textContent?.slice(0, 24000).trim();
    if (line) text += line + '\n';
  }
  return text.slice(0, 24000).trim();
}

async function inspect(tabId: number, expected: string, documentId?: string) {
  const url = pageUrl(expected);
  const tab = await chrome.tabs.get(tabId);
  if (
    !url ||
    tab.url !== expected ||
    tab.incognito ||
    tab.discarded ||
    tab.pendingUrl ||
    tab.status !== 'complete' ||
    !(await chrome.permissions.contains({ origins: [permissionFor(url.origin)] }))
  )
    throw new Error('Access changed. Select a loaded HTTPS page and review it again.');
  const [result] = await chrome.scripting.executeScript({
    target: documentId ? { tabId, documentIds: [documentId] } : { tabId, frameIds: [0] },
    world: 'ISOLATED',
    func: readVisiblePage,
    args: [expected, Boolean(documentId)],
  });
  if (result?.frameId !== 0 || !result.documentId || !result.result || (documentId && result.documentId !== documentId))
    throw new Error(
      'Cannot share this page. The document changed, contains protected fields or has no readable text within the limits.',
    );
  return result;
}

export async function capturePage(tabId: number, url: string): Promise<Excerpt> {
  const result = await inspect(tabId, url);
  if (typeof result.result !== 'string' || !result.documentId) throw new Error('No page text available.');
  return { tabId, url, text: result.result, documentId: result.documentId };
}

export async function confirmPage({ tabId, url, documentId }: Excerpt) {
  if (!documentId || (await inspect(tabId, url, documentId)).result !== true)
    throw new Error('Page changed. Review it again.');
}
