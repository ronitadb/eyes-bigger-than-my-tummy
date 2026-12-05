-- ״הכול בסדר?״ — open the response form (Ronit, 2026-12-06). The form was off
-- so readers would bring their responses to meeting 2; that meeting has
-- happened, and the page is now in the library. ״בואי, אמא״ opens the same way
-- after meeting 3 (8.12), when Ronit asks. Guard: one row. Expect: UPDATE 1.

UPDATE articles SET echo_form = true
WHERE slug = 'hakol-beseder' AND echo_form = false;
-- Run on production 2026-12-06 (tested on a branch first): UPDATE 1.
