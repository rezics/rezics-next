// ==UserScript==
// @name Reading time
// @namespace rezics.com
// @author REZICS
// @license AGPL-3.0-only
// @version 1.0.0
// @description Estimate the time to read a Wikipedia article.
// @match https://en.wikipedia.org/*
// @grant RZ.ui
// ==/UserScript==

const article = document.querySelector('#mw-content-text');
if (article) {
  const words = article.innerText.trim().split(/\s+/).length;
  RZ.ui.label(Math.ceil(words / 230) + ' min read');
}
