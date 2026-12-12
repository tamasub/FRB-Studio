# Forger: active list marker / 2026-12-12

## Basis and scope
22:47:05 user ZIP + Forger_list_marker_alignment_20261212_diff.zip + Forger_empty_list_input_20261212_diff.zip. This patch supersedes the JS in those patches. Apply at the parent of FRB_Studio. No CSS changes.

## Cause and expected behavior
The previous alignment fix kept the rendered glyph when the caret was in a list body, so normal body editing intentionally did not show the raw marker. Change only the glyph in the existing fixed-width prefix widget: active body shows the original marker (-, *, + or ordered marker); inactive body shows the configured list glyph/number. Task checkbox behavior and source-prefix navigation remain unchanged. No document changes from focus or paint. Existing bare-marker input separator repair is retained.

The exact intermittent sequence on Windows was not reproduced; the earlier deterministic marker-hiding policy was identified in source. Headings are not a condition of the new behavior.

## Verification
Chromium via Playwright experiment.html: marker/body geometry <1px across 13/16/20px and 2/4 spaces/Tab; mouse click, keyboard navigation, Japanese insertion, custom glyphs, blur, source toggle. Added mixed documents with normal Japanese paragraphs, heading, and no preamble; click between 6 different lines and check exactly one active raw marker, unchanged source, and restoration on blur. Existing empty-list caret (18 geometry cases + keys), empty-list input (9 groups), indent (7 groups), and table input (14 cases) passed. Real Windows WebView2, real Japanese IME and exact reported intermittent sequence remain unverified. Not a full suite run.

## Files
- markdown_editor.js
- tests/forger_list_marker_alignment_20261212_smoke.py (updates the previous glyph expectation and adds context/focus coverage)
