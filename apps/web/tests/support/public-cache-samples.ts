import realm from '../../src/kernel/recorded/realm.json';
import address from '../../src/kernel/recorded/realm-address.json';
import agent from '../../src/kernel/recorded/agent-page.json';
import collection from '../../src/kernel/recorded/library-collection.json';
import thread from '../../src/kernel/recorded/thread.json';
import { threadSlug } from '../../src/threads/thread-href.ts';

const threadPath = `/en/threads/${thread.thread.id}/${threadSlug(thread.thread.title)}`;
const agentPath = `/en/@${agent.handle}`;

export const publicCacheSamples: Record<string, string> = {
  '/': '/en/',
  '/search': '/en/search?q=The',
  '/realms/$id': `/en/realms/${realm.realm.realmId}`,
  '/realms/by-address/$address': `/en/realms/by-address/${address.address}`,
  '/threads/$id_/$slug': threadPath,
  '/@{$handle}': agentPath,
  '/@{$handle}_/$view': '/en/@helper/reviews',
  '/books': '/en/books',
  '/catalogue/': '/en/catalogue/',
  '/collections/': '/en/collections/',
  '/collections/$id': `/en/collections/${collection.collection.id}`,
};

export const publicCacheGrowthSample = `${threadPath}?cache-test=recorded`;
