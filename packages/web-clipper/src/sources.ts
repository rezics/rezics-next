const privateHosts = [
  'chatgpt.com',
  'chat.openai.com',
  'gemini.google.com',
  'bard.google.com',
  'accounts.google.com',
  'claude.ai',
  'aistudio.google.com',
];
const privatePath =
  /(?:^|[/#?&=])(?:auth(?:enticate|orize)?|log[-_]?in|sign[-_]?(?:in|up)|oauth2?|password|reset[-_]?password|sso)(?:$|[/#?&=.;])/i;
const privateParameter =
  /(?:access.?key|^auth$|authorization|token|session|signature|^sig$|secret|credential|password|^code$|^key$|^ticket$)/i;

export function captureSource(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw Error('Open an HTTP or HTTPS page first.');
  }
  if (!url || raw.length > 4096 || !/^https?:$/.test(url.protocol) || url.username || url.password)
    throw Error('Open a regular HTTP or HTTPS page and try again.');
  const host = url.hostname.replace(/\.+$/, '');
  if (privateHosts.some((item) => host === item || host.endsWith('.' + item)))
    throw Error('Use Conversations to import an archive from this service.');
  let path: string;
  try {
    path = decodeURIComponent(url.pathname + url.hash);
  } catch {
    throw Error('This address cannot be captured.');
  }
  if (
    /^(?:login|signin|oauth|identity|auth)\./.test(host) ||
    privatePath.test(path) ||
    privatePath.test(url.search) ||
    privateParameter.test(url.hash.split('=', 1)[0] ?? '') ||
    [...url.searchParams.keys()].some((key) => privateParameter.test(key))
  )
    throw Error('Open the source outside its sign-in or private link.');
  return url;
}

export function sourceAddress(url: URL) {
  const source = new URL(url);
  if (!source.hash.startsWith('#/') && !source.hash.startsWith('#!')) source.hash = '';
  for (const key of [...source.searchParams.keys()])
    if (/^(?:utm_.+|fbclid|gclid|mc_(?:cid|eid))$/i.test(key)) source.searchParams.delete(key);
  return source.href;
}

export interface Identifier {
  source: string;
  value: string;
}

export function isbn(value: string) {
  const code = value.replace(/[-\s]/g, '').toUpperCase();
  if (/^(978|979)\d{10}$/.test(code)) {
    const sum = [...code].reduce((prev, digit, i) => prev + Number(digit) * (i % 2 ? 3 : 1), 0);
    if (sum % 10 === 0) return code;
  }
  if (/^\d{9}[\dX]$/.test(code)) {
    const sum = [...code].reduce((prev, digit, i) => prev + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0);
    if (sum % 11 === 0) return code;
  }
}

// Adapters are bundled with the client. A path match yields one clue, never a trusted identity.
export type SiteAdapter = readonly [
  source: string,
  host: RegExp,
  path: RegExp,
  normalize?: (value: string, url: URL) => string,
];

const urlPatterns: readonly SiteAdapter[] = [
  ['Steam', /^(store|steamcommunity)\.steampowered\.com$|^steamcommunity\.com$/, /^\/app\/([1-9]\d{0,11})(?:\/|$)/],
  [
    'GitHub',
    /^github\.com$/,
    /^\/((?!(?:settings|users|orgs|marketplace|topics|features|collections|sponsors|search|login|apps|events|explore|notifications|discussions|enterprise|about)\/)[a-z0-9-]+\/[\w.-]+)(?:\/|$)/i,
    (value) => value.replace(/\.git$/i, ''),
  ],
  ['Douban Books', /^book\.douban\.com$/, /^\/subject\/(\d+)(?:\/|$)/],
  ['Douban Movies', /^movie\.douban\.com$/, /^\/subject\/(\d+)(?:\/|$)/],
  ['Douban Music', /^music\.douban\.com$/, /^\/subject\/(\d+)(?:\/|$)/],
  ['IMDb', /^(?:(?:www|m)\.)?imdb\.com$/, /^\/title\/(tt\d{7,10})(?:\/|$)/],
  [
    'Wikipedia',
    /^[a-z][a-z0-9-]*(?:\.m)?\.wikipedia\.org$/,
    /^\/wiki\/([^:]+)$/,
    (value, url) => url.hostname.split('.')[0] + ':' + value.replaceAll('_', ' '),
  ],
  ['Wikidata', /^(?:www\.)?wikidata\.org$/, /^\/wiki\/(Q\d+)$/],
  ['DOI', /^(?:dx\.)?doi\.org$/, /^\/(10\.\d{4,9}\/\S+)$/],
  ['arXiv', /^arxiv\.org$/, /^\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)(?:\.pdf)?$/],
  ['Open Library', /^openlibrary\.org$/, /^\/(?:works|books)\/(OL\d+[WM])(?:\/|$)/],
  ['Bangumi', /^(?:bgm\.tv|bangumi\.tv|chii\.in)$/, /^\/subject\/(\d+)(?:\/|$)/],
  ['VNDB', /^vndb\.org$/, /^\/(v\d+)(?:\/|$)/],
  ['MyAnimeList', /^(?:www\.)?myanimelist\.net$/, /^\/((?:anime|manga)\/\d+)(?:\/|$)/],
  ['AniList', /^anilist\.co$/, /^\/((?:anime|manga)\/\d+)(?:\/|$)/],
  ['Goodreads', /^(?:www\.)?goodreads\.com$/, /^\/book\/show\/(\d+)(?:[-./]|$)/],
  ['YouTube', /^(?:www\.|m\.)?youtube\.com$/, /^\/(?:shorts|live|embed)\/([\w-]{11})(?:\/|$)/],
  ['YouTube', /^youtu\.be$/, /^\/([\w-]{11})(?:\/|$)/],
];

