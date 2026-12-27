import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { PublishingGrant, PublishingGrantInput } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import { ResourceIdentifier } from '../../resource-identifier';
import { AccountReference, InterventionIdentity } from '../intervention-identity';
import { referenceText, type GrantReview, type Place } from './contract';
import { publisherName } from './saved';

export function RecipientReview({ review }: { review: GrantReview }) {
  const { software, displayName } = review.account;
  return (
    <div className="space-y-2">
      <InterventionIdentity account={review.account} />
      {software && (
        <a
          className="ui-touch-target inline-block max-w-full text-sm underline underline-offset-4 wrap-anywhere"
          href={subjectHref(software, getLocale()).href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {software.verified ? m.publishing_verified_software() : m.footprint_software()}
          {software.label && software.label !== displayName && (
            <>
              {' '}
              · <bdi>{software.label}</bdi>
            </>
          )}
        </a>
      )}
      {review.operator && (
        <div className="text-sm">
          <span className="text-muted-foreground">{m.agent_operated_by()} </span>
          <bdi className="font-medium">{publisherName(review.operator)}</bdi>
          <AccountReference label={m.lifecycle_account_id()} id={review.operator.id} otherId={review.account.id} />
        </div>
      )}
    </div>
  );
}

export function GrantScope({
  grant,
  place,
  original = false,
}: {
  grant: Pick<PublishingGrantInput, 'actions' | 'placeId' | 'threadId' | 'expiresAt'>;
  place?: Place;
  original?: boolean;
}) {
  const locale = getLocale();
  const permissions = [
    grant.actions.includes('thread:create') && m.publishing_start(),
    grant.actions.includes('post:create') && m.publishing_reply(),
  ]
    .filter(Boolean)
    .join(' · ');
  const expiry = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(grant.expiresAt),
  );
  return (
    <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
      <p className="font-medium">{original ? m.publishing_original_permissions({ permissions }) : permissions}</p>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        {grant.placeId === PAGE_GLOBAL_CONTEXT ? (
          m.publishing_global()
        ) : (
          <>
            <a className="underline underline-offset-4" href={`/${locale}/realms/${grant.placeId}`}>
              <bdi>{place?.realm || m.publishing_realm()}</bdi>
            </a>
            {!place?.realm && <ResourceIdentifier value={grant.placeId} />}
          </>
        )}
        {grant.threadId && (
          <>
            {' '}
            ·{' '}
            <a className="underline underline-offset-4" href={`/${locale}/threads/${grant.threadId}`}>
              <bdi>{place?.title || m.publishing_thread()}</bdi>
            </a>
            {!place?.title && <ResourceIdentifier value={grant.threadId} />}
          </>
        )}
      </div>
      <time dateTime={grant.expiresAt} className="block text-muted-foreground">
        {original ? m.publishing_original_expiry({ end: expiry }) : m.access_no_start({ end: expiry })}
      </time>
    </div>
  );
}

export function ShareInvitation({ grant, reveal = false }: { grant: PublishingGrant; reveal?: boolean }) {
  const [result, setResult] = useState<'copied' | 'manual'>();
  const bot = grant.status === 'pending';
  const text = (bot ? '/connect ' : '') + referenceText(grant);
  return (
    <div className="min-w-0 text-sm">
      {(reveal || result) && (
        <>
          <p>{bot ? m.publishing_connect() : m.publishing_share()}</p>
          <code className="my-1 block select-all text-sm wrap-anywhere" dir="ltr">
            {text}
          </code>
        </>
      )}
      <Button
        className="ui-control"
        variant="outline"
        type="button"
        aria-label={
          reveal || result ? undefined : m.following_reading_copy_reference({ label: m.publishing_invitation() })
        }
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setResult('copied');
          } catch {
            setResult('manual');
          }
        }}
      >
        <Copy aria-hidden />
        {result === 'copied'
          ? m.following_reading_copied()
          : reveal
            ? m.following_reading_copy()
            : m.publishing_invitation()}
      </Button>
      {result === 'manual' && <p role="alert">{m.following_reading_copy_failed()}</p>}
    </div>
  );
}

export function grantStatus(status: PublishingGrant['status']) {
  switch (status) {
    case 'active':
      return m.access_active();
    case 'expired':
      return m.access_expired();
    case 'revoked':
      return m.publishing_revoked();
    case 'pending':
      return m.publishing_pending();
  }
}
