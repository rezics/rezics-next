import * as v from 'valibot';

const id = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/));
const address = v.strictObject({
  view: v.exactOptional(
    v.picklist(['files', 'trash', 'uploads', 'storage', 'sent', 'received', 'published', 'review', 'traffic']),
  ),
  folder: v.exactOptional(id),
  item: v.exactOptional(id),
  link: v.exactOptional(id),
  subject: v.exactOptional(id),
});
export type Address = v.InferOutput<typeof address>;

export function parseDriveAddress(input: unknown): Address {
  return v.parse(address, input);
}
