import * as t from 'typebox/type';

export const OPENING_REQUEST_LIMIT = 2_000;
export const OPENING_BODY_LIMIT = 128 * 1024;
export const closed = { additionalProperties: false } as const;
export const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
export const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
export const int = (maximum: number, minimum = 0) => t.Integer({ minimum, maximum });
export const itemIds = (maxItems: number, minItems = 0) => t.Array(id, { uniqueItems: true, minItems, maxItems });
export const version = int(2147483647, 1);
// All instants are UTC milliseconds. A venue time zone controls display and local entry.
export const time = int(253402300799999);
export const money = int(1_000_000_000);
export const seats = int(OPENING_REQUEST_LIMIT, 1);
export const total = int(Number.MAX_SAFE_INTEGER);
export const balance = int(Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER);
export const visibility = t.Union([t.Literal('listed'), t.Literal('unlisted')]);
export const currency = t.String({ pattern: '^[A-Z]{3}$' });
export const exponent = int(3);
export const title = text(120);
export const venue = text(160);
export const timezone = text(80);
export const description = t.String({ maxLength: 2000 });
export const terms = {
  id,
  title,
  version: text(100),
  room: text(80),
  subjectId: t.Optional(id),
  min: seats,
  capacity: seats,
  price: money,
};
export const windowFields = { id, start: time, end: time, available: t.Boolean(), activityIds: itemIds(6, 1) };
export const region = text(100);
export const intentFields = {
  seats: int(8, 1),
  ceiling: money,
  noticeHours: int(87600),
  from: t.Optional(time),
  until: t.Optional(time),
};
