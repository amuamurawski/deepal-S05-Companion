# Release Quality Gate

Every release passes these 22 gates before publication. The Publisher runs them with the deterministic
`.claude/release.py` engine; this page says what each gate must show, and where its evidence lives. Nothing here is
tied to one version: read the version from `const.py`, `manifest.json` and `package.json` when the time comes.

A gate is PASS only with the evidence named below. Otherwise mark FAIL, PENDING OWNER, PENDING HARDWARE, PENDING CI or
NOT APPLICABLE, and say why. Never describe a check you did not run as passed.

## Gates

| # | Gate | PASS requires | Evidence |
|---|---|---|---|
| 1 | Version consistency | One version in `manifest.json`, `const.py`, `package.json`, both `package-lock.json` fields, `CARD_VERSION`, the built bundles, `README.md`, the changelog and the release notes. Historical entries keep their own version | `python .claude/release.py plan` output; a grep of the version across the tree |
| 2 | Frontend revision consistency | One revision in `const.py`, every served URL (built bundles, CSS, images, `loader.js`, both panels, the Lovelace resource) and `npm run test:assets`; every build that changed canonical frontend assets used a new unique revision, recorded in `DEVELOPMENT_CHANGELOG.md` | `npm run test:assets`; build and revision records |
| 3 | Cache invalidation | Every cacheable bundled asset sits behind a URL that carries version and revision: static imports, dynamic imports, CSS, language files, images, `.gz` sidecars, the loader and the panel modules | `tests/test_asset_revision.cjs`, and a reload of the deployed page with the new revision |
| 4 | Generated asset integrity | Every generated file matches its source; no stale bundle; no missing dependency | `npm run build` reports no unexpected writes; `npm run test:build` |
| 5 | Gzip | Every `.js` has a `.gz` that decompresses to exactly the same bytes | `npm run build` and `npm run test:assets` |
| 6 | User-facing changelog | The newest `## <version>` section is written for users, in New Features / Improvements / Bug Fixes / Performance / Compatibility, with no internal IDs. Implementation history lives in `DEVELOPMENT_CHANGELOG.md` | `CHANGELOG.md`, `DEVELOPMENT_CHANGELOG.md` |
| 7 | README consistency | Version banner, features, requirements, installation, upgrade, links and screenshots match the release | `README.md` |
| 8 | User guide accuracy | `docs/USAGE.md` covers every screen the user can reach, with the labels the interface shows | `docs/USAGE.md` |
| 9 | Settings documentation | Every user-facing setting has its exact label, place, default, range, step, unit, permissions, applicability, scope and whether a reload is needed, and every stored key appears in `docs/SETTINGS.md` | `docs/SETTINGS.md`, `python scripts/check-settings-docs.py`, compared with `source/core/defaults.js`, `setting_keys.json` and the settings components |
| 10 | Installation and upgrade | A clean install works, and an upgrade from the previous release keeps configuration, sessions, history, money, targets, plans, schedules, notification rules, appearance and layouts. Migrations have a test | Python suite; `docs/INSTALLATION.md`; the migration tests |
| 11 | HACS packaging | `manifest.json`, `hacs.json`, one integration folder, translations, frontend, images, fonts, licences and notices are present; no development artifact, backup, cache, report or screenshot is inside the package | the file inventory compared with the previous tag |
| 12 | Dependencies and licences | Every runtime import resolves inside the package or through a supported Home Assistant resource; third-party notices name every bundled library | import check, `THIRD_PARTY_NOTICES.md`, `licenses/` |
| 13 | Security and permissions | Administrator-only writes, per-user and per-vehicle isolation, authorized WebSocket operations, no credentials or personal data in the package or the docs | security and permission tests; a scan of the package for secrets |
| 14 | Real-device acceptance | The owner confirms the release on a real phone and a computer against the deployed build | the owner's acceptance, recorded as such. A synthetic browser run is not owner acceptance |
| 15 | Recovery checkpoint | A complete recoverable pre-edit checkpoint exists under `.claude/backups/…` (`HEAD`, `files.txt`, full `tree.tar` including relevant untracked files, `worktree.patch`) and a backup of the deployed files exists before the release starts; checkpoints are preserved | `.claude/backups/…`; the bundle or archive with its verification |
| 16 | Git inventory | Branch, HEAD, `origin`, ahead/behind, staged and untracked state are known; the exact files of the release are listed; no private file is included | `git status`, `git diff --stat`, the plan's file list |
| 17 | Graphify freshness | The graph, the fingerprint, the operation links and `GRAPH_RECORD.md` match the released tree | `graphify update .`, `npm run graph:fingerprint`, `npm run graph:links` |
| 18 | Consolidated release validation | `python scripts/validate.py --release` on the frozen tree, with the counts, the duration, the exit code, the log path and `--check-registry` COMPLETE | the validation report; CI-only checks stay PENDING CI |
| 19 | GitHub CI | The Validate run of the released SHA succeeds: tests, generated-file diff, hassfest, HACS | the GitHub run of that SHA. A local pass is not a CI pass |
| 20 | Publication approval | The owner approves the exact version, branch and PLAN_ID; tag and release do not already exist | `.claude/release.py plan` output and the owner's approval |
| 21 | Home Assistant Date and Time Compliance | Every user-visible date/time follows the effective HA date format, time format, language/locale and server/local time zone through the shared `source/ui/formatters.js` helper; no hard-coded presentation formats or bypassing `toLocale*`/`Intl`; machine values, storage and scheduling semantics unchanged; preference regression coverage passes; Until full saves need only a start time with no invented end shown | `node tests/test_formatters.cjs`, `tests/test_preconditioning_ui.cjs` (`haCompliance`), affected chart/Control Center/card/charge-plan suites; `DEVELOPMENT_CHANGELOG.md` note on the round |
| 22 | Home Assistant Number Format Compliance | Every user-visible number and money value follows the effective Home Assistant number-format preference through the shared `source/ui/formatters.js` helpers (`numberLocale`, `format().numberLocale`, `haNumber`, `haMoney`), independent of language; precision, rounding, units, currency identity, unknown-currency codes, zero and unknown/unavailable states are preserved; raw values, calculations and inputs stay unchanged; the backend notification limitation is documented | `node tests/test_formatters.cjs`; affected browser number-format checks; `DEVELOPMENT_CHANGELOG.md` note on the round |

