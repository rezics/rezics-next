import { isCataloguePropertyList } from './catalogue-properties.ts';
import { timingSafeEqual } from 'node:crypto';
import { ConfigError } from '../commerce/config.ts';
import { isAdmittedSearchPrefix } from './consumer-name.ts';
import { isBookRankLifetime, type BookRankReceiverKeys } from './book-rank-receiver.ts';

type SearchEnvironment = { readonly [name: string]: string | undefined };

export type SearchConfig = {
  url: string;
  prefix: string;
  primaryShards?: number;
  subjectAckProtocol?: 1;
  subjectSubscriptionProtocol?: 1;
  catalogueProperties?: readonly string[];
  discoveryShardCheckpoint?: true;
  provisionBookRank?: true;
  homeOrderedView?: true;
};

/** `undefined` when search is not configured. The URL and prefix are refused by name. */
export function readSearchConfig(env: SearchEnvironment): SearchConfig | undefined {
  const url = env.OPENSEARCH_URL;
  if (!url) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ConfigError('OPENSEARCH_URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new ConfigError('OPENSEARCH_URL');
  const prefix = env.KERNEL_SEARCH_PREFIX ?? 'rezics-';
  if (!isAdmittedSearchPrefix(prefix)) throw new ConfigError('KERNEL_SEARCH_PREFIX');
  const shardSetting = env.KERNEL_SEARCH_PRIMARY_SHARDS;
  const primaryShards = shardSetting === undefined ? undefined : Number(shardSetting);
  if (shardSetting !== undefined && (!/^[1-9][0-9]*$/.test(shardSetting) || !Number.isSafeInteger(primaryShards))) {
    throw new ConfigError('KERNEL_SEARCH_PRIMARY_SHARDS');
  }
  const catalogueProperties = env.KERNEL_SEARCH_CATALOGUE_PROPERTIES?.split(',').sort();
  if (catalogueProperties && !isCataloguePropertyList(catalogueProperties))
    throw new ConfigError('KERNEL_SEARCH_CATALOGUE_PROPERTIES');
  function enabled(name: string) {
    const value = env[name];
    if (value !== undefined && value !== '0' && value !== '1') throw new ConfigError(name);
    return value === '1';
  }
  return {
    url,
    prefix,
    ...(primaryShards === undefined ? {} : { primaryShards }),
    ...((primaryShards ?? 1) === 1 && readBookRankReceiverKeys(env) && { provisionBookRank: true }),
    ...(catalogueProperties && { catalogueProperties }),
    ...(enabled('KERNEL_SEARCH_SUBJECT_ACK_PROTOCOL') ? { subjectAckProtocol: 1 } : {}),
    ...(enabled('KERNEL_SEARCH_SUBJECT_SUBSCRIPTION_PROTOCOL') ? { subjectSubscriptionProtocol: 1 } : {}),
    ...(enabled('KERNEL_SEARCH_DISCOVERY_SHARD_CHECKPOINT') ? { discoveryShardCheckpoint: true } : {}),
    ...(enabled('KERNEL_SEARCH_HOME_ORDERED_VIEW') ? { homeOrderedView: true } : {}),
  };
}

/** Match the packaged receiver and keep key material out of the general Search configuration. */
export function readBookRankReceiverKeys(env: SearchEnvironment): BookRankReceiverKeys | undefined {
  const requestKey = env.REZICS_BOOK_RANK_REQUEST_KEY;
  const receiptKey = env.REZICS_BOOK_RANK_RECEIPT_KEY;
  const hexKey = /^[0-9a-f]{64}$/i;
  if (!requestKey || !receiptKey || !hexKey.test(requestKey) || !hexKey.test(receiptKey)) return;
  const request = Buffer.from(requestKey, 'hex');
  const receipt = Buffer.from(receiptKey, 'hex');
  if (!timingSafeEqual(request, receipt)) return { request, receipt };
}

export function configuredBookRankLifetime(
  env: SearchEnvironment,
  search: SearchConfig | undefined,
): string | undefined {
  const lifetime = env.REZICS_BOOK_RANK_LIFETIME_DOMAIN;
  if (search?.provisionBookRank && search.prefix.endsWith('-') && isBookRankLifetime(lifetime)) return lifetime;
}
