import { installLayoutGlobals } from './support/dom-globals';

/** Install before importing any reader module: Base UI captures DOM availability at import time. */
export function installPostReadingDom() {
  const { Window } = require('happy-dom');
  const window = new Window({ url: 'https://site.test/en/#post-retained', width: 1280, height: 900 });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    }),
  });
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.scrollTo = () => {};
  const restoreGlobals = installLayoutGlobals(window, {
    location: window.location,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    HTMLButtonElement: window.HTMLButtonElement,
    ShadowRoot: window.ShadowRoot,
  });
  return {
    window,
    async restore() {
      restoreGlobals();
      await window.happyDOM.abort();
    },
  };
}
