import { createServerFn } from '@tanstack/react-start';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { candidateAuthorization, expectedCandidateReader } from '../../subject/candidate-admission';
import { originalLanguage } from '../../subject/language';
import { subjectHref } from '../../subject/subject-href';
import { bestRank, pageText } from '../pages/shared';
import { candidateContext } from './candidate-context';
import {
  correctionProperty,
  correctionProposalAvailability,
  readStatementEditor,
  statementInput,
  validateStatement,
} from './statement-edit-application';
import { valueExplanationHref } from './value-explanation-href';

type Label = ReturnType<typeof pageText>;
type CitationTask = { field: Label; revision: number; inspect: string; propose?: string };
export type CitationReading =
  | { state: 'unavailable' }
  | {
      state: 'ready';
      title: Label;
      tasks: CitationTask[];
      permission: ReturnType<typeof correctionProposalAvailability>;
    };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
type Request = { id: string; locale: (typeof locales)[number]; expectedReader: string };

/** One public editor reading and its current action advice. Suggestions supply only a chosen identity. */
export const readCitationTasks = createServerFn({ method: 'POST' })
  .validator((data: Request) => {
    if (!data || typeof data.id !== 'string' || !uuid.test(data.id) || !locales.includes(data.locale))
      throw new TypeError('Invalid citation task address');
    return { id: data.id, locale: data.locale, expectedReader: expectedCandidateReader(data) };
  })
  .handler(async ({ data: { id, locale, expectedReader } }): Promise<CitationReading> => {
    const authorization = await candidateAuthorization(expectedReader);
    if (!authorization) return { state: 'unavailable' };
    const reading = await readStatementEditor(kernelClient(locale), { id }, authorization);
    if (!reading.ok) return { state: 'unavailable' };
    const { subject } = reading.public;
    const { release } = reading;
    if (
      subject.id !== id ||
      subject.context !== candidateContext ||
      !release.types[subject.type] ||
      !Number.isSafeInteger(subject.revision) ||
      subject.revision < 1
    )
      return { state: 'unavailable' };

    const title = pageText(subject.labels, locale, originalLanguage(subject));
    if (!title.text.trim()) return { state: 'unavailable' };
    const permission = correctionProposalAvailability(reading.actions);
    const href = subjectHref({ id, label: title.text }, locale).href;
    const tasks: CitationTask[] = [];
    for (const [property, statements] of Object.entries(subject.statements)) {
      if (!correctionProperty(release, subject.type, property)) continue;
      const definition = release.properties[property]!;
      if (definition.disclosure === 'sourceOrConsent') continue;
      // A task describes one disclosed assertion. Never infer a missing fact from an absent field or term.
      const selected = bestRank(statements);
      if (selected.length !== 1) continue;
      const statement = statements.find((entry) => entry === selected[0]);
      if (
        !statement ||
        !uuid.test(statement.id) ||
        statement.property.id !== property ||
        statement.property.data_type !== definition.datatype ||
        statement.value.type !== 'value' ||
        !Array.isArray(statement.qualifiers) ||
        statement.qualifiers.length !== 0 ||
        !Array.isArray(statement.references) ||
        statement.references.length !== 0 ||
        !Number.isSafeInteger(statement.rezics?.revision) ||
        statement.rezics.revision < 1
      )
        continue;
      const errors = validateStatement(statementInput(statement), release);
      if (errors.some((error) => error.pointer !== '/statement/references' || error.code !== 'required')) continue;
      const field = pageText(definition.labels, locale);
      if (!field.text.trim()) continue;
      const address = { property, statement: statement.id };
      tasks.push({
        field,
        revision: statement.rezics.revision,
        inspect: valueExplanationHref({ id, title: title.text, context: candidateContext, ...address }, locale),
        ...(permission === 'allowed' ? { propose: `${href}/edit?${new URLSearchParams(address)}` } : {}),
      });
      if (tasks.length === 3) break;
    }
    return { state: 'ready', title, permission, tasks };
  });
