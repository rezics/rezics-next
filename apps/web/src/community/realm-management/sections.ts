export const sections = [
  'overview',
  'community',
  'bans',
  'moderation',
  'publishing',
  'classification',
  'schedule',
  'settings',
  'appearance',
  'lifecycle',
] as const;
export type Section = (typeof sections)[number];

export type RealmPermissions = { manage: boolean; bans: boolean; reports: boolean; discussions: boolean };

export function permittedSections(
  permissions: RealmPermissions,
  hasSchedule: boolean,
  hasCatalogue: boolean,
  hasClassification = false,
): Section[] {
  const { manage, bans, reports, discussions } = permissions;
  if (!manage && !bans && !reports && !discussions) return [];
  return sections.filter((section) => {
    switch (section) {
      case 'overview':
        return true;
      case 'bans':
        return bans;
      case 'moderation':
        return reports || discussions;
      case 'classification':
        return manage && hasClassification;
      case 'publishing':
        return manage && hasCatalogue;
      case 'schedule':
        return manage && hasSchedule;
      default:
        return manage;
    }
  });
}
