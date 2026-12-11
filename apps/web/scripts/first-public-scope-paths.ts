/** Active first-public Web paths. Closed financial Commerce is excluded; historical IDs stay stable. */
export const FIRST_PUBLIC_SCOPE_PATHS = [
  { id: 'W01', job: 'All public pages → localized shell → navigate on phone and desktop', auth: 'anonymous' },
  { id: 'W02', job: 'Public Subject → each released work, release and agent reader', auth: 'anonymous' },
  { id: 'W03', job: 'Subject → Editions → next native page → exact Edition → return', auth: 'anonymous' },
  { id: 'W04', job: 'Subject → Contents → next native page → child → return', auth: 'anonymous' },
  { id: 'W05', job: 'Subject → Cast → Character → return to the same cast page', auth: 'anonymous' },
  { id: 'W06', job: 'Subject → Crew → qualified Person or Organization credit → return', auth: 'anonymous' },
  { id: 'W07', job: 'Person or Character → credited works → exact work → multilingual return', auth: 'anonymous' },
  { id: 'W08', job: 'Subject → Relations or graph → exact related item → return', auth: 'anonymous' },
  { id: 'W09', job: 'Subject → Details → competing sourced facts → immutable history', auth: 'anonymous' },
  { id: 'W10', job: 'Public agent or handle → its single canonical profile and Subject', auth: 'anonymous' },
  { id: 'W11', job: 'Signed-out Home → native mixed public discovery → Subject', auth: 'anonymous' },
  {
    id: 'W12',
    job: 'Signed-in Home → Following or Continue item → act → return after session replacement',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-home-account-actions.host.test.ts',
  },
  {
    id: 'W13',
    job: 'Home → kind, exact Space and question Context selection → next or retry',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-home-filters.host.test.ts',
  },
  {
    id: 'W14',
    job: 'Library → profile or state shelf → bounded filters → Subject → return',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-personal.host.test.ts',
  },
  {
    id: 'W15',
    job: 'Library → private labels → create or edit → read back the same label',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-personal.host.test.ts',
  },
  {
    id: 'W16',
    job: 'New curated Collection → add or transfer occurrences → review exact members',
    auth: 'signed-in',
    nativeHost: 'tests/native/native-curated-collections.host.test.ts',
  },
  {
    id: 'W17',
    job: 'Built-in dynamic Collection → filters → native continuation → Subject',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-personal.host.test.ts',
  },
  {
    id: 'W18',
    job: 'Owned Collection → explicit publication → anonymous public reader and ItemList',
    auth: 'mixed',
  },
  {
    id: 'W19',
    job: 'Subject or Library → progress session → update → current readback and return',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-personal.host.test.ts',
  },
  {
    id: 'W20',
    job: 'Library → copies or holdings → edit → resolve newer reading → save and undo',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-personal.host.test.ts',
  },
  {
    id: 'W21',
    job: 'Following → bounded targets → inspect admitted destination → follow or stop → readback',
    auth: 'signed-in',
    nativeHost: 'tests/native/native-following.host.test.ts',
  },
  {
    id: 'W22',
    job: 'Private destination → sign-up or sign-in → safe return → sign-out',
    auth: 'signed-in',
    nativeHost: 'tests/native/native-auth-security.host.test.ts',
  },
  {
    id: 'W23',
    job: 'Auth request → consent → approve or decline → current caller return',
    auth: 'signed-in',
    nativeHost: 'tests/native/external-client-consent.host.test.ts',
  },
  {
    id: 'W24',
    job: 'Security settings → step-up → change credential → renewed session',
    auth: 'signed-in',
    nativeHost: 'tests/native/native-auth-security.host.test.ts',
  },
  {
    id: 'W25',
    job: 'Settings → profile, reading or privacy preference → save → replacement or deletion recovery',
    auth: 'signed-in',
    nativeHost: 'tests/native/first-public-personal.host.test.ts',
  },
  {
    id: 'W26',
    job: 'Admitted personal page → upload completion or download → current caller result',
    auth: 'signed-in',
    nativeHost: 'tests/native/private-library-archive-restore.host.test.ts',
  },
  {
    id: 'W29',
    job: 'Global discussions → thread → post or reply → current native conversation and history',
    auth: 'mixed',
  },
  {
    id: 'W30',
    job: 'Subject → Global standard rating or review → explicit write → current native readback',
    auth: 'signed-in',
    nativeHost: 'tests/native/subject-rating.host.test.ts',
  },
  {
    id: 'W31',
    job: 'Realm or Space → current public home → admitted membership or appearance action → readback',
    auth: 'mixed',
  },
  {
    id: 'W32',
    job: 'Readable content → report → owner resolution → affected-author receipt and appeal',
    auth: 'signed-in',
    nativeHost: 'tests/native/native-moderation.host.test.ts',
  },
  {
    id: 'W33',
    job: 'Signed-in Inbox → reply, mention or moderation notice → current destination and preference',
    auth: 'signed-in',
    nativeHost: 'tests/native/native-notifications.host.test.ts',
  },
  {
    id: 'W34',
    job: 'Configured static Zone address → localized routed page → native browser return',
    auth: 'anonymous',
  },
  {
    id: 'W35',
    job: 'Anonymous page → canonical, sharing and JSON-LD → robots and every eligible sitemap shard',
    auth: 'anonymous',
  },
  {
    id: 'W36',
    job: 'Books → canonical Book, Series and Edition discovery → public reader → exact-type personal shelf',
    auth: 'mixed',
    nativeHost: 'tests/native/book-catalogue-journey.host.test.ts',
  },
  {
    id: 'W37',
    job: 'Studio → nested hosted Book drafts → exact publication → public chapters → progress and Continue',
    auth: 'mixed',
    nativeHost: 'tests/native/hosted-book-journey.host.test.ts',
  },
  {
    id: 'W38',
    job: 'Private nested notebook → Subject attachment → exact public revision → reuse into another notebook',
    auth: 'mixed',
    nativeHost: 'tests/native/knowledge-journey.host.test.ts',
  },
] as const;

export type PathId = (typeof FIRST_PUBLIC_SCOPE_PATHS)[number]['id'];
export type PathAuth = (typeof FIRST_PUBLIC_SCOPE_PATHS)[number]['auth'];
export type PathStatus = 'PASS' | 'FAIL' | 'FAIL-unreached';

export function firstPublicAcceptanceCommand(path: { id: PathId; nativeHost: string }): string[] {
  const command = ['bun', 'apps/web/scripts/check.ts', '--host'];
  if (path.id === 'W13') return ['env', 'NATIVE_WEB_HOME_FILTERS_ONLY=1', ...command, path.nativeHost];
  if (path.id === 'W17')
    return [
      'env',
      'NATIVE_WEB_COLLECTION_FILTERS=1',
      'NATIVE_WEB_BUNDLED_CLIENT=prebuild',
      ...command,
      '--test-name-pattern',
      '^W17',
      path.nativeHost,
    ];
  return [...command, path.nativeHost];
}
