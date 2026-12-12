import { createServerFn } from '@tanstack/react-start';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { StudioResult } from './contract';
import { hostedFailure } from './hosted-native';
import { admitManuscriptRequest, manuscriptVisitRequest, parseManuscriptInput } from './manuscript-actions';
import { eraseDocumentInput, eraseDocumentReceipt } from './manuscript-native';

const acknowledgement = v.strictObject({ ok: v.literal(true), value: eraseDocumentReceipt });

const eraseDocument = createServerFn({ method: 'POST' })
  .validator((input: unknown) => parseManuscriptInput(eraseDocumentInput, input))
  .handler(({ data }) => admitManuscriptRequest(data, (native, input, signal) => native.eraseDocument(input, signal)));

/** Send the confirmed intent once. The caller owns the reviewed head and key across uncertain delivery. */
export function eraseManuscriptDocument(
  data: v.InferOutput<typeof eraseDocumentInput>,
  signal: AbortSignal,
  csrfToken: string,
): Promise<StudioResult<{ securityRevision: string }>> {
  const command = parseManuscriptInput(eraseDocumentInput, data);
  if (!command) return Promise.resolve(hostedFailure('invalid', m.studio_document_invalid({}, { locale: getLocale() })));
  if (!csrfToken)
    return Promise.resolve(hostedFailure('denied', m.studio_authorization_changed({}, { locale: command.locale })));
  return manuscriptVisitRequest(command, signal, async () => {
    const result = await eraseDocument({ data: command, signal, headers: { 'X-CSRF-Token': csrfToken } });
    if (result.ok === false) return result;
    // A malformed response crossing the Web boundary is also an uncertain write.
    return v.parse(acknowledgement, result);
  });
}
