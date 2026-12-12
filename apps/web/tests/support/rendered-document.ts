import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Window } = require(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));

export function renderedDocument(markup: string): Document {
  const { document } = new Window();
  document.body.innerHTML = markup;
  return document;
}
