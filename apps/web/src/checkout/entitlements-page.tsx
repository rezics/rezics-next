import { BuyerHistoryControls } from './buyer-history-controls';
import type { BuyerHistoryNavigation } from './buyer-history-visit';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import { ContentItem } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import type { BuyerEntitlement, BuyerEntitlementsPage, EntitlementsRead } from './entitlements';
import { entitlementHistoryRepairHref } from './entitlement-history-address';
import { subjectCover } from './subject-cover';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { historyScope } from './offer-identity';
import { BuyerDirectory } from './buyer-layout';

export function hasActiveAccess(record: BuyerEntitlement) {
  return record.active && record.revokedAt === null && record.revokeReason === null;
}

export function EntitlementStatus({ record }: { record: BuyerEntitlement }) {
  return (
    <Badge className="h-auto max-w-full whitespace-normal" variant={hasActiveAccess(record) ? 'secondary' : 'outline'}>
      {hasActiveAccess(record) ? m.entitlements_active() : m.entitlements_revoked()}
    </Badge>
  );
}

export function EntitlementTime({ value, locale }: { value: string; locale: string }) {
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(value))}
    </time>
  );
}

export function EntitlementsAddressRecovery({
  locale,
  history = {},
}: {
  locale: string;
  history?: PurchaseHistoryPosition | undefined;
}) {
  return (
    <BuyerDirectory list="entitlements" locale={locale} history={history}>
      <Alert className="mt-5" role="alert">
        <AlertDescription className="space-y-4">
          <p>{m.buyer_entitlements_address_invalid()}</p>
          <a
            href={entitlementHistoryRepairHref(locale, history)}
            className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          >
            {m.buyer_entitlements_address_first_page()}
          </a>
        </AlertDescription>
      </Alert>
    </BuyerDirectory>
  );
}

export function EntitlementsState({
  kind,
  locale,
  retry,
  history = {},
}: {
  kind: Exclude<EntitlementsRead<never>['kind'], 'ready'>;
  history?: PurchaseHistoryPosition | undefined;
  locale: string;
  retry?: () => void;
}) {
  const message =
    kind === 'denied'
      ? m.entitlements_denied()
      : kind === 'preparing'
        ? m.entitlements_preparing()
        : kind === 'cursor-error'
          ? m.entitlements_cursor_error()
          : m.entitlements_unavailable();
  return (
    <Alert className="mt-5" role={kind === 'preparing' ? 'status' : 'alert'}>
      <AlertDescription className="space-y-4">
        <p>{message}</p>
        {kind === 'cursor-error' ? (
          <a
            href={purchaseHistoryHref(locale, 'entitlements', { ...history, entitlementsCursor: undefined })}
            className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          >
            {m.buyer_history_first()}
          </a>
        ) : null}
        {retry || (kind !== 'denied' && kind !== 'cursor-error') ? (
          <Button className="ui-control" variant="outline" onClick={retry ?? (() => window.location.reload())}>
            {m.buyer_history_retry()}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export function EntitlementsPage({
  page,
  locale,
  retry,
  history = {},
  navigation,
}: {
  page: BuyerEntitlementsPage;
  locale: string;
  retry?: () => void;
  navigation?: BuyerHistoryNavigation | undefined;
  history?: PurchaseHistoryPosition | undefined;
}) {
  const rows =
    page.kind === 'ready'
      ? page.data.entitlements.map((record) => ({
          ...record,
          ...subjectCover(locale, record.targetSubjectId, m.entitlements_hidden_subject(), record.summary),
        }))
      : [];
  const granted = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' });
  const scopes = rows.map(historyScope);
  const peers = identityPeers(
    rows,
    (row) => row.orderId,
    (row, index) => [
      row.subject.title,
      scopes[index],
      hasActiveAccess(row),
      granted.format(new Date(row.grantedAt)),
      row.revokeReason,
    ],
  );
  const repeat = rows.length >= 5;
  const controls = (footer = false) =>
    page.kind === 'ready' && (
      <BuyerHistoryControls
        list="entitlements"
        locale={locale}
        history={history}
        footer={footer}
        next={page.data.next}
        navigation={navigation}
        label={m.entitlements_pagination()}
      />
    );
  return (
    <BuyerDirectory list="entitlements" locale={locale} history={history}>
      {controls()}
      {page.kind !== 'ready' ? (
        <EntitlementsState kind={page.kind} locale={locale} history={history} {...(retry ? { retry } : {})} />
      ) : page.data.entitlements.length === 0 ? (
        <EmptyState
          density="compact"
          title={history.entitlementsCursor || page.data.next ? m.entitlements_page_empty() : m.entitlements_empty()}
        />
      ) : (
        <ul className="min-w-0 divide-y divide-border [overflow-wrap:anywhere]">
          {rows.map((record, index) => {
            const { subject, cover } = record;
            const scope = scopes[index];
            const repeated = rows.some((row) => row.id !== record.id && row.subject.title === subject.title);
            const matches = peers.get(record.orderId);
            return (
              <ContentItem
                className="[&_[data-content-item-link]:focus]:outline-2 [&_[data-content-item-link]:focus]:outline-ring"
                key={record.id}
                data-entitlement-id={record.id}
                primaryLinkDataSlot="access-record"
                title={subject.title}
                {...(repeated || matches
                  ? {
                      primaryLinkLabel: [
                        subject.title,
                        scope,
                        matches && shortenIdentifier(record.orderId, matches),
                        hasActiveAccess(record) ? m.entitlements_active() : m.entitlements_revoked(),
                        granted.format(new Date(record.grantedAt)),
                        record.revokeReason &&
                          (record.revokeReason === 'refund' ? m.entitlements_refund() : m.entitlements_dispute()),
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    }
                  : {})}
                {...(record.summary?.label ? { titleLang: record.summary.label.language } : {})}
                headingLevel={2}
                href={purchaseHistoryHref(locale, `entitlements/${record.id}`, history)}
                visual={<Cover subject={subject} cover={cover} size="xs" src={coverSrc} decorative />}
                state={<EntitlementStatus record={record} />}
                metadata={
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                    <p>
                      <span className="text-muted-foreground">{m.entitlements_granted()}</span>{' '}
                      <EntitlementTime value={record.grantedAt} locale={locale} />
                    </p>
                    {scope && <p>{scope}</p>}
                    {matches && (
                      <ResourceIdentifier value={record.orderId} peers={matches} label={m.order_reference()} />
                    )}
                    {record.revokeReason && (
                      <p className="font-medium text-foreground">
                        {record.revokeReason === 'refund' ? m.entitlements_refund() : m.entitlements_dispute()}
                      </p>
                    )}
                  </div>
                }
              />
            );
          })}
        </ul>
      )}
      {page.kind === 'ready' ? (
        <>
          <p className="sr-only" role="status" aria-live="polite">
            {m.buyer_history_ready()}
          </p>
          {repeat && controls(true)}
        </>
      ) : null}
    </BuyerDirectory>
  );
}
