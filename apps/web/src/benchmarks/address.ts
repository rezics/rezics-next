import * as v from 'valibot';
import { readSelection } from './selection';

const id = v.pipe(v.string(), v.uuid());
const reports = v.literal('reports');
const address = v.union([
  v.strictObject({ view: reports, mine: v.literal('1') }),
  v.strictObject({ view: reports, sheet: v.literal('1') }),
  v.strictObject({ view: reports, id, against: v.exactOptional(id), releaseA: id, releaseB: id }),
  v.strictObject({ view: reports, id, against: id }),
  v.strictObject({ view: reports, id, scoreFor: v.exactOptional(id) }),
  v.strictObject({ view: reports, subjectId: v.exactOptional(id), baseline: v.exactOptional(id) }),
  v.strictObject({ view: reports, releaseId: id }),
  v.strictObject({
    view: reports,
    publish: v.literal('1'),
    subjectId: v.exactOptional(id),
    releaseId: v.exactOptional(id),
  }),
  v.strictObject({
    compare: v.pipe(
      v.string(),
      v.check((value) => readSelection(value).length > 0),
    ),
  }),
  v.strictObject({ id, releaseId: v.exactOptional(id) }),
  v.strictObject({ releaseId: id }),
  v.strictObject({ subjectId: v.exactOptional(id), publish: v.exactOptional(v.literal('1')) }),
]);

export const benchmarkSearch = (input: unknown) => v.parse(address, input);
