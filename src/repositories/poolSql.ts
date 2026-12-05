// The single definition of "which questions may be practised". Kept in its own module so the SQL repositories (content, library, bookTests)
// and the in-memory pool index (poolIndex.ts) evaluate the SAME predicate and can never drift apart. Re-exported from content.ts.

/**
 * Scored-practice questions require verified content and key, 2+ options and a correct-option count that matches the
 * type: exactly one for single_choice, two or more for multiple_choice. Verified no-correct-option records (zero correct
 * options) are a separate disposition and never enter scored pools.
 */
export const ELIGIBLE_SQL = `q.answer_status = 'verified' AND q.content_status = 'verified' AND q.practice_gate = 'open'
  AND (SELECT COUNT(*) FROM question_options o WHERE o.question_id = q.id) >= 2
  AND (
    (q.type = 'single_choice' AND (SELECT COUNT(*) FROM question_options o WHERE o.question_id = q.id AND o.is_correct = 1) = 1)
    OR (q.type = 'multiple_choice' AND (SELECT COUNT(*) FROM question_options o WHERE o.question_id = q.id AND o.is_correct = 1) >= 2)
  )
  AND NOT EXISTS (
    SELECT 1 FROM question_options oc JOIN question_options od ON od.question_id = oc.question_id AND od.option_key <> oc.option_key
    WHERE oc.question_id = q.id AND oc.is_correct = 1 AND trim(oc.text) <> '' AND trim(oc.text) = trim(od.text)
  )`;

/** Source-key candidates remain unverified. Exclude ambiguous or structurally unsupported options. */
export const REVIEW_CANDIDATE_SQL = `(q.answer_status <> 'verified' OR q.content_status <> 'verified') AND q.type = 'single_choice' AND q.practice_gate = 'open'
  AND (SELECT COUNT(*) FROM question_options o WHERE o.question_id = q.id) >= 2
  AND (SELECT COUNT(*) FROM question_options o WHERE o.question_id = q.id AND o.is_correct = 1) = 1
  AND NOT EXISTS (
    SELECT 1 FROM question_options oa JOIN question_options ob
      ON oa.question_id = ob.question_id AND oa.option_key < ob.option_key
    WHERE oa.question_id = q.id AND lower(trim(oa.text)) = lower(trim(ob.text))
  )`;
