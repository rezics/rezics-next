/** A single statement snapshot of the 64 native identity owners and their structural change history. */
export const freshSearchIdentityBasisSql = `SELECT encode(sha256(convert_to('rezics.identity-basis.v2','UTF8') ||
                          string_agg(basis,''::bytea ORDER BY shard)),'hex') AS basis,
            encode(sha256(string_agg(uuid_send(read_lineage)||int8send(structural_revision),
                                    ''::bytea ORDER BY shard)),'hex') AS structural
       FROM semantic.identity_basis_shard
       HAVING count(*)=64 AND bool_and(active_homes=64 AND pending=0)`;
