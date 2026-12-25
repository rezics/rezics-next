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
import { historyScopes } from './offer-identity';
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
  continuation = false,
  history = {},
  navigation,
}: {
  page: BuyerEntitlementsPage;
  locale: string;
  retry?: () => void;
  continuation?: boolean;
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
  const scopes = historyScopes(rows, (row) => row.subject.title);
  return (
    <BuyerDirectory list="entitlements" locale={locale} history={history}>
      {page.kind !== 'ready' ? (
        <EntitlementsState kind={page.kind} locale={locale} history={history} {...(retry ? { retry } : {})} />
      ) : page.data.entitlements.length === 0 ? (
        <EmptyState
          density="compact"
          title={continuation || page.data.next ? m.entitlements_page_empty() : m.entitlements_empty()}
        />
      ) : (
        <ul className="min-w-0 divide-y divide-border [overflow-wrap:anywhere]">
          {rows.map((record, index) => {
            const { subject, cover } = record;
            const scope = scopes[index];
            const repeated = rows.some((row) => row.id !== record.id && row.subject.title === subject.title);
            return (
              <ContentItem
                key={record.id}
                data-entitlement-id={record.id}
                title={subject.title}
                {...(repeated
                  ? {
                      primaryLinkLabel: [
                        subject.title,
                        scope,
                        hasActiveAccess(record) ? m.entitlements_active() : m.entitlements_revoked(),
                        new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
                          new Date(record.grantedAt),
                        ),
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
          <BuyerHistoryControls
            list="entitlements"
            locale={locale}
            history={history}
            continuation={continuation}
            next={page.data.next}
            navigation={navigation}
            label={m.entitlements_pagination()}
          />
        </>
      ) : null}
    </BuyerDirectory>
  );
}
