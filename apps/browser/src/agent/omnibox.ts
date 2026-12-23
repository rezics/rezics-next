import { assistantPage } from '@rezics/browser-contract/workspace';

const method = 'reader.takeDraft';

// Only the new assistant tab can claim this input. Never put the question
// into a tab URL, a suggestion, extension storage or a broadcast.
export function registerKeyword() {
  if (!chrome.runtime.getManifest().omnibox || !chrome.omnibox?.onInputEntered) return;
  const drafts = new Map<number, { question: string; until: number }>();
  chrome.omnibox.onInputStarted.addListener(() => {
    void chrome.omnibox.setDefaultSuggestion({ description: 'Draft a question in Ask REZICS' });
  });
  chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
    if (chrome.extension.inIncognitoContext) return;
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (active?.incognito !== false) return;
    // Keep the source tab intact. Reserve the new tab's ID before navigating
    // so even a fast renderer cannot request the draft before registration.
    const tab = await chrome.tabs.create({ windowId: active.windowId, url: 'about:blank', active: false });
    const id = tab.id;
    if (id == null || tab.incognito !== false) return;
    const question = text.trim();
    drafts.set(id, { question: question.length <= 2000 ? question : '', until: Date.now() + 30000 });
    setTimeout(() => drafts.delete(id), 30000);
    await chrome.tabs
      .update(id, {
        url: assistantPage,
        active: disposition !== 'newBackgroundTab',
      })
      .catch(() => drafts.delete(id));
  });
  chrome.tabs.onRemoved.addListener((id) => {
    drafts.delete(id);
  });
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (change.url && change.url !== assistantPage && change.url !== 'about:blank') drafts.delete(id);
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (
      message?.method !== method ||
      sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      sender.url !== assistantPage ||
      sender.tab?.incognito !== false ||
      sender.tab.id == null
    )
      return;
    const id = sender.tab.id;
    const draft = drafts.get(id);
    drafts.delete(id);
    reply(draft && draft.until > Date.now() ? draft.question : undefined);
  });
}

export async function takeDraft() {
  if (!chrome.runtime.getManifest().omnibox || !(await chrome.tabs.getCurrent())) return;
  const draft: unknown = await chrome.runtime.sendMessage({ method }).catch(() => undefined);
  return typeof draft === 'string' ? draft : undefined;
}
