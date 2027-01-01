import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PatternStory } from '../../page';
import { lookupFixture } from '../../support/subject-lookup';
import { AccountPicker } from '../../../accounts/account-picker';
import { ShopSubmissions } from '../../../economy/asset-shop-submissions';
import { EconomyFrame } from '../../../economy/frame';
import { getLocale } from '../../../paraglide/runtime.js';

function CreatorOffer({ returned = false }: { returned?: boolean }) {
  const seller = '0a300000-0000-7000-8000-000000000001';
  useEffect(() => {
    const requests = prepareStoryServerRequests();
    const lookup = lookupFixture();
    return () => {
      lookup();
      requests();
    };
  }, []);
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed In" accountId={seller}>
      <div className="mx-auto max-w-4xl p-4">
        <EconomyFrame current="wallet" locale={locale}>
          <ShopSubmissions
            AccountPicker={AccountPicker}
            locale={locale}
            subject={seller}
            admission={{
              browse: false,
              sales: true,
              buy: false,
              decide: false,
              listing: false,
              credit: false,
              file: false,
              submissions: true,
              publish: true,
              subscriptions: false,
              subscribe: false,
              benefit: false,
            }}
            request={async (request) => {
              if (request.kind === 'submissions')
                return {
                  kind: 'submissions',
                  page: {
                    submissions: returned
                      ? [
                          {
                            submissionId: '0a300000-0000-4000-8000-000000000101',
                            stamp: '4'.repeat(64),
                            assetId: 'TEST-CREDIT',
                            feeBps: 250,
                            files: [{ sha256: '7'.repeat(64), received: '12288' }],
                            withdrawn: false,
                            ready: false,
                            accepted: [seller],
                            review: {
                              at: '2026-12-23T14:00:00Z',
                              changes: 'Include the artist credit in the licence terms.',
                            },
                            proposal: {
                              id: 'quay-print',
                              price: '750',
                              title: 'Quay print',
                              version: 'Autumn',
                              kind: 'asset',
                              productId: '0a300000-0000-7000-8000-000000000102',
                              targetId: '0a300000-0000-7000-8000-000000000103',
                              creators: [{ accountId: seller, shareBps: 10000 }],
                              active: false,
                              requires: [],
                              files: [{ name: 'print.png', size: 12288, sha256: '7'.repeat(64) }],
                              license: {
                                name: 'Personal use',
                                terms: 'For personal projects.',
                                commercial: false,
                                modify: false,
                                redistribute: false,
                                attribution: true,
                                training: false,
                                seats: 1,
                              },
                            },
                          },
                        ]
                      : [],
                    next: null,
                    currency: { assetId: 'TEST-CREDIT', scale: 2 },
                  },
                };
              if (request.kind === 'page' && request.seller)
                return {
                  kind: 'page',
                  page: {
                    assetId: 'TEST-CREDIT',
                    scale: 2,
                    feeBps: 250,
                    offers: [],
                    orders: [],
                    next: null,
                  },
                };
              return { kind: 'unavailable' };
            }}
          />
        </EconomyFrame>
      </div>
    </PatternStory>
  );
}
const meta = {
  title: 'Commerce/Economy/Creator offer',
  id: 'pages-economy-creator-offer',
  component: CreatorOffer,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Prepare a creator offer and review prices and creator shares. This fixture ends before file upload.',
      },
    },
  },
} satisfies Meta<typeof CreatorOffer>;
export default meta;
export const Draft: StoryObj<typeof meta> = {};

export const ChangesRequested: StoryObj<typeof meta> = { args: { returned: true } };
