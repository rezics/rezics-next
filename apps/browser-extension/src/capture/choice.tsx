import { ArrowUpRight } from 'lucide-react';
import { identityPeers, shortenIdentifier, ShortIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { publicationId, uuid, type Candidate } from './lookup';

export const general = '00000000-0000-8000-8000-000000000000';

// Parse locally before any access prompt. Never forward a pasted URL or follow it for a lookup.
export function resource(value: string, webOrigin: string, route: 'subjects' | 'realms') {
  const input = value.trim();
  if (uuid.test(input)) return { id: input.toLowerCase() };
  const address = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
  if (route === 'realms' && address.test(input)) return { address: input.toLowerCase() };
  if (input.length > 2048 || input.startsWith('//') || input.includes('\\') || !/^(?:https?:\/\/|\/)/i.test(input))
    return;
  try {
    const url = new URL(input, webOrigin);
    if (url.origin !== webOrigin || url.username || url.password) return;
    const parts = url.pathname.split('/').slice(1);
    if (parts[0] !== route && /^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(parts[0] ?? '')) parts.shift();
    if (parts[0] !== route) return;
    if (parts[1] && uuid.test(parts[1])) return { id: parts[1].toLowerCase() };
    if (route === 'realms' && parts[1] === 'by-address' && parts[2] && address.test(parts[2]))
      return { address: parts[2].toLowerCase() };
  } catch {
    return;
  }
}

export function realmTarget(value: string, origin: string) {
  const target = resource(value, origin, 'realms');
  if (target?.address) return { address: target.address };
  if (target?.id && publicationId.test(target.id) && target.id !== general) return { realm: target.id };
}

export function Reference({ id, peers, label }: { id: string; peers?: readonly string[]; label: string }) {
  return (
    <ShortIdentifier
      value={id}
      peers={peers}
      label={label}
      labels={{ copy: 'Copy reference', copied: 'Copied', failed: 'Copy this reference manually' }}
    />
  );
}

export function Open({ href, children }: { href: string; children: string }) {
  return (
    <a
      className={buttonVariants({ size: 'sm', variant: 'outline', className: 'ui-control-sm clip-open' })}
      href={href}
      rel="noreferrer noopener"
      target="_blank"
    >
      {children}
      <ArrowUpRight aria-hidden />
    </a>
  );
}

export function NewKnowledgeNote({ origin, id }: { origin: string; id: string }) {
  if (id && !uuid.test(id)) return <p>Check the linked Subject before opening a note.</p>;
  return (
    <Open href={origin + '/en/knowledge/new' + (id ? '?subjectId=' + id : '')}>
      {id ? 'New notebook note' : 'New private memo'}
    </Open>
  );
}

export function Choices({
  origin,
  kind,
  matches,
  action,
  choose,
}: {
  origin: string;
  kind: 'Subject' | 'Realm';
  matches: Candidate[];
  action: string;
  choose: (choice: Candidate, tie: boolean) => void;
}) {
  const peers = identityPeers(
    matches,
    (item) => item.id,
    (item) => [item.label, item.details],
  );
  return matches.map((item) => {
    const tie = !item.label || peers.has(item.id);
    const path = kind === 'Subject' ? '/en/subjects/' : '/en/realms/';
    const label = item.label || kind;
    return (
      <div className="clip-choice" key={item.id}>
        <div className="min-w-0">
          <a
            aria-label={[label, item.details].filter(Boolean).join(' · ')}
            href={origin + path + item.id}
            target="_blank"
            rel="noreferrer noopener"
          >
            <strong dir="auto">{label}</strong> <ArrowUpRight className="inline size-3" aria-hidden />
          </a>{' '}
          {tie && <Reference id={item.id} peers={peers.get(item.id)} label={kind} />}
          {item.details && (
            <span className="clip-choice-details" dir="auto">
              {item.details}
            </span>
          )}
        </div>
        <Button
          className="ui-control-sm"
          type="button"
          size="sm"
          variant="outline"
          aria-label={
            action +
            ' ' +
            [label, item.details, tie && shortenIdentifier(item.id, peers.get(item.id))].filter(Boolean).join(' · ')
          }
          onClick={() => choose(item, tie)}
        >
          {action}
        </Button>
      </div>
    );
  });
}
