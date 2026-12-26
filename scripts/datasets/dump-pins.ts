// Shared by the standalone check driver and the importer-backed seed command.
import { resolve } from 'node:path';

export const CROSS_MEDIA_DUMP_CACHE_ENV = 'REZICS_DATASETS_DUMP_CACHE';
export const DEFAULT_CROSS_MEDIA_DUMP_CACHE = '/home/edge/projects/rezics/rezics-datasets/dumps';
export const BANGUMI_ARCHIVE_URL =
  'https://github.com/bangumi/Archive/releases/download/archive/dump-2026-10-20.210332Z.zip';
export const BANGUMI_ARCHIVE_SHA256 = '9fe8de272398ff4bd12994b73e25aac37cca631372383f6aadc503528623aa93';
export const VNDB_ARCHIVE_URL = 'https://dl.vndb.org/dump/vndb-db-2026-11-04.tar.zst';
export const VNDB_ARCHIVE_SHA256 = 'fadbe611c4d6475ef63a0c1861512bc9ff64d21c6c9804a988522c7c65f6fa85';
export const VNDB_ARCHIVE_TIMESTAMP = '2026-11-04 08:00:24+00';
export const DEVELOPMENT_VNDB_PIN = {
  url: VNDB_ARCHIVE_URL,
  sha256: VNDB_ARCHIVE_SHA256,
  timestamp: VNDB_ARCHIVE_TIMESTAMP,
} as const;

export function crossMediaDumpCacheRoot(env: NodeJS.ProcessEnv = process.env): string {
  return resolve(env[CROSS_MEDIA_DUMP_CACHE_ENV] || DEFAULT_CROSS_MEDIA_DUMP_CACHE);
}
