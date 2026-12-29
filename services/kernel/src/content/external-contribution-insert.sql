INSERT INTO content.external_contribution
  (route,post_id,thread_id,revision_id,publisher_id,source_id,source_route,original_transaction_id)
VALUES (:route::integer,:post_id::uuid,:thread_id::uuid,:revision_id::uuid,:publisher_id::uuid,
        :source_id::uuid,:source_route::integer,:transaction_id::uuid);
