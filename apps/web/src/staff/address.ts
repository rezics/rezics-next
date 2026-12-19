export type StaffView = 'overview' | 'claims' | 'accounts' | 'permissions' | 'audit' | 'tasks';
export type StaffAddress = { view?: StaffView; q?: string; targetId?: string; reportId?: string };
export const auditTarget = /^(?:[a-z0-9_-]{1,64}|sha256:[0-9a-f]{64})$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function staffAddress(search: Record<string, unknown>): StaffAddress {
  const { view, q, targetId, reportId } = search;
  if (view === 'accounts' || view === 'permissions') {
    const value = typeof q === 'number' && Number.isSafeInteger(q) ? String(q) : q;
    return typeof value === 'string' && value.trim() && value.length <= 128 ? { view, q: value.trim() } : { view };
  }
  if (view === 'claims') return { view };
  if (view === 'tasks') return typeof reportId === 'string' && uuid.test(reportId) ? { view, reportId } : { view };
  if (view === 'audit')
    return typeof targetId === 'string' && auditTarget.test(targetId) ? { view, targetId } : { view };
  return {};
}

export function staffHref(address: StaffAddress) {
  const search = new URLSearchParams(address).toString();
  return search ? `/platform/staff?${search}` : '/platform/staff';
}

/** Dedicated operator screens. Keep reporter, recipient and local management visits in their own workspace. */
export function staffRoute(path: string) {
  switch (path) {
    case '/platform/staff':
      return 'staff';
    case '/moderation/workbench':
      return 'moderation';
    case '/moderation/catalogue':
      return 'catalogue';
    case '/review/account-verifications':
      return 'verification';
    case '/imports/review':
      return 'imports';
    case '/catalogue/definitions/publish':
      return 'publication';
    case '/platform/exposure':
      return 'exposure';
  }
  if (/^\/realms\/[^/]+\/claims$/.test(path)) return 'claims';
  if (/^\/platform\/accounts\/[^/]+(?:\/erasure)?$/.test(path)) return 'accounts';
  if (/^\/moderation\/(?:cases|publication-signals)\/[^/]+$/.test(path)) return 'moderation';
  return null;
}
