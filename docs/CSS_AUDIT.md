# CSS audit register — Deepal Companion 2.1.2

The stylesheet register for the interface. It records what was measured, what was removed, what was kept on
purpose, and what is deferred. Application version 2.1.2, frontend revision `20261213-01`.

## Method

1. A script splits each stylesheet into selectors and declarations. A class name counts as unused only when it
   appears in no JavaScript module, no Python file, no HTML template and no YAML file, and when no class name is
   built at runtime by string joining.
2. A selector is removed only when **every** class name in it is unused. A rule that mixes a live and an unused
   class keeps its live selector (for example `.charge-type` stays, `.charge-status` leaves the same rule).
3. The browser test then walks every shadow root of the running panel and the cards and fails if any rendered
   element still carries a removed class name. This proves the removal cannot change what is drawn.

## Removed

### Integration page stylesheet (`custom_components/deepal_companion/frontend/companion-panel.css`)

| Family | Unused class names | What it was |
|---|---|---|
| `local-*` | 19 | the old local notification board (replaced by the Alert Center) |
| `app-*`, `advanced-editor` | 12 | the old settings editor rows |
| `profile-*` | 6 | the old inline profile box (`ps-*` header, toggle and body) |
| `ps-*` | 8 | the same old profile box |
| `preview-*` | 6 | the old preview column and its notes |
| `charge-*` | 3 | the old session-card rows (`charge-session-date`, `charge-status`, `charge-battery-track`) |
| `vehicle-management`, `workflow`, `guide-steps`, `inline-session-editor`, `settings-heading`, `settings-layout`, `single-layout`, `design-controls`, `header-add-dashboard`, `live-preview` | 10 | the old settings page layout and its guide |

- 69 unused class names, **163 selectors and 144 rules** removed.
- Raw size 72,235 → 58,553 bytes (**−13,682, −18.9 %**). Gzip 14,171 → 12,199 bytes (**−1,972, −13.9 %**).
- Rule count 697 → 551 (the count includes the at-rule blocks that lost every inner rule).

### Card bundle (`source/card.js`)

- The `.asw` alert-grid block (7 rules, 980 bytes) and its `--sw` / `--swi` variables. No markup carries the
  class, and nothing defines the two variables, so `.blk` never drew a colour.
- Built bundle: 843,615 → 842,630 bytes raw (**−985**), 257,388 → 257,224 bytes gzip (**−164**).

### Kept on purpose

- `.cost-summary` and `.cost-total`: the owner asked to keep them. The live Costs page reads the **attribute**
  `[data-cost-total]`, not this class, so the rules stay as a documented spare.
- `.charge-type`, `.cc-location-details>summary::after`, `.danger`, `.dashboard-guide`, `.stage`, `.actions` and
  every other class that shares a rule with an unused selector.

## Corrected variables

- `--cc` in `source/styles/card-tile-details.css` was used four times and defined nowhere, so the browser dropped
  the colour of the charge capture price, its label icon and the bar. All four now use `--ds-ac`, the shared accent
  token that the badge of the same tile already used. Measured in the harness: the price and the icon resolve to
  `rgb(52, 211, 153)` with the green accent and follow a light theme.

## Duplicate declaration

- `.box.wide` had `max-height:94%` in `card-dialogs.css` and `92%` in `card-dialog-content.css`, which loads later,
  so 92 % was the value in effect. The 94 % line is removed and the applied 92 % stays.

## Deferred design-system work

Recorded, not changed, because each one alters the look and needs its own visual round:

1. **Breakpoints:** 29 values in use, with four "one pixel apart" pairs (359/360, 639/640, 680/681, 699/700,
   760/761). A set of about ten (360, 430, 480, 600, 640, 700, 760, 900) would be easier to keep consistent.
2. **Icon buttons:** 13 square sizes (22 to 46 px) and more than 90 `min-height` values below the 44 px baseline.
   One icon-button class with size variants would remove the per-row overrides.
3. **Typography:** 25 font sizes from 9 to 40 px, including half-pixel steps (10.5, 11.5, 12.5, 13.5, 14.5).
   A type scale is a whole-interface change.
4. **`!important`:** 254 rules use it, mostly the reduced-motion and card-off blocks and Home Assistant component
   overrides. They are justified and stay.

## Verification of this round

- `npm run build` once, then `npm run test:assets` (226 files, `rev=20261213-01`), `npm run test:colours`
  (593 literals, no undefined token), `npm run test:language` (PASS).
- `CONTROL_CENTER_ONLY=1 node tests/test_browser.cjs` — the Control Center suite, including the iOS defects.
- `node tests/test_energy_sheet.cjs` — the Energy and Costs window.
- Visual sweep (`.claude/tmp/css_visual.cjs`, screenshots in `.claude/tmp/shots-after/`): 10 surfaces at 390 and
  1280 px in a dark and a light theme; every rendered class token checked against the removed list (0 hits);
  no horizontal scroll on the page.
