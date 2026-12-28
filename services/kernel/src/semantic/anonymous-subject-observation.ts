/** Compose after the caller's materialized snapshot inputs. Both operands are native SQL expressions. */
export function anonymousSubjectObservationSql(ids: string, deadline: string) {
  return `jsonb_build_object('ids',${ids}, 'at',transaction_timestamp()::text,
    'live',clock_timestamp() < ${deadline}::timestamptz)`;
}
