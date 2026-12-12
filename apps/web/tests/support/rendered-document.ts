const { Window } = require('happy-dom');

export function renderedDocument(markup: string): Document {
  const { document } = new Window();
  document.body.innerHTML = markup;
  return document;
}
