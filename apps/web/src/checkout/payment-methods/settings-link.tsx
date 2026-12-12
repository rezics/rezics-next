import { ChevronRight } from 'lucide-react';
import { ContentSection, ContentSectionBody } from '@rezics/ui/content-section';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSettingsOperation } from '../../settings/adapters/shell';

export function PaymentMethodsLink() {
  const admitted = useSettingsOperation('payment_method.list');
  if (!admitted) return null;
  return (
    <ContentSection>
      <ContentSectionBody>
        {/* The card page needs its own document CSP when it mounts Stripe. */}
        <a
          href={`/${getLocale()}/settings/payment-methods`}
          className="flex ui-control items-center justify-between gap-3 rounded-md px-2 font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.payment_methods_title()}
          <ChevronRight size={18} aria-hidden="true" className="shrink-0 rtl:rotate-180" />
        </a>
      </ContentSectionBody>
    </ContentSection>
  );
}
