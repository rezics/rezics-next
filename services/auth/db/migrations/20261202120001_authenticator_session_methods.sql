-- migrate:up
ALTER TABLE public.session
  DROP CONSTRAINT session_authentication,
  ADD CONSTRAINT session_authentication CHECK (
    "authnEpoch" >= 0 AND "authTime" >= 0 AND
    "authMethods" IN ('pwd', 'pop', 'private_key_jwt', 'operator', 'pwd otp mfa', 'pop otp mfa')
  );

-- migrate:down
-- Forward only: existing multifactor sessions must remain valid.
