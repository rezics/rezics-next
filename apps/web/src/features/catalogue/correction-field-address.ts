export function correctionFieldId(property: string) {
  return 'correction-field-' + property;
}

export function correctionFieldFragment(fragment: string) {
  return /^#(correction-field-[A-Za-z0-9_.:-]{1,256})$/.exec(fragment)?.[1];
}

/** A contextual visit has its own grammar. Only replace a previous bare field anchor. */
export function profileFieldTarget(href: string) {
  const start = href.indexOf('#');
  const base = start === -1 ? href : href.slice(0, start);
  const bare = !base.includes('?') && (start === -1 || !!correctionFieldFragment(href.slice(start)));
  return (property: string) => {
    const fragment = '#' + correctionFieldId(property);
    return bare && correctionFieldFragment(fragment) ? base + fragment : href;
  };
}

export type CorrectionTask = 'facts' | 'classification' | 'relations' | 'base';

export function correctionTaskId(task: CorrectionTask) {
  return 'correction-task-' + task;
}

export function correctionTaskFragment(hash: string) {
  return /^#?(correction-task-(?:facts|classification|relations|base))$/.exec(hash)?.[1];
}

/** Only omit this local focus fragment from an editor's existing visit parser. Preserve the complete query. */
export function specialistVisitHash(hash: string) {
  return correctionTaskFragment(hash) ? '' : hash;
}

export function correctionTaskTarget(href: string, task: CorrectionTask) {
  const fragment = href.indexOf('#');
  if (fragment !== -1 && !correctionTaskFragment(href.slice(fragment))) return href;
  return (fragment === -1 ? href : href.slice(0, fragment)) + '#' + correctionTaskId(task);
}
