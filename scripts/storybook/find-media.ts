import { parseArgs } from 'node:util';

const usage = `bun run storybook:media <provider> <query> [--limit 1..20]

  bangumi novel | manga | anime | game     Ranked covers
  bangumi subject <subject-id>             Cover for one work
  bangumi characters <subject-id>          Character portraits for one work
  openlibrary "fantasy"                    Random books by subject
  openverse "mountain castle"              CC0 or public domain mark
  cleveland dragon                         CC0 museum art
  met 45434                                The Met open access object by ID
  picsum rezics                            Resolve a seed to a photo ID
  wallhaven scenery                        Random SFW anime wallpapers
  freetogame fantasy                       Game thumbnails by category
  tvmaze 1                                 Posters and backgrounds by series ID
  openverse-audio waterfall                CC0 field recording candidates
  nasa-video moon                          Video asset manifests
  gltf fox                                 Khronos GLB samples by name or tag

Requests one public metadata page and prints up to five candidates by default.
Check the original work, license and hosting terms before using a result.`;

async function metadata(endpoint: string, params: Record<string, string> = {}): Promise<unknown> {
  const url = new URL(endpoint);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'rezics/storybook-media (https://github.com/rezics/rezics-next)',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`${url.hostname} returned HTTP ${response.status}`);
  }

  // Some catalogues return the complete cast or category regardless of the requested count.
  const bytes = new Uint8Array(2 * 1024 * 1024);
  let size = 0;
  for await (const chunk of response.body) {
    if (chunk.byteLength > bytes.length - size) throw new Error('Metadata exceeds 2 MiB. Narrow the query.');
    bytes.set(chunk, size);
    size += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
  } catch {
    throw new Error(`${url.hostname} returned invalid JSON`);
  }
}

type Row = Record<string, unknown>;

function record(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {};
}

function text(value: unknown) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^<>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 240);
}

function link(value: unknown) {
  const url = typeof value === 'string' && value.length <= 2048 && URL.parse(value);
  return url && url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
}

function numericId(value: string | undefined) {
  if (!value || !/^[1-9]\d{0,11}$/.test(value)) throw new Error('Expected a positive numeric ID.');
  return value;
}

type Candidate = {
  kind?: 'audio' | 'video-manifest' | 'model';
  id: unknown;
  title: unknown;
  source: unknown;
  url: unknown;
  creator?: unknown;
  license?: unknown;
  width?: unknown;
  height?: unknown;
};

