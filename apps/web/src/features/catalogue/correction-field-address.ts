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
