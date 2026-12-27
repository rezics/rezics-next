import { asUniqueContention } from './candidate-command.ts';
import upsertOutboundLinks from './upsert-outbound-links.sql';

/** Each page supplies one winner per membership. Two serializable commands can
 * both observe a miss. Roll back the losing capture and retry the whole command
 * under its original deadline, including the page claim and Source gates. */
export async function writeOutboundLinks(
  client: Parameters<typeof upsertOutboundLinks.run>[0],
  input: Parameters<typeof upsertOutboundLinks.run>[1],
) {
  try {
    await upsertOutboundLinks.run(client, input);
  } catch (error) {
    throw asUniqueContention(error, ['outbound_link_pkey']);
  }
}
