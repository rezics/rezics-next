import { registerSubjectOfferWork } from './subject-offer-work.ts';
import { registerCreatorSales } from './creator-sales-work.ts';
import { registerCommerceErasure } from './erasure-participant.ts';
import { createStripePort } from './stripe.ts';
import {
  readCommerceWorkerConfig,
  readCommerceProviderConfig,
  type TestStripePaymentProfilesConfig,
} from './config.ts';
import type { WorkModule } from '../work/registry.ts';

export function createCommerceWorkModule(testRail?: TestStripePaymentProfilesConfig): WorkModule {
  return {
    name: 'commerce',
    async register(context) {
      const buyerPaymentMethods = testRail && {
        provider: createStripePort({ ...testRail, clock: context.clock, enableTestPaymentProfiles: true }),
        providerNamespace: testRail.accountNamespace,
      };
      const config = readCommerceWorkerConfig(context.env);
      if (config === null) {
        registerCommerceErasure(context, buyerPaymentMethods);
        registerSubjectOfferWork(context);
        await registerCreatorSales(context);
        return;
      }
      const { createCommerceWork } = await import('./work.ts');
      await createCommerceWork({
        stripe: createStripePort({ ...config.stripe, clock: context.clock }),
        provider: readCommerceProviderConfig(context.env),
        checkout: { successUrl: config.successUrl, cancelUrl: config.cancelUrl },
        ...(buyerPaymentMethods === undefined ? {} : { buyerPaymentMethods }),
      }).register(context);
    },
  };
}

export const commerceWorkModule = createCommerceWorkModule();
