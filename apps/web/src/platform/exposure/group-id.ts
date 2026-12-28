// Installed route declarations are stricter than the command's historical hyphen allowance.
export const validGroup = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-z][a-z_]{0,62}$/.exec(value)?.[0] === value &&
  !['any', 'open', 'close'].includes(value);
