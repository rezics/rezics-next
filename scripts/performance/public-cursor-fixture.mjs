// Capture a single uncursored page on the verified reference before testing two smaller pages.
const [origin] = process.argv.slice(2);
if (!origin) throw Error('Supply the isolated reference Kernel origin');
let order;
for (const languages of [['en'], ['zh-Hant', 'en']]) {
  const response = await fetch(new URL('/v1/subjects:search', origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept-Language': languages.join(',') },
    body: JSON.stringify({ representation: 'discovery-v1', languages, sort: 'id', limit: 6 }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 200) throw Error('Reference cursor population unavailable');
  const { hits } = await response.json();
  if (!Array.isArray(hits) || hits.length !== 6) throw Error('Reference requires six eligible hits');
  const keys = hits.map(({ key }) => [key.owner, key.kind, key.id]);
  for (const [index, key] of keys.entries()) {
    const previous = keys[index - 1];
    if (key.some((field) => typeof field !== 'string' || !field) ||
        (previous && (previous[2] > key[2] || (previous[2] === key[2] && previous[1] >= key[1]))))
      throw Error('Expected distinct keys in public ID order');
  }
  const result = JSON.stringify(keys);
  if (order && order !== result) throw Error('Use a reference with the same public ID order in both languages');
  order = result;
}
console.log(order);
