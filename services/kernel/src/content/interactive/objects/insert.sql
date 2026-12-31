INSERT INTO content.interactive_package
  (route,package_version_id,owner_id,thread_id,target,
   source_bytes,source_sha256,output_bytes,output_sha256,created_at,expires_at)
VALUES (:route::integer,:id::uuid,:owner::uuid,:thread::uuid,:target::jsonb,
        :source_bytes::integer,:source_sha256::text,:output_bytes::integer,:output_sha256::text,
        :at::text::timestamptz,:at::text::timestamptz+interval '24 hours');
