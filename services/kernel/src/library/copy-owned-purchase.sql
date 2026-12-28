-- Match the live owner/subject partial index. Neither outcome depends on the size of the copy page.
SELECT EXISTS (
         SELECT 1 FROM library.copy
         WHERE route = :route::integer AND account_id = :account_id::uuid
           AND subject_id = :subject_id::uuid AND deletion_id IS NULL
           AND status = 'owned' AND purchase = 'purchased'
       ) AS purchased,
       EXISTS (
         SELECT 1 FROM library.copy
         WHERE route = :route::integer AND account_id = :account_id::uuid
           AND subject_id = :subject_id::uuid AND deletion_id IS NULL
           AND status = 'owned' AND purchase IS NULL
       ) AS unanswered
LIMIT 1;
