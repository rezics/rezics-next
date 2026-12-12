import { afterAll } from 'bun:test';
import { Window } from 'happy-dom';
import { installLayoutGlobals } from '../support/dom-globals';

// Portal support is captured by the shared semantic renderer before the first test mounts a composer.
export function installComposerWindow() {
  const window = new Window({ url: 'https://site.test/en/compose' });
  const restore = installLayoutGlobals(window, {
    location: window.location,
    matchMedia: window.matchMedia.bind(window),
  });
  afterAll(async () => {
    restore();
    await window.happyDOM.close();
  });
}
