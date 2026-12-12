import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DecisionPage } from '../src/moderation/decision-read';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, localizeHref, setLocale } from '../src/paraglide/runtime.js';
import {
  decisionNow,
  openDecision,
  resolvedDecision,
  unavailableAdviceDecision,
} from '../src/stories/moderation/decisions/fixtures';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { DecisionPageView } = await import('../src/moderation/decision-page');
const { sameDecisionObservation } = await import('../src/moderation/decision-read-model');

function manuscript(source: DecisionPage, revisionId?: string): DecisionPage {
  return {
    ...source,
    decision: {
      ...source.decision,
      targetKind: 'manuscript',
      targetId: 'private-document',
      ...(revisionId === undefined ? {} : { revisionId }),
      statement: 'The manuscript includes private contact details.',
      targetContext: { state: 'unavailable' },
    },
  };
}

function render(page: DecisionPage, canCommand = true) {
  return renderToStaticMarkup(
    <DecisionPageView
      page={page}
      now={decisionNow}
      canCommand={() => canCommand}
      onAppeal={async () => ({ state: 'denied' })}
      onRefresh={async () => page}
    />,
  );
}

test('the unavailable document and a single restricted revision carry different original decisions in every locale', () => {
  const original = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const whole = render(manuscript(openDecision));
      const revision = render(manuscript(openDecision, 'private-revision'));
      expect(whole).toContain(`>${m.decision_manuscript()}<`);
      expect(whole).toContain(m.decision_status_taken_down());
      expect(revision).toContain(`>${m.decision_manuscript_revision()}<`);
      expect(revision).toContain(m.decision_status_revision_restricted());
      expect(revision).toContain(m.decision_revision_effect());
      expect(revision).not.toContain(m.decision_status_taken_down());
      expect(revision).not.toContain(m.decision_original_action());
      for (const markup of [whole, revision]) {
        expect(markup).toContain('id="appeal-statement"');
        expect(markup).toContain(m.decision_target_context_unavailable());
        expect(markup).toContain(`href="${localizeHref('/inbox')}"`);
        expect(markup).not.toContain('private-document');
        expect(markup).not.toContain('private-revision');
        expect(markup).not.toContain(`>${m.reporter_status_board()}<`);
        expect(markup).not.toContain(`>${m.reporter_status_post()}<`);
      }
    }
  } finally {
    setLocale(original, { reload: false });
  }
});

test('a retained decision still needs native advice and current browser authority to admit an appeal', () => {
  expect(render(manuscript(unavailableAdviceDecision))).not.toContain('id="appeal-statement"');
  expect(render(manuscript(openDecision), false)).not.toContain('id="appeal-statement"');
});

test('review outcomes never link an erased manuscript or accept unrelated discussion context', () => {
  for (const outcome of ['reversed', 'upheld'] as const) {
    const page = manuscript(resolvedDecision(outcome), 'private-revision');
    for (const targetContext of [page.decision.targetContext, resolvedDecision('reversed').decision.targetContext]) {
      const markup = render({ ...page, decision: { ...page.decision, targetContext } });
      expect(markup).toContain(outcome === 'reversed' ? m.decision_appeal_reversed() : m.decision_appeal_upheld());
      expect(markup).toContain(m.decision_status_revision_restricted());
      expect(markup).toContain(m.decision_target_context_unavailable());
      expect(markup).not.toContain('Current context after reversal');
      expect(markup).not.toMatch(/href="[^"]*\/(threads|audiences|studio|books)\b/);
      expect(markup).not.toContain('id="appeal-statement"');
    }
  }
});

test('a decision refresh cannot switch between versions or broaden a revision restriction to the document', () => {
  const page = manuscript(openDecision, 'revision-a');
  expect(sameDecisionObservation(page, manuscript(openDecision, 'revision-a'))).toBe(true);
  expect(sameDecisionObservation(page, manuscript(openDecision, 'revision-b'))).toBe(false);
  expect(sameDecisionObservation(page, manuscript(openDecision))).toBe(false);
});
