// ==UserScript==
// @name Reading time
// @namespace rezics.com
// @author REZICS
// @license AGPL-3.0-only
// @version 1.1.0
// @description Estimate reading time on Wikipedia and choose a reading pace.
// @match https://en.wikipedia.org/*
// @match https://fr.wikipedia.org/*
// @grant RZ.ui
// @grant GM.getValue
// @grant GM.setValue
// @grant GM.registerMenuCommand
// ==/UserScript==

const article = document.querySelector('#mw-content-text');
if (article) {
  const words = article.innerText.trim().split(/\s+/).length;
  const estimate = RZ.ui.label('Reading time');
  const show = (speed) => {
    estimate.textContent = Math.ceil(words / speed) + ' min read';
  };
  GM.getValue('wordsPerMinute', 230).then(show);
  for (const speed of [180, 230, 300]) {
    GM.registerMenuCommand(speed + ' words per minute', async () => {
      await GM.setValue('wordsPerMinute', speed);
      show(speed);
    });
  }
}
