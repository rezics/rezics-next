import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll } from 'bun:test';
import { Window } from 'happy-dom';

// The application preload captures the browser read policy before individual test callbacks run.
const window = new Window({ url: 'https://site.test/en/review/account-verifications', width: 390, height: 844 });
const restoreDomGlobals = installLayoutGlobals(
  window,
  {
    sessionStorage: window.sessionStorage,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLFormElement: window.HTMLFormElement,
    scrollTo: window.scrollTo.bind(window),
    matchMedia: window.matchMedia.bind(window),
  },
  { preserveWritability: true },
);

afterAll(async () => {
  try {
    await window.happyDOM.close();
  } finally {
    restoreDomGlobals();
  }
});
