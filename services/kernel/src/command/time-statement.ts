import readTime from './time.sql';
import initializeTime from './initialize-time.sql';

/** Both the standalone clock read and the read that sets local timeouts mint command time. */
export function isCommandTimeStatement(statement: string): boolean {
  return statement === readTime.sql || statement === initializeTime.sql;
}
