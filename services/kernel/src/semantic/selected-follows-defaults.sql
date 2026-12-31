-- The immutable defaults still govern a temporarily deleted Context after restoration.
SELECT defaults FROM semantic.context WHERE route = :route::integer AND context_id = :context_id::uuid;
