import { statementBytes } from '../../database/statement-bytes.ts';
import accountRead from '../account-read.sql';
import openingRead from '../gates/opening-read.sql';

/** Keep Reylo source attribution in both estimates. Pin adds its own binds and projections. */
export function accountReadStatementBytes(): number {
  return statementBytes(accountRead);
}

export function openingReadStatementBytes(): number {
  return statementBytes(openingRead);
}
