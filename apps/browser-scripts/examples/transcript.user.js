// ==UserScript==
// @name Transcript reader
// @namespace rezics.com
// @author REZICS
// @license AGPL-3.0-only
// @version 1.0.0
// @description Count turns in a selected speaker transcript or single exported chat on a GitHub Gist.
// @match https://gist.github.com/*
// @grant RZ.extract
// @grant RZ.conversation
// @grant GM_registerMenuCommand
// @grant GM_notification
// ==/UserScript==

GM_registerMenuCommand('Read selected transcript', async () => {
  try {
    const result = await RZ.conversation(RZ.extract.selection());
    GM_notification(result.conversation.messages.length + ' messages · ' + result.warnings.length + ' warnings');
  } catch {
    GM_notification('Select a chat export or Markdown with ## User and ## Assistant headings.');
  }
});
