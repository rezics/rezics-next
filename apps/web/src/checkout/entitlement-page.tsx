import { NativeDisclosure, NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import { m } from '../paraglide/messages.js';
import type { BuyerEntitlement, BuyerEntitlementPage } from './entitlements';
import { EntitlementStatus, EntitlementTime, EntitlementsState, hasActiveAccess } from './entitlements-page';
import { SubjectCover, subjectCover } from './subject-cover';
import { capturedBenefit } from './benefit';
import { BenefitDetails, BenefitReader } from './benefit-details';
import { BuyerLink, BuyerRecord } from './buyer-layout';

function AccessHistory({
  record,
  locale,
  receiptHref,
}: {
  record: BuyerEntitlement;
  locale: string;
  receiptHref: string;
}) {
  return (
    <>
      <h2 className="text-lg font-semibold tracking-tight">{m.rw_buyer_access_history()}</h2>
      <dl className="space-y-4 text-sm [&_dt]:font-medium [&_dd]:mt-1 [&_dd]:text-muted-foreground">
        <div>
          <dt>{m.entitlements_granted()}</dt>
          <dd>
            <EntitlementTime value={record.grantedAt} locale={locale} />
          </dd>
        </div>
        {record.revokedAt !== null && (
          <div>
            <dt>{m.entitlements_revoked_at()}</dt>
            <dd>
              <EntitlementTime value={record.revokedAt} locale={locale} />
            </dd>
          </div>
        )}
        {record.revokeReason !== null && (
          <div>
            <dt>{m.entitlements_revoke_reason()}</dt>
            <dd>{record.revokeReason === 'refund' ? m.entitlements_refund() : m.entitlements_dispute()}</dd>
          </div>
        )}
      </dl>
      <div className="border-y py-1">
        <BuyerLink href={receiptHref}>{m.order_receipt()}</BuyerLink>
      </div>
      <NativeDisclosure label={m.entitlements_technical_details()}>
        <dl className="min-w-0 space-y-3">
          <div>
            <dt className="text-muted-foreground">{m.order_reference()}</dt>
            <dd>
              <a
                href={receiptHref}
                className="inline-flex max-w-full items-center break-all font-mono text-primary underline underline-offset-4"
              >
                {record.orderId}
              </a>
            </dd>
          </div>
          {record.revokeReason !== null && (
            <div>
              <dt className="text-muted-foreground">{m.entitlements_revoke_code()}</dt>
              <dd className="mt-1 select-all font-mono">({record.revokeReason})</dd>
            </div>
          )}
        </dl>
      </NativeDisclosure>
    </>
  );
}

export function EntitlementPage({
  page,
  locale,
  retry,
  history = {},
  onOpenReader,
}: {
  page: BuyerEntitlementPage;
  locale: string;
  retry?: () => void;
  history?: PurchaseHistoryPosition | undefined;
  onOpenReader?: (editionId: string, href: string) => boolean;
}) {
  const header = {
    id: 'entitlement-heading',
    heading: m.entitlements_detail_heading(),
    back: (
      <BuyerLink back href={purchaseHistoryHref(locale, 'entitlements', history)}>
        {m.entitlements_heading()}
      </BuyerLink>
    ),
  };
  if (page.kind !== 'ready')
    return (
      <BuyerRecord {...header}>
        <EntitlementsState kind={page.kind} locale={locale} history={history} {...(retry ? { retry } : {})} />
      </BuyerRecord>
    );
  const record = page.data;
  const subject = subjectCover(locale, record.targetSubjectId, m.entitlements_hidden_subject(), record.summary);
  const title = subject.subject.title;
  const benefit = capturedBenefit(record.contentEdition, record.targetSubjectId);
  return (
    <BuyerRecord
      {...header}
      supporting={<BenefitDetails benefit={benefit} creatorName={page.creatorName} />}
      history={
        <AccessHistory
          record={record}
          locale={locale}
          receiptHref={purchaseHistoryHref(locale, `orders/${record.orderId}`, history)}
        />
      }
    >
      <div className="flex min-w-0 items-start gap-4">
        <SubjectCover data={subject} size="xs" priority />
        <div className="min-w-0 space-y-2">
          <EntitlementStatus record={record} />
          <div lang={record.summary?.label?.language}>
            {title.length > 100 ? (
              <NativeTextDisclosure
                moreLabel={m.literary_reader_read_more()}
                lessLabel={m.literary_reader_show_less()}
                preview={<h2 className="line-clamp-3 text-xl font-semibold">{title}</h2>}
              >
                <h2 className="text-xl font-semibold">{title}</h2>
              </NativeTextDisclosure>
            ) : (
              <h2 className="text-xl font-semibold leading-snug">{title}</h2>
            )}
          </div>
          {subject.href && <BuyerLink href={subject.href}>{m.entitlements_subject_link()}</BuyerLink>}
        </div>
      </div>
      {record.revokeReason && (
        <p className="max-w-prose leading-relaxed" role="status">
          {record.revokeReason === 'refund'
            ? m.entitlements_refund_consequence()
            : m.entitlements_dispute_consequence()}
        </p>
      )}
      <BenefitReader benefit={benefit} active={hasActiveAccess(record)} locale={locale} onOpenReader={onOpenReader} />
    </BuyerRecord>
  );
}
