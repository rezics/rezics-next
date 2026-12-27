SELECT grain FROM rating.question WHERE NOT personal AND id = :question_id::uuid;
