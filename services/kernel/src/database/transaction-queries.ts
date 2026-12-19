import type { Client } from 'pg';

/**
 * Lend the current pg connection's query and parser methods without handing
 * command callbacks ownership of the connection or its release operation.
 * Reylo must see pg's text decoding capabilities on every guarded transport.
 */
export function transactionQueries(client: Client): Pick<Client, 'query' | 'getTypeParser'> & { binary: boolean } {
  return {
    query: client.query.bind(client),
    getTypeParser: client.getTypeParser.bind(client),
    binary: 'binary' in client && client.binary === true,
  };
}
