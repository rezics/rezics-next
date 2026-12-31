# How a book reads

Open **How it reads** on the book or edition overview. Choose **My reading feedback** to
answer any of the questions. Dropping a book and writing a review offer the same optional
action. Feedback has its own save button. A rating, review, shelf status or reading session
can be changed independently.

A person keeps one current answer per exact book or edition, including on rereads.
Choose one or more moods and areas of focus, and at most one pace, difficulty and reason
for stopping. Leave any question unanswered. An unanswered warning field means unknown.
Choose **I noticed no warnings** deliberately, or choose an intensity for each warning.
Clearing the last intensity returns the question to unanswered. At least one answer is
needed to save. **Remove feedback** asks for confirmation and moves the whole answer to [Trash](lifecycle.md).
Its contribution leaves shared counts immediately. Restoring an answer requires an
available slot and starts it privately. Sharing and creator credit need fresh consent.

## Privacy and public evidence

A [personal connection](../../../examples/agents/personal.md) with reading access can read
your own answer. Progress writes can save new private answers and replace private revisions.
Only the owner in the regular editor can choose to share or withdraw a contribution through
this workflow. Even saving a private replacement for an already shared answer requires that choice.

New feedback starts private. **Include my answers in public totals** shares every answered
question on that record. Earlier private saves stay out of the totals until this choice is
saved. To withdraw a contribution, reopen the editor and save privately, or remove the
record. A successful owner readback confirms the change. Other readers may still see the
previous totals until the projection catches up. Small counts can reveal the effect of a
single contribution even though the result contains no reader names.

Reader counts cover all explicitly shared reports for that exact Subject across reading
contexts. The denominator counts contributing accounts. A reader may choose several
moods or areas of focus, so their counts can overlap. No votes on a question mean there
is no reader evidence for it. A separate warning disclosure keeps possible spoilers out
of the initial view. Missing evidence never establishes that a work avoids a topic.

| Evidence | Meaning |
| --- | --- |
| No warnings field in an owner record | The reader did not answer |
| Empty warnings array | The reader explicitly observed none |
| `noWarnings` | Count of readers explicitly reporting none |
| `warnings` | Counts for each reported category and intensity |
| `creator: null` | No currently disclosed and verified declaration |
| `creator.warnings: []` | A verified author explicitly declared none |

A verified author can choose their **Credited author** entry on the Global book or
edition page and explicitly publish a declaration. Only an unscoped, disclosed
`schema:author` statement on this exact Subject can support it. The server checks the
account's current reciprocal verification and byline when saving and again before
showing the result. Credit order, preferred spelling and external identifiers are
allowed. Part-specific, deprecated or spoiler-bearing credits are excluded.
An account's original agent may redirect to its verified catalogue agent.

One selected author declaration is shown separately. Log order resolves edits in
one source partition and UUIDv7 order chooses between different homes. A withdrawal,
an unavailable credit or loss of verification hides the declaration. Older declarations
are not substituted automatically. A declaration contributes no reader warning votes.
Other answers on that same shared record still count as reader reports.

## Direct account and agent operations

### Personal agent

On the explicit `library` topic, [personal feedback tools](../../../apps/web/public/agents/skills/rezics-library/SKILL.md#review-one-readers-answers)
operate on one exact Subject. `library_reading_feedback` makes one owner GET with
`agent_progress:read` when paired. A read selector can pin `includeWarnings: false` to
withhold spoilers. A saved creator credit records a choice and does not verify current
public disclosure. The tool omits the credit identifier.

`library_reading_feedback_save` also requires `agent_progress:write` and exact approval.
It reads the same Subject before writing. To change or withdraw a shared answer or
creator declaration, open **My reading feedback** on the exact book or edition on the
Website. The agent only creates private answers or replaces existing private answers.
Confirm `replaceAll: true` on edits, including clearing omitted or withheld answers.
The PUT uses the original revision and key even on retry. A second GET after receipt
reports the current revision, audience and match result without revealing another
device’s new answers. This tool cannot share, credit an author or delete feedback.
Using the same API with a paired connection keeps these restrictions. The paired write
grant excludes `shared: true`, `creatorCreditId` and changes to a shared or credited record.

### Direct account client

Use the [typed client](../../../packages/client/src/reading-signals.ts) with the reader's
own authorized credential and the [shared vocabulary](../../../packages/operations/src/reading-signals.ts).
The account API requires owner access for feedback and separate consent for sharing.
Never infer that consent from the audience of a review, shelf or progress update. Keep
warning details behind the reader's spoiler choice.

| Operation | HTTP | Authority and result |
| --- | --- | --- |
| `reading_signals.summary` | GET `/v1/subjects/:id/readingSignals` | Current `subject:read`, including public access where allowed |
| `reading_feedback.get` | GET `/v1/libraryReadingFeedback/:id` | `progress_session:list`, current owner item or null |
| `reading_feedback.put` | PUT at the same address | `progress_session:update`, returns Subject ID and new revision |
| `reading_feedback.delete` | DELETE at the same address with `?revision=…` | `progress_session:update`, returns 204 |

Owner operations require the reading progress gate. Pass a fresh idempotency key for
each change and reuse it only for identical retries. PUT replaces all answers. Use a
null revision only to create. An optional `creatorCreditId` is the author statement ID
and requires shared answers and an explicit warnings array. The reader can still
retrieve, privatize or remove their own retained answer after losing access to the
Subject. Creating or sharing requires current access.

```ts
import { readReadingFeedback, putReadingFeedback } from '@rezics/client/reading-signals';

const current = await readReadingFeedback(client, subjectId);
if (current === null) {
  const key = crypto.randomUUID();
  await putReadingFeedback(client, subjectId, {
    revision: null,
    shared: false,
    feedback: {
      moods: ['lighthearted', 'healing'],
      focus: ['character'],
      warnings: [{ warning: 'bullying', intensity: 'mention' }],
    },
  }, key);
}
```

Read the current record after a write. On a conflict or uncertain result, reload and
let the reader decide what to keep. A stale revision cannot change a deleted and
recreated answer. Never promote a report to a catalogue classification, copy it to
another edition, or turn a reader's experience into a verified statement.

[Export](export.md) preserves the owner record. Archive review grants no permission
to republish it. See [costs](../../../services/kernel/src/library/cost-progress.md#reading-feedback)
and [retention](../../../services/kernel/src/library/retention-inventory.md#retention-inventory).
