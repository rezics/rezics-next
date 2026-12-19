// ==UserScript==
// @name Quotation notebook
// @namespace rezics.com
// @author REZICS
// @license AGPL-3.0-only
// @version 1.0.0
// @description Review a selected quotation with its source before copying or downloading it.
// @match https://en.wikisource.org/*
// @match https://www.gutenberg.org/*
// @grant GM.registerMenuCommand
// @grant GM.notification
// @grant RZ.notes
// @grant RZ.export
// ==/UserScript==

async function quote(propose) {
  const text = window.getSelection()?.toString().trim();
  if (!text) return GM.notification('Select a passage first.');
  await propose(text + '\n\n' + document.title + '\n' + location.origin + location.pathname);
  GM.notification('Review the quotation in REZICS Scripts.');
}
GM.registerMenuCommand('Prepare a note', () => quote(RZ.notes));
GM.registerMenuCommand('Prepare a download', () => quote(RZ.export));
