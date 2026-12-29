import { QueryClientContext } from '@tanstack/react-query';
import { useContext } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, isShopSubject } from './address';
import { useDestinations } from './menu-destinations';

type SubjectEntry = { viewer: string; subjectId: string; className: string };

// This private check reads only the viewer's allowed actions. Wallet loads the actual offers after navigation.
export function SubjectShopEntry(props: SubjectEntry) {
  const client = useContext(QueryClientContext);
  return client && isShopSubject(props.subjectId) ? <AdmittedSubjectEntry {...props} /> : null;
}

function AdmittedSubjectEntry({ viewer, subjectId, className }: SubjectEntry) {
  const { destinations, pending, locale } = useDestinations(viewer);
  if (pending || !destinations?.some((entry) => entry.kind === 'wallet')) return null;
  const href = economyHref(locale, { kind: 'wallet', search: { shopSubject: subjectId } });
  return (
    <a className={className} href={href + '#wallet-shop'}>
      {m.economy_shop_find_offers()}
    </a>
  );
}
