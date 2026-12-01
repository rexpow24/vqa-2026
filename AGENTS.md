# Repository instructions

- After completing a feature, commit the changes and push the feature branch.
- For every task, capture and share screenshot evidence of the actual result.
- For UI work, screenshot the running app after the change.
- For code-only work, screenshot relevant verification output or another genuine artifact.
- Never fabricate evidence.
- If screenshot capture is unavailable, state why and identify the blocker.

## Lessons from codebook-rules-update

- Keep the latest explicit annotation decision. C retains `Đối tượng` unless the user changes that decision.
- A visible form or screenshot does not prove persistence. Verify expected rows in local Supabase before calling an end-to-end flow complete, and report any unverified group as partial.
- Do not change passwords or roles on existing local accounts to run tests. Use a dedicated disposable fixture account and preserve its initial state.
- Run focused tests with the dependencies they require. Report collection failures separately; do not describe a partial suite as fully passing.
- Prior local E2E incident: `trial-lead@example.com` had its local password reset and role toggled; the role was restored, but the password remains changed. Do not repeat this; disclose existing local account changes and use a disposable account.

## Agreement analysis

Input is the admin export `GET /api/admin/answers/export?scope=agreement` (`answers_export`); archived (excluded) videos are not in it.
Whenever asked to run agreement, run both scripts below on the same CSV with the same exclusions, and report both.

**Mandatory before running either script: ask the user, and wait for the answer.**
1. Which annotators to include (list the names found in the CSV; anyone not included goes to `--exclude-annotators`).
2. Whether to exclude any cells (`--exclude-fields GROUP.cell ...`, e.g. `C.action O.signs`; list the cells of each group found in the CSV).
Never assume "everyone, every cell" because the user did not mention exclusions; ask every run, even if a previous run used some choice.
Pass the same two answers to both scripts; each report prints them in its header.

### 1. Per cell and whole answer (primary): `scripts/agreement_krippendorff.py`

- Command: `python scripts/agreement_krippendorff.py <csv> [--exclude-annotators NAME_OR_ID ...] [--exclude-fields GROUP.cell ...] [--boot 1000] [--seed 0] [--out reports/agreement-krippendorff]`.
- Keeps only `assignment_status = completed` rows, drops excluded annotators, then maps entity letters by E identity (`entity_match.apply_entity_match(..., "identity")`).
- Groups: S, E, C, O, R, Attr, Prev; each codebook version is analysed separately.
- Unit = one question (`video_id`, `draft_id`); a unit counts when at least 2 annotators answered it, so videos with a missing annotator stay in.
- Whole-answer alpha: nominal Krippendorff alpha on the full `slot_signature` of the group (exact tuple match).
- Per-field alpha: nominal alpha on each flattened cell (`flatten_fields`), one alpha per cell, never pooled across cells.
- CI: 95% percentile bootstrap, resampling whole videos, `--boot` draws, `--seed`.
- Output: `whole_group.csv`, `per_field.csv` and a Markdown report in `--out`.
- Use this report for every reliability claim (per field = primary result, whole answer = supplementary, per the 2026-11-27 decision in CLAUDE.md).

### 2. Pooled fields (exploratory): `scripts/agreement_alpha_kappa.py`

- Command: `python scripts/agreement_alpha_kappa.py [<csv>] [--exclude-annotators NAME_OR_ID ...] [--exclude-fields GROUP.cell ...] [--boot 1000] [--seed 0] [--out reports/answers-agreement]`.
- Keeps completed rows and maps entities by identity, like script 1; the group list still contains V.
- Panels of exactly 4 annotators: every 4-person combination of the group's roster; a unit counts only if all 4 answered it.
- Pooled-field alpha: every non-optional cell of the group goes into one alpha, values prefixed by the field name, so different variables share one category space.
- Whole-answer alpha: per panel on the full `slot_signature`.
- Each figure is the mean alpha over panels; CI is a 95% percentile bootstrap over videos (seed for fields, seed+1 for whole answers); fewer than 3 videos gives n/a.
- This pooled number is not a reliability measure for any field or group; report it only as exploratory, next to script 1.

### Exclusions

- `--exclude-annotators` matches name or id, case-insensitive; an unknown name stops the script.
- `--exclude-fields` removes a top-level cell of a group before anything is computed, so it disappears from per-field alpha, from pooled alpha, and from the whole-answer tuple; an invalid `GROUP.cell` stops the script.
- On Windows set `PYTHONIOENCODING=utf-8`, otherwise printing the Vietnamese report fails after the files are written.

### Reporting

- Report the three measures in this order, each in its own table: (1) alpha per cell (`agreement_krippendorff.py`, `per_field.csv`), (2) pooled-cell alpha (`agreement_alpha_kappa.py`, exploratory), (3) whole-answer alpha (`agreement_krippendorff.py`, `whole_group.csv`).
- Never write an annotator's name in any report, table, file or chat summary of agreement; say "N annotators" or use anonymous codes. The scripts print only the number of excluded annotators.
- State for both: source CSV, number of included annotators, excluded cells, number of completed rows and annotators, bootstrap unit (video), draws and seed.
- Alpha n/a means too little label variation or too few videos to estimate.