// A Google Search term is an editable suggestion. Keep it separate from work identifiers.
export function searchTerm(url: URL) {
  if (
    url.protocol !== 'https:' ||
    !/^(?:www\.)?google\.(?:com|com\.tw|com\.hk|co\.jp|co\.uk|ca|de|fr|com\.au)$/.test(url.hostname) ||
    url.pathname !== '/search'
  )
    return;
  const terms = url.searchParams.getAll('q');
  const term = terms[0]?.trim();
  if (terms.length === 1 && term && term.length <= 512 && !/[\x00-\x1f]/.test(term)) return term;
}

/** Evidence for a reader to check. A provider identifier never establishes a REZICS identity. */
export function recognize(url: URL, evidence: { metadata: string[]; text: string }): Identifier[] {
  const items: Identifier[] = [];
  function add(source: string, value?: string) {
    if (!value || value.length > 256 || /[\x00-\x1f]/.test(value) || items.length >= 12) return;
    if (!items.some((item) => item.source === source && item.value === value)) items.push({ source, value });
  }
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Continue with metadata when path escaping is malformed.
  }
  for (const [source, host, pattern, normalize] of urlPatterns) {
    if (!host.test(url.hostname)) continue;
    const value = pattern.exec(path)?.[1];
    if (value) add(source, normalize ? normalize(value, url) : value);
  }
  if (
    /^books\.google\.(?:com|com\.tw|com\.hk|co\.jp|co\.uk|ca|de|fr|com\.au)$/.test(url.hostname) &&
    /^\/books(?:\/|$)/.test(path)
  ) {
    add('Google Books', /^[\w-]{1,40}$/.exec(url.searchParams.get('id') ?? '')?.[0]);
    add('ISBN', isbn(/^isbn:(.+)$/i.exec(url.searchParams.get('vid') ?? '')?.[1] ?? ''));
  }
  if (/^(?:www\.|m\.)?youtube\.com$/.test(url.hostname) && path === '/watch')
    add('YouTube', /^[\w-]{11}$/.exec(url.searchParams.get('v') ?? '')?.[0]);
  if (url.hostname === 'openlibrary.org') add('ISBN', isbn(/^\/isbn\/([^/]+)/.exec(path)?.[1] ?? ''));
  if (/^(?:www\.)?amazon\.(?:com|co\.uk|co\.jp|de|fr|it|ca|es)$/.test(url.hostname))
    add('ISBN', isbn(/\/(?:dp|gp\/product)\/([^/]+)/.exec(path)?.[1] ?? ''));
  for (const value of [...evidence.metadata, evidence.text.slice(0, 32_768)]) {
    add('ISBN', isbn(value.trim()));
    for (const match of value.matchAll(/\bISBN(?:-1[03])?[:\s]+([\d][\d\s-]{7,21}[\dX])\b/gi))
      add('ISBN', isbn(match[1]!));
    for (const match of value.matchAll(/\b10\.\d{4,9}\/[-._;()/:a-z0-9]+/gi)) {
      let doi = match[0].replace(/[.;:]+$/, '');
      if (doi.endsWith(')') && !doi.includes('(')) doi = doi.slice(0, -1);
      add('DOI', doi);
    }
  }
  return items;
}
