import { describe, expect, mock, test } from 'bun:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createElement, type ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { formatMinorAmount } from '../src/checkout/money';
import {
  creatorLineFixture,
  creatorStatementFixture,
  paidCreatorStatementFixture,
} from '../src/kernel/fake/creator-statements';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://site.test'),
  setResponseHeader: () => {},
}));
const { statementSearch, statementDetailSearch } = await import('../src/checkout/creator-statements');
const { CreatorStatementPage } = await import('../src/checkout/creator-statement-page');
const { CreatorStatementsPage, StatementAmount, StatementPayment } =
  await import('../src/checkout/creator-statements-page');
const { isSignedInPath } = await import('../src/session/guard');
const { m } = await import('../src/paraglide/messages.js');

const statement = creatorStatementFixture;
const line = creatorLineFixture;
async function render(page: ReactElement): Promise<string> {
  const root = createRootRoute({ component: () => page });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  return renderToString(createElement(RouterProvider, { router }));
}

describe('Creators can inspect private royalty statements, source lines and external-payment meaning', () => {
  test('Creator statements display exact signed native minor-unit amounts as localized currency with correct currency exponent and distinguish royalties from external paid statements', () => {
    for (const locale of ['en', 'de', 'ar-EG']) {
      for (const [currency, minor] of [
        ['usd', -315],
        ['eur', 675],
        ['jpy', 675],
        ['kwd', 675],
        ['kwd', -1],
        ['usd', -1],
        ['usd', 0],
      ] as const) {
        expect(formatMinorAmount(locale, currency, minor)).toContain(`${minor} ${currency.toUpperCase()}`);
      }
    }
    expect(formatMinorAmount('en', 'usd', Number.MAX_SAFE_INTEGER)).toContain('9007199254740991 USD');
    expect(formatMinorAmount('en', 'usd', -Number.MAX_SAFE_INTEGER)).toContain('-9007199254740991 USD');
    const unit = { system: 'stripe-api', exponent: 0, factsVersion: 'stripe-money-v1' };
    expect(formatMinorAmount('en', 'jpy', -675, unit)).toBe(
      m.money_formatted_recorded_minor({ display: '-¥675', amount: '-675', currency: 'JPY', exponent: '0' }),
    );
    expect(formatMinorAmount('en', 'usd', 675, unit, 'summary')).toBe('$675');
    expect(formatMinorAmount('en', 'usd', -675, { ...unit, factsVersion: 'future' })).toBe(
      m.money_raw_minor_unknown_unit({ amount: '-675', currency: 'USD' }),
    );
    const open = renderToString(createElement(StatementPayment, { statement, locale: 'en' }));
    expect(open).toContain('No external payment recorded');
    expect(open).not.toContain('External payment recorded');
    expect(open).toContain('Whether royalties are payable or funds are available is unknown');
    const paid = renderToString(
      createElement(StatementPayment, { statement: paidCreatorStatementFixture, locale: 'en' }),
    );
    expect(paid).toContain('External payment recorded');
    expect(paid).toContain('does not confirm that you received the payment');
  });

  test('malformed amounts stay unavailable while missing recorded units preserve the raw amount', () => {
    const unknown = m.money_raw_minor_unknown_unit({ amount: '675', currency: 'ZZZ' });
    expect(formatMinorAmount('en', 'zzz', 675)).toBe(unknown);
    const raw = renderToString(createElement(StatementAmount, { currency: 'zzz', value: 675, locale: 'en' }));
    expect(raw).toContain(unknown);
    for (const [currency, value] of [
      ['us', 675],
      ['usd', Number.MAX_SAFE_INTEGER + 1],
      ['usd', 1.5],
      ['usd', NaN],
    ] as const) {
      expect(formatMinorAmount('en', currency, value)).toBeNull();
      expect(renderToString(createElement(StatementAmount, { currency, value, locale: 'en' }))).toContain(
        'Amount unavailable',
      );
    }
  });

  test('statement addresses carry only the signed position and distinguish an invalid return hint', () => {
    expect(statementSearch({ cursor: 'signed/page+1', creatorAccountId: 'another-account' })).toEqual({
      cursor: 'signed/page+1',
    });
    expect(statementSearch({ cursor: 'x'.repeat(4097) })).toEqual({ cursorMalformed: true });
    expect(statementDetailSearch({ from: ['untrusted'], cursor: 'signed/line+/=' })).toEqual({
      cursor: 'signed/line+/=',
      fromMalformed: true,
    });
  });

  test('pages preserve currencies, negative adjustments, exact provenance and external payment meaning', async () => {
    const html = await render(
      createElement(CreatorStatementPage, {
        id: statement.id,
        locale: 'en',
        from: 'signed/list+page',
        cursor: 'signed/line+page',
        page: {
          kind: 'ready',
          statement,
          lines: {
            kind: 'ready',
            lines: [{ ...line, kind: 'refund', grossMinor: -1200, netReceiptsMinor: -1100 }],
            next: 'next/line+page',
          },
        },
      }),
    );
    expect(html).toContain('-$3.15');
    expect(html).toContain('-$11.00');
    expect(html).toContain('No external payment recorded');
    expect(html).not.toContain('minor units</span>');
    expect(html).toContain(statement.weightedNetMinor);
    expect(html).toContain(line.balanceTransactionId);
    expect(html).toContain(line.created);
    expect(html).toContain(line.recordedAt);
    expect(html).toContain('cursor=signed%2Flist%2Bpage');
    expect(html).toContain('from=signed%2Flist%2Bpage');
    expect(html).not.toMatch(/buyer.*email|markPaid|payout button/i);
    const paid = renderToString(
      createElement(StatementPayment, { statement: paidCreatorStatementFixture, locale: 'en' }),
    );
    expect(paid).toContain(paidCreatorStatementFixture.paidReference!);
    expect(paid).toContain('External payment recorded');
    expect(paid).toContain('does not confirm that you received the payment');
    expect(paid).toContain('Whether royalties are payable or funds are available is unknown');
    expect(paid).not.toContain('Stripe');
    const missing = renderToString(
      createElement(StatementPayment, {
        statement: { ...paidCreatorStatementFixture, paidReference: null, paidAt: null },
        locale: 'en',
      }),
    );
    expect(missing).toContain('Unknown / evidence unavailable');
    const list = await render(
      createElement(CreatorStatementsPage, {
        locale: 'en',
        page: {
          kind: 'ready',
          payoutStatements: [statement, { ...paidCreatorStatementFixture, currency: 'eur' }],
          next: null,
        },
      }),
    );
    expect(list).toContain('-$3.15');
    expect(list).toContain('€6.75');
    expect(list).toContain('External payment recorded');
    expect(list).not.toContain('Stripe');
    const euroDetail = await render(
      createElement(CreatorStatementPage, {
        id: paidCreatorStatementFixture.id,
        locale: 'en',
        page: {
          kind: 'ready',
          statement: { ...paidCreatorStatementFixture, currency: 'eur' },
          lines: { kind: 'ready', lines: [], next: null },
        },
      }),
    );
    expect(euroDetail).toContain('€6.75');
  });

  test('statement list and detail paths require sign-in across locales', () => {
    for (const path of [
      '/creator/statements',
      `/creator/statements/${statement.id}`,
      `/fr/creator/statements/${statement.id}`,
    ]) {
      expect(isSignedInPath(path)).toBe(true);
    }
  });
});