async function search(provider: string, query: string, subject: string | undefined, limit: string) {
  function select(terms: string, rows: unknown, project: (row: Row) => Candidate | undefined) {
    if (!Array.isArray(rows)) throw new Error('Expected a list of records from the provider.');
    const candidates = [];
    for (const row of rows) {
      const candidate = project(record(row));
      if (!candidate || candidate.id == null) continue;
      const source = link(candidate.source);
      const url = link(candidate.url);
      const id = String(candidate.id);
      if (!source || !url || !/^[a-z0-9][a-z0-9:_. -]{0,199}$/i.test(id)) continue;
      const width = Number(candidate.width);
      const height = Number(candidate.height);
      candidates.push({
        kind: candidate.kind ?? 'image',
        id: `${provider}:${id}`,
        title: text(candidate.title) || id,
        source,
        url,
        creator: text(candidate.creator) || null,
        license: text(candidate.license) || null,
        ...(Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
          ? { width, height }
          : {}),
      });
      if (candidates.length === Number(limit)) break;
    }
    return { provider, terms, candidates };
  }

  switch (provider) {
    case 'bangumi': {
      const categories = {
        novel: { type: '1', cat: '1002' },
        manga: { type: '1', cat: '1001' },
        anime: { type: '2' },
        game: { type: '4' },
      };
      const base = 'https://api.bgm.tv/v0/subjects';
      let rows: unknown;
      if (query === 'characters') rows = await metadata(`${base}/${numericId(subject)}/characters`);
      else if (query === 'subject') rows = [await metadata(`${base}/${numericId(subject)}`)];
      else {
        if (!Object.hasOwn(categories, query)) throw new Error(usage);
        const filter = categories[query as keyof typeof categories];
        rows = record(await metadata(base, { ...filter, sort: 'rank', limit })).data;
      }
      const kind = query === 'characters' ? 'character' : 'subject';
      return select('https://bangumi.tv/about/copyright', rows, (r) => {
        const url = link(record(r.images).large);
        if (!r.id || r.nsfw || !url || url.includes('/no_icon_')) return;
        return { id: `${kind}:${r.id}`, title: r.name_cn || r.name, source: `https://bgm.tv/${kind}/${r.id}`, url };
      });
    }
    case 'openlibrary': {
      const data = await metadata('https://openlibrary.org/search.json', {
        q: `subject:${JSON.stringify(query)} AND cover_i:[* TO *]`,
        fields: 'key,title,cover_i',
        sort: 'random',
        limit,
      });
      return select('https://openlibrary.org/dev/docs/api/covers', record(data).docs, (r) => ({
        id: r.cover_i,
        title: r.title,
        source: `https://openlibrary.org/${String(r.key).replace(/^\//, '')}`,
        url: `https://covers.openlibrary.org/b/id/${r.cover_i}-L.jpg?default=false`,
      }));
    }
    case 'openverse-audio':
    case 'openverse': {
      const audio = provider === 'openverse-audio';
      const data = await metadata('https://api.openverse.org/v1/' + (audio ? 'audio/' : 'images/'), {
        q: query,
        ...(audio ? { source: 'freesound', license: 'cc0' } : { license: 'cc0,pdm' }),
        page_size: limit,
        format: 'json',
      });
      return select('https://openverse.org/about', record(data).results, (r) => {
        if (r.mature || (r.license !== 'cc0' && (audio || r.license !== 'pdm'))) return;
        if (audio && (r.source !== 'freesound' || r.category === 'music')) return;
        // Wikimedia records can append hidden translations in QuickStatements syntax.
        return {
          id: r.id,
          ...(audio && { kind: 'audio' as const }),
          title: text(r.title).split(/ (?:title|label) QS:/u)[0],
          source: r.foreign_landing_url,
          url: r.url,
          creator: r.creator,
          license: r.license_url || r.license,
          width: r.width,
          height: r.height,
        };
      });
    }
    case 'cleveland': {
      const data = await metadata('https://openaccess-api.clevelandart.org/api/artworks/', {
        q: query,
        has_image: '1',
        cc0: '1',
        limit,
      });
      return select('https://www.clevelandart.org/open-access', record(data).data, (r) => {
        if (r.share_license_status !== 'CC0') return;
        const image = record(record(r.images).web);
        return {
          id: r.id,
          title: r.title,
          source: r.url,
          url: image.url,
          license: r.share_license_status,
          width: image.width,
          height: image.height,
          creator: Array.isArray(r.creators)
            ? r.creators.map((item) => text(record(item).description)).join(', ')
            : undefined,
        };
      });
    }
    case 'met': {
      const object = await metadata(
        `https://collectionapi.metmuseum.org/public/collection/v1/objects/${numericId(query)}`,
      );
      return select('https://www.metmuseum.org/policies/image-resources', [object], (r) => {
        if (r.isPublicDomain !== true) return;
        return {
          id: r.objectID,
          title: r.title,
          source: r.objectURL,
          url: r.primaryImage,
          creator: r.artistDisplayName,
          license: 'CC0',
        };
      });
    }
    case 'picsum': {
      if (query === '.' || query === '..') throw new Error('Expected a photo seed.');
      const data = await metadata(`https://picsum.photos/seed/${encodeURIComponent(query)}/info`);
      return select('https://picsum.photos/', [data], (r) => ({
        id: r.id,
        title: `Photo ${r.id}`,
        source: r.url,
        url: r.download_url,
        creator: r.author,
        width: r.width,
        height: r.height,
      }));
    }
    case 'wallhaven': {
      const data = await metadata('https://wallhaven.cc/api/v1/search', {
        q: query,
        categories: '010',
        purity: '100',
        sorting: 'random',
      });
      return select('https://wallhaven.cc/terms', record(data).data, (r) =>
        r.purity === 'sfw'
          ? {
              id: r.id,
              title: `${query} · ${r.id}`,
              source: r.url,
              url: r.path,
              width: r.dimension_x,
              height: r.dimension_y,
            }
          : undefined,
      );
    }
    case 'freetogame': {
      const data = await metadata('https://www.freetogame.com/api/games', { category: query });
      return select('https://www.freetogame.com/api-doc', data, (r) => ({
        id: r.id,
        title: r.title,
        source: r.freetogame_profile_url,
        url: r.thumbnail,
      }));
    }
    case 'nasa-video': {
      const data = await metadata('https://images-api.nasa.gov/search', {
        q: query,
        media_type: 'video',
        page_size: limit,
      });
      return select(
        'https://www.nasa.gov/nasa-brand-center/images-and-media/',
        record(record(data).collection).items,
        (r) => {
          const video = record(Array.isArray(r.data) ? r.data[0] : undefined);
          if (video.media_type !== 'video' || typeof video.nasa_id !== 'string') return;
          return {
            kind: 'video-manifest',
            id: video.nasa_id,
            title: video.title,
            creator: video.photographer || video.center,
            source: 'https://images.nasa.gov/details/' + encodeURIComponent(video.nasa_id),
            url: r.href,
          };
        },
      );
    }
    case 'gltf': {
      const repository = 'KhronosGroup/glTF-Sample-Assets';
      const base = 'https://raw.githubusercontent.com/' + repository + '/main/Models/';
      const rows = await metadata(base + 'model-index.json');
      return select('https://github.com/' + repository, rows, (r) => {
        const binary = record(r.variants)['glTF-Binary'];
        const name = text(r.name);
        if (typeof binary !== 'string' || !/^[\w.-]+\.glb$/i.test(binary) || !/^[\w-]+$/.test(name)) return;
        const tags = Array.isArray(r.tags) ? r.tags.map(text) : [];
        if (![name, text(r.label), ...tags].some((term) => term.toLowerCase().includes(query.toLowerCase()))) return;
        return {
          kind: 'model',
          id: name,
          title: r.label || name,
          source: 'https://github.com/' + repository + '/tree/main/Models/' + name,
          url: base + name + '/' + binary,
        };
      });
    }
    case 'tvmaze': {
      const source = `https://www.tvmaze.com/shows/${numericId(query)}`;
      const data = await metadata(`https://api.tvmaze.com/shows/${query}/images`);
      return select('https://www.tvmaze.com/api', data, (r) => {
        const image = record(record(r.resolutions).original);
        return { id: r.id, title: r.type, source, url: image.url, width: image.width, height: image.height };
      });
    }
    default:
      throw new Error(usage);
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { limit: { type: 'string', default: '5' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const [provider, query, subject, ...rest] = positionals.map((s) => s.trim());
  if (!provider || !query || query.length > 120 || rest.length) throw new Error(usage);
  const needsSubject = provider === 'bangumi' && (query === 'subject' || query === 'characters');
  if (needsSubject !== (subject !== undefined)) throw new Error(usage);
  if (!/^(?:[1-9]|1[0-9]|20)$/.test(values.limit)) throw new Error('--limit must be an integer from 1 to 20.');
  const result = await search(provider, query, subject, values.limit);
  console.log(JSON.stringify(result, null, 2));
}

try {
  await main();
} catch (error) {
  console.error('storybook:media:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
