# Design system: Hospital Management client

A calm, clinical, trustworthy interface for patients, doctors and admins in Bangladesh. People come here to get something done: book a serial, read a report, approve a doctor. The UI should look like a well-run clinic's front desk, not a startup landing page. Familiar patterns, clear states, no decoration.

All tokens, the daisyUI custom `light` theme mapping, and shared utility classes live in `src/index.css`. Shared UI primitives live in `src/component/UI/index.jsx`.

## Colour (use only these)
Tailwind utilities come from `@theme` in `src/index.css`, alongside a custom daisyUI `light` theme (`@plugin "daisyui/theme"`). You can also use the CSS variables.

| Role | Utility | Value |
|---|---|---|
| Text | `text-ink` | `#102a2e` |
| Secondary text | `text-muted` | `#52686d` |
| Borders, dividers | `border-line` | `#dce4e2` |
| Page background | `bg-canvas` | `#f3f6f5` |
| Cards, panels | `bg-surface` / `bg-white` | `#ffffff` |
| Brand, primary actions, active state | `bg-brand`, `text-brand`, `bg-brand-soft` | teal `#147d78`; hover `brand-strong` `#0f6662`; soft `#e8f3f2` / `rgb(20 125 120 / 0.07)` |
| Headings on dark, navigation accents | `text-navy` | `#163d4b` |
| Success, approved, completed | `text-success`, `bg-success-soft` | `#1f6f4a` / `#e6f4ec` |
| Warning, pending | `text-warn`, `bg-warn-soft` | `#a75d16` / `#fdf2e0` |
| Danger, cancelled, rejected | `text-danger`, `bg-danger-soft` | `#a33d3d` / `#faeaea` |

Neutral greys use Tailwind `slate-*` sparingly. Do not use `violet`, `purple`, `indigo`, `fuchsia`, `pink`, `sky`, `cyan` or `blue` anywhere. Teal shades outside the tokens are also out (except the light-teal wordmark `#73d7d1` inside `Logo` on dark backgrounds).

## Logo
- Shared component: `src/component/Brand/Logo.jsx` (`size = 32`, `withText = true`, `tone = "dark" | "light"`), paired with `public/favicon.svg`.
- Mark: a rounded-square teal (`#147d78`) tile containing a white medical cross built from two overlapping rounded bars (`aria-hidden="true"`).
- Wordmark: `MediCare` in `font-display` (weight 700, `-0.02em` tracking), with "Medi" in `text-ink` and "Care" in `text-brand` (or white and `#73d7d1` for `tone="light"` on dark surfaces).
- Wrapper carries `aria-label="MediCare"`; use `Logo` in the navbar, footer, dashboard sidebar header and auth pages instead of ad-hoc icons.

## Type
- Display & brand: **Plus Jakarta Sans** (600–800), `--font-display`, used on `h1–h3`, `.app-heading`, `.app-section-title` and the `MediCare` wordmark with tight letter-spacing (`-0.02em` / `-0.025em`).
- UI & body: **Figtree** (400–700), `--font-sans`, body `15–16px` (`line-height: 1.55`), `text-ink`. Secondary: `text-muted`.
- Page headings (`.app-heading`): `28–32px` (`clamp(1.75rem, 2.5vw, 2rem)`), bold.
- Section titles (`.app-section-title`): `19px` (`1.1875rem`), semibold.
- Labels (`.app-label`): `13–14px`, medium (`500`).
- Emphasis comes from weight (600/700) and size, never from colour gradients.
- Numbers in tables, stats, fees, serials and times use tabular numerals (`font-variant-numeric: tabular-nums`, set on `.app-table-wrap td`, `.app-stat dd` and `.tabular-nums`) with semibold weight.

