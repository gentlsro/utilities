# Dates: Native `Temporal` Migration Guide

`@gentl/utilities` and `@gentl/ui` use native [Temporal](https://tc39.es/proposal-temporal/) directly instead of `dayjs` or a dayjs-shaped wrapper class.

- `dayjs`, `$date`, `$duration`, `DateValue`, and `DurationValue` are removed.
- Calendar dates (pickers, `Day`, `Period`, `DateInput` without `format`) use **`Temporal.PlainDate`**.
- Date-times with a zone (`DateTimeFullInput`, `parseValue`, date filters) use **`Temporal.ZonedDateTime`**.
- Exact timestamps use **`Temporal.Instant`**.
- `Datetime` accepts `TemporalDate | Date | number | string | null | undefined`, where `TemporalDate` is `Temporal.PlainDate | Temporal.PlainDateTime | Temporal.ZonedDateTime | Temporal.Instant | Temporal.PlainYearMonth`.

## Runtime Requirements

- **Temporal polyfill:** Chrome, Firefox, and Node 26 ship native `Temporal`. `app/plugins/temporal.ts` (client, loaded on demand) and `server/plugins/temporal.ts` (Nitro) install `temporal-polyfill/global` when `Temporal` is missing.
- **No `Temporal` calls at module top level** in code that evaluates before plugins run. Call `today()`, `now()`, or `Temporal.*` inside functions, composables, or components.
- **TypeScript:** include `esnext.temporal` (or `@types` via `temporal-polyfill`) in `tsconfig`.
- **Vue 3.6 & `klona` & `isEqual`:** Vue 3.6 does not wrap `Temporal` instances in proxies, `klona` preserves them as-is, and `isEqual` compares all Temporal types by value.

## Helper Toolkit (`shared/utils/date.ts`)

All helpers are auto-imported in Nuxt apps and Nitro. Outside a Nuxt layer, import from `@gentl/utilities/shared/utils/date`.

| Helper | Purpose |
| --- | --- |
| `today(timeZone?)` | Current calendar `Temporal.PlainDate` (uses `Date.now()`, fake-timer friendly) |
| `now(timeZone?)` | Current `Temporal.ZonedDateTime` |
| `nowInstant()` | Current `Temporal.Instant` |
| `localTimeZone()` | Active IANA time zone ID |
| `toPlainDate(input, options?)` | Parse `Datetime` → `Temporal.PlainDate \| undefined` |
| `toZonedDateTime(input, options?)` | Parse `Datetime` → `Temporal.ZonedDateTime \| undefined` |
| `toInstant(input, options?)` | Parse `Datetime` → `Temporal.Instant \| undefined` |
| `startOf(date, unit)` / `endOf(date, unit)` | Boundaries (`year`, `quarter`, `month`, `week`, `isoWeek`, `day`, plus `hour`/`minute`/`second` for `ZonedDateTime`) |
| `isSameDay(a, b)` | Whether two `PlainDate` / `PlainDateTime` / `ZonedDateTime` values fall on the same calendar day |
| `isBetweenDates(date, start, end, inclusivity?)` | Inclusive/exclusive calendar range check (`'[]'`, `'()'`, `'[)'`, `'(]'`) |
| `formatDatePattern(date, template, locale?)` | Explicit token formatting (`YYYY-MM-DD HH:mm:ss`, `DD.MM.YYYY`, `[escaped]`) |
| `parseDatePattern(text, format)` | Strict format parsing (rejects rollover dates like `30.02.2026`) |
| `isTemporalDate` / `isPlainDate` / `isZonedDateTime` / `isInstant` | Realm-safe type guards |

> **Important behavioral change:** `toPlainDate(undefined)` and `toZonedDateTime(undefined)` return `undefined` (not "now"). Call `today()` or `now()` explicitly when you want the current date/time.

## Key Differences from `dayjs`

| dayjs / old `$date` | Native `Temporal` + Utilities |
| --- | --- |
| `$date()` | `now()` (or `today()` for a calendar date) |
| `$date(val).format('YYYY-MM-DD')` | `toPlainDate(val)?.toString()` |
| `$date(val).format('YYYY-MM')` | `toPlainDate(val)?.toPlainYearMonth().toString()` |
| `$date(val).year()` / `.month()` / `.date()` | `d.year` / `d.month` (**1-based: 1..12!**) / `d.day` |
| `$date(val).day()` (0=Sun..6=Sat) | `d.dayOfWeek` (**1=Mon..7=Sun!**; use `d.dayOfWeek % 7` for Sunday=0) |
| `d.add(1, 'day')` | `d.add({ days: 1 })` |
| `d.month(0)` (January) | `d.with({ month: 1 })` |
| `d.startOf('month')` | `startOf(d, 'month')` |
| `a.isBefore(b)` / `a < b` | `Temporal.PlainDate.compare(a, b) < 0` or `Temporal.Instant.compare(a.toInstant(), b.toInstant()) < 0` |
| `a.isSame(b, 'day')` | `isSameDay(a, b)` |
| `d.valueOf()` | `d.epochMilliseconds` (on `ZonedDateTime` / `Instant`) |
| `d.toISOString()` | `d.toInstant().toString()` (or `d.toString()` on `PlainDate` / `Instant`) |
| `$duration(15, 'minute').as('ms')` | `15 * 60 * 1000` or `useDuration()` / `Temporal.Duration` |

## Breaking Component Changes

- **`DatePicker` & `DateInput` (without `format`):** emit `Temporal.PlainDate` (instead of `DateValue`). `disabledDays` and `allowedDays` callbacks receive `Temporal.PlainDate`.
- **`DateTimeFullInput`:** emits `Temporal.ZonedDateTime`.
- **`Period` (`getPeriod`, `getExtendedPeriod`, `DatePicker` `@update:period`):** `{ periodStart: Temporal.PlainDate, periodEnd: Temporal.PlainDate }`.
- **`Day` (`day.model.ts`):** `day.dateObj` is `Temporal.PlainDate`. `day.dayOfWeek` remains `0..6` (`DayEnum`) for `excludedDays` compatibility.
- **`parseValue` (date types without `dateFormat`):** returns `Temporal.ZonedDateTime | undefined`.

## Codemod

Run the migration script to apply safe mechanical rewrites and report ambiguous or off-by-one sites (`.month()`, `.day()`, `.diff()`, remaining `$date(...)` calls) for review:

```bash
node packages/Utilities/scripts/dayjs-to-temporal.mjs <dir>...          # dry run
node packages/Utilities/scripts/dayjs-to-temporal.mjs --write <dir>...  # apply safe rewrites
```
