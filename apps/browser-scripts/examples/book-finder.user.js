// ==UserScript==
// @name Book finder
// @namespace rezics.com
// @author REZICS
// @license AGPL-3.0-only
// @version 1.0.0
// @description Find an Open Library book in REZICS and choose whether to save it.
// @match https://openlibrary.org/*
// @grant RZ.library
// @grant RZ.ui
// @grant GM.notification
// ==/UserScript==

const title = document.querySelector('h1.work-title, h1')?.innerText.trim();
if (title && /^\/(works|books)\//.test(location.pathname)) {
  RZ.ui.button('Find for Library', async () => {
    await RZ.library(title.slice(0, 200));
    GM.notification('Open REZICS Scripts to review the title.');
  });
}
