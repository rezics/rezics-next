/** A template selects visible text on exactly one host. It cannot supply a URL, code or markup. */
export interface ClipTemplate {
  version: 1;
  name: string;
  host: string;
  title: string;
  author: string;
  body: string;
}

export const builtins: readonly ClipTemplate[] = [
  { version: 1, name: 'GitHub README', host: 'github.com', title: '', author: '', body: 'article.markdown-body' },
  {
    version: 1,
    name: 'Wikipedia article',
    host: 'en.wikipedia.org',
    title: '#firstHeading',
    author: '',
    body: '#mw-content-text',
  },
];

const fields = ['version', 'name', 'host', 'title', 'author', 'body'];
const simple = /^(?:[a-z][a-z0-9-]*)?(?:[.#][a-z_][a-z0-9_-]*)*(?::nth-of-type\([1-9][0-9]{0,4}\))?$/i;

function selector(value: unknown, field: string) {
  if (typeof value !== 'string' || value.length > 512 || (!value.trim() && field === 'body'))
    throw Error(`Check the ${field} selector (up to 512 characters).`);
  if (!value.trim()) return '';
  // No arbitrary pseudo classes, attribute selectors, combinator lists or escaping.
  const parts = value.trim().split(/\s*>\s*|\s+/);
  if (parts.length > 24 || parts.some((part) => !part || !simple.test(part)))
    throw Error(`Use tags, .classes, #ids, :nth-of-type(), spaces or > in the ${field} selector.`);
  return value.trim();
}

export function readTemplate(input: unknown): ClipTemplate {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !fields.includes(key))
  )
    throw Error('Choose a REZICS template JSON file.');
  const { version, name, host, title, author, body } = input as Record<string, unknown>;
  if (version !== 1) throw Error('This template version is unsupported.');
  if (typeof name !== 'string' || !name.trim() || name.length > 64 || /[\x00-\x1f]/.test(name))
    throw Error('Name this template using up to 64 characters.');
  if (
    typeof host !== 'string' ||
    host.length > 253 ||
    !/^[a-z0-9.-]+$/i.test(host) ||
    host.split('.').some((part) => !part || part.startsWith('-') || part.endsWith('-') || part.length > 63)
  )
    throw Error('Use one exact hostname such as en.wikipedia.org.');
  return {
    version,
    name: name.trim(),
    host: host.toLowerCase(),
    title: selector(title, 'title'),
    author: selector(author, 'author'),
    body: selector(body, 'body'),
  };
}
