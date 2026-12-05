-- ״הכול בסדר?״ and ״בואי, אמא״ — show them in the library (Ronit, 2026-12-06).
-- library.html sets them in their own group, ״לקראת מפגשי הזום״, right after
-- the last published article (pages with sort_order 50–99). They stay out of
-- Google (indexable = false) and without the response form (echo_form = false).
-- Guard: only these two slugs. Expect: UPDATE 2.

UPDATE articles SET listed = true
WHERE slug IN ('hakol-beseder', 'boi-ima') AND listed = false;
-- Run on production 2026-12-06 (tested on a branch first): UPDATE 2.