## Layout & Surfaces
- Page wrapper: `<div className="bg-canvas min-h-screen"><div className="app-content">` (centred, max `1440px` via `--content-max`, responsive side padding `24px` desktop / `16px` mobile). Start the page with `PageHeader` (title, optional description, optional primary action).
- Top navbar: `64px` (`h-16`) sticky light glass bar (`bg-white/80` + `backdrop-blur-md`), crisp active link pill (`bg-brand-soft text-brand-strong`), `44px` account chip and mobile menu trigger.
- Cards (`.app-surface`): white `#ffffff`, `14px` radius, `1px solid rgb(16 42 46 / 0.08)` border, layered shadow `0 1px 2px rgb(16 42 46 / 0.05), 0 4px 16px rgb(16 42 46 / 0.06)`, with `p-5` or `p-6` inside. Never nest a white surface inside a white surface.
- Tinted info panels (`.app-panel-soft`): brand-soft tint (`rgb(20 125 120 / 0.07)` with `1px solid rgb(20 125 120 / 0.16)`, `12px` radius) to group key info such as fees, serials, date blocks and summary panels.
- Icon chips (`.app-icon-chip`): `34px × 34px`, `10px` radius, tinted teal (`rgb(20 125 120 / 0.1)`), holding `16–18px` `react-icons`.
- Lists of records: use a table (`.app-table-wrap`) on desktop. On narrow screens, a stacked list of rows separated by `divide-y divide-line` inside `.app-surface`.
- Spacing: follow a 4/8px rhythm; `24–32px` gaps between sections; `44px` minimum tap targets on interactive controls.
- Radius: `10px` for controls (`.app-action`, `.app-input`, `.app-select`), `12px` for inner tinted panels and tab containers, `14px` for cards and tables. No `rounded-2xl`/`rounded-3xl`.

## Components and classes
- **Buttons:**
  - `.app-action` (solid teal, white text, `min-height: 44px`, `10px` radius)
  - `.app-action app-action-secondary` (white with teal-tinted border `rgb(20 125 120 / 0.36)` and `#0f6662` text)
  - `.app-action app-action-danger` (destructive)
  - `.app-action-sm` (compact padding while keeping `44px` tap target)
  - text links: `.app-link`
  - disabled state: the `disabled` attribute (already styled)
- **Forms:** wrap each field in `.app-field`, with `.app-label` (a real `<label htmlFor>`), `.app-input` on inputs/textareas, `.app-input.app-select` (or `.app-select`) on native `<select>` (custom inline SVG chevron, `44px` height, `10px` radius), `.app-checkbox` / `.app-radio` for custom-styled checkboxes and radios, `.app-help` for hints and `.app-error-text` for errors. Set `aria-invalid` on fields with errors.
- **Tabs and filters:** a segmented control `.app-tabs` (`#e5ecea` track, `12px` radius) with `role="tablist"` and `<button className="app-tab" role="tab" aria-selected={active}>` (white active pill with subtle shadow).
- **Figures:** `<dl className="app-stats">` with `<div className="app-stat"><dt>Label</dt><dd>12</dd></div>` in tabular numerals.
- **Status:** `StatusBadge` with tone `success` (approved, completed, active), `warning` (pending, waiting, draft), `danger` (rejected, cancelled, suspended, inactive) or `neutral`. Always show the word, not just a colour.
- **States:** `LoadingState`, `EmptyState` (say what is empty and what to do next) and `ErrorState` (with `onRetry`).
- **Notices:** `.app-notice app-notice-success|warning|danger` for inline messages. They use a full border plus a tint.

## Bans (remove wherever found)
- Gradient backgrounds (`bg-gradient-to-*`, `bg-linear-*`, `from-*/via-*/to-*`) and gradient text.
- A coloured bar down one side of a box (`border-l-4`, `border-left` accents and the like). Use a full border, a tint, or a leading icon chip or label.
- Glass/blur decoration (`backdrop-blur`), big coloured glows, `shadow-xl`/`shadow-2xl`.
  - Exception: the top navbar may use a light glass effect (`bg-white/80` + `backdrop-blur-md`); nothing else.
- Kicker or eyebrow labels above headings, and decorative section numbers (step numbers `1, 2, 3` are allowed only for real multi-step flows such as booking).
- Emoji used as icons. Icons come from `react-icons`, `16–18px`, inheriting the text colour or inside `.app-icon-chip`.
- Purple, violet, indigo, sky, cyan or blue accents, and decorative blobs.
- Fake stats, ratings or testimonials.

## Copy
- Plain, specific English. Buttons name their action ("Book appointment", "View profile", "Order lab tests").
- Errors say what went wrong and how to fix it.
- Dates are shown as the app formats them (`formatDateLabel`). Money is shown as `৳ 500`.
