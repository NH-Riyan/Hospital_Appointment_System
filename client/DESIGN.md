# Design system: Hospital Management client

A calm, clinical, trustworthy interface for patients, doctors and admins in Bangladesh. People come here to get something done: book a serial, read a report, approve a doctor. The UI should look like a well-run clinic's front desk, not a startup landing page. Familiar patterns, clear states, no decoration.

All tokens and classes live in `src/index.css`. Shared components live in `src/component/UI/index.jsx`.

## Colour (use only these)
Tailwind utilities come from `@theme`. You can also use the CSS variables.

| Role | Utility | Value |
|---|---|---|
| Text | `text-ink` | #18303b |
| Secondary text | `text-muted` | #5d7079 |
| Borders, dividers | `border-line` | #d9e2e5 |
| Page background | `bg-canvas` | #f3f6f7 |
| Cards, panels | `bg-surface` / `bg-white` | #ffffff |
| Brand, primary actions, active state | `bg-brand`, `text-brand`, `bg-brand-soft` | teal #147d78; hover `brand-strong` #0d6864 |
| Headings on dark, navigation accents | `text-navy` | #163d4b |
| Warning, pending | `text-warn`, `bg-warn-soft` | amber |
| Danger, cancelled, rejected | `text-danger`, `bg-danger-soft` | red |

Neutral greys use Tailwind `slate-*` sparingly (for example `slate-50`/`slate-100` fills). Do not use `violet`, `purple`, `indigo`, `fuchsia`, `pink`, `sky`, `cyan` or `blue` anywhere. Teal shades outside the tokens are also out.

## Type
- Public Sans, already loaded. Page title: `PageHeader` / `.app-heading`. Section title: `.app-section-title`. Body: 15–16px, `text-ink`. Secondary: `text-muted text-sm`.
- Emphasis comes from weight (600/700) and size, never from colour gradients.
- Numbers in tables and figures use tabular numerals (already set in `.app-table-wrap td` and `.app-stat dd`).

## Layout
- Page wrapper: `<div className="app-content">` (centred, max 1440px, responsive padding). Start the page with `PageHeader` (title, optional description, optional primary action).
- Panels: `.app-surface` (white, 1px line border, 10px radius, faint shadow), with `p-5` or `p-6` inside. Never nest a surface inside a surface. Use a divider (`border-t border-line`) or spacing instead.
- Lists of records: use a table (`.app-table-wrap`) on desktop. On narrow screens, a stacked list of rows separated by `divide-y divide-line` is fine. Don't use a grid of identical icon cards.
- Spacing: tight inside a group (`gap-2`/`gap-3`), generous between groups (`gap-6`/`gap-8`). Leave more space above a heading than below it.
- Radius: 6px for controls, 8–10px for panels. No `rounded-2xl`/`rounded-3xl`. Avatars may be `rounded-full`.

## Components and classes
- **Buttons:**
  - `.app-action` (primary)
  - `.app-action app-action-secondary`
  - `.app-action app-action-danger` (destructive)
  - add `.app-action-sm` for row actions
  - text links: `.app-link`
  - disabled state: the `disabled` attribute (already styled)
- **Forms:** wrap each field in `.app-field`, with `.app-label` (a real `<label htmlFor>`), `.app-input` on the input/select/textarea, `.app-help` for hints and `.app-error-text` for errors. Set `aria-invalid` on fields with errors.
- **Tabs and filters:** a `.app-tabs` container with `role="tablist"` and `<button className="app-tab" role="tab" aria-selected={active}>` inside.
- **Figures:** `<dl className="app-stats">` with `<div className="app-stat"><dt>Label</dt><dd>12</dd></div>`. Plain numbers with labels: no icons, coloured tiles, big hero numbers or progress rings.
- **Status:** `StatusBadge` with tone `success` (approved, completed, active), `warning` (pending, waiting, draft), `danger` (rejected, cancelled, suspended, inactive) or `neutral`. Always show the word, not just a colour.
- **States:** `LoadingState`, `EmptyState` (say what is empty and what to do next) and `ErrorState` (with `onRetry`).
- **Notices:** `.app-notice app-notice-success|warning|danger` for inline messages. They use a full border plus a tint.

## Bans (remove wherever found)
- Gradient backgrounds (`bg-gradient-to-*`, `bg-linear-*`, `from-*/via-*/to-*`) and gradient text.
- A coloured bar down one side of a box (`border-l-4`, `border-left` accents and the like). Use a full border, a tint, or a leading icon or label.
- Glass/blur decoration (`backdrop-blur`), big coloured glows, `shadow-xl`/`shadow-2xl`.
- Kicker or eyebrow labels above headings, and decorative section numbers.
- Emoji used as icons. Icons come from `react-icons`, one family per file where possible, sized 16–20px, inheriting the text colour.
- Purple, violet, indigo, sky or blue accents, and colourful icon tiles behind every heading.
- Decorative "hero metric" blocks on app pages.

## Copy
- Plain, specific English. Buttons name their action ("Book serial", "Upload report", "Approve doctor").
- Errors say what went wrong and how to fix it.
- Dates are shown as the app formats them (`formatDateLabel`). Money is shown as `৳ 500`.
