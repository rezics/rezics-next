INSERT INTO commerce.checkout_work(trigger_key,kind,intent,order_id,payload,next_run)
VALUES (:key::text,:kind::text,:intent::text,:order_id::nullable(uuid),:payload::nullable(jsonb),
        CASE :kind::text
          WHEN 'reconcile' THEN statement_timestamp() + interval '15 minutes'
          WHEN 'expiry' THEN GREATEST(statement_timestamp(),:expires_at::nullable(text)::timestamptz + interval '10 minutes')
          ELSE statement_timestamp()
        END)
ON CONFLICT (trigger_key) DO NOTHING;