## Before the gates: package

- Keep manifest, npm package and tag on one version.
- Build and commit the generated frontend files with their source, and keep every `.gz` equal to its `.js`.
- Keep HACS metadata, translations, local assets, licences and third-party notices in the repository.
- Check README links and the usage, settings, installation, preconditioning and notification guides.
- Exclude local screenshots, validation reports, caches, `node_modules`, `.storage`, `*.sqlite` and personal files.

## Local checks (the engine runs these; do not repeat by hand when `release.py` does)

- `python -m unittest discover -s tests -v`
- `npm ci --ignore-scripts`
- `npm run build`
- `python scripts/check-settings-docs.py`
- `npm run test:curve`
- `npx playwright-core install chromium`
- `npm run test:browser`
- `MEMORY_ONLY=1 npm run test:browser` (PowerShell: set `$env:MEMORY_ONLY='1'` first)

The Python suite uses Home Assistant test doubles. The browser suite runs the generated frontend against a simulated
Home Assistant API.

## Home Assistant and phone checks

- Install, restart, add the integration and confirm vehicle discovery.
- Add a card to a dashboard and confirm a change made in one editing surface appears in the other.
- Check a real charging session, a stop, recovery after a restart and the saved curve.
- Assign a location and a receipt, then check the saved cost and the archive backup.
- Test notification delivery and one supported action on each phone platform.
- Test Live charging start, update and end on the phones you support.

## Marketplace package checks

- Keep `hacs.json` at the repository root; Marketplace uses that filename.
- Keep exactly one integration under `custom_components/`, including runtime assets, brand files and third-party
  licences.
- Check the repository description, topics, enabled issues and the release tag before requesting catalog inclusion.

## Publish

- Review the final diff and choose the release commit.
- Push to the owner's repository.
- Check the Tests, hassfest and HACS jobs on GitHub.
- Tag the reviewed version, publish its release notes, and verify the tag, title, flags and author.
- Install or update through Marketplace on the newest supported Home Assistant, and through HACS on older supported
  versions; verify the installed version.

Do not describe an unperformed device or Home Assistant check as passed.
