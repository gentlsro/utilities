# Dates: Native `Temporal` Migration Guide

The reference for the date part of [Upgrading to 2.3-vapor](../../UI/docs/en-US/migration-2.3-vapor.md), which lists every
breaking change of the release.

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

| Helper                                                             | Purpose                                                                                                              |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `today(timeZone?)`                                                 | Current calendar `Temporal.PlainDate` (uses `Date.now()`, fake-timer friendly)                                       |
| `now(timeZone?)`                                                   | Current `Temporal.ZonedDateTime`                                                                                     |
| `nowInstant()`                                                     | Current `Temporal.Instant`                                                                                           |
| `localTimeZone()`                                                  | Active IANA time zone ID                                                                                             |
| `toPlainDate(input, options?)`                                     | Parse `Datetime` → `Temporal.PlainDate \| undefined`                                                                 |
| `toZonedDateTime(input, options?)`                                 | Parse `Datetime` → `Temporal.ZonedDateTime \| undefined`                                                             |
| `toInstant(input, options?)`                                       | Parse `Datetime` → `Temporal.Instant \| undefined`                                                                   |
| `startOf(date, unit)` / `endOf(date, unit)`                        | Boundaries (`year`, `quarter`, `month`, `week`, `isoWeek`, `day`, plus `hour`/`minute`/`second` for `ZonedDateTime`) |
| `isSameDay(a, b)`                                                  | Whether two `PlainDate` / `PlainDateTime` / `ZonedDateTime` values fall on the same calendar day                     |
| `isBetweenDates(date, start, end, inclusivity?)`                   | Inclusive/exclusive calendar range check (`'[]'`, `'()'`, `'[)'`, `'(]'`)                                            |
| `formatDatePattern(date, template, locale?)`                       | Explicit token formatting (`YYYY-MM-DD HH:mm:ss`, `DD.MM.YYYY`, `[escaped]`)                                         |
| `parseDatePattern(text, format)`                                   | Strict format parsing (rejects rollover dates like `30.02.2026`)                                                     |
| `isTemporalDate` / `isPlainDate` / `isZonedDateTime` / `isInstant` | Realm-safe type guards                                                                                               |

> **Important behavioral change:** `toPlainDate(undefined)` and `toZonedDateTime(undefined)` return `undefined` (not "now"). Call `today()` or `now()` explicitly when you want the current date/time.

## Key Differences from `dayjs`

| dayjs / old `$date`                          | Native `Temporal` + Utilities                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `$date()`                                    | `now()` (or `today()` for a calendar date)                                                             |
| `$date(val).format('YYYY-MM-DD')`            | `toPlainDate(val)?.toString()`                                                                         |
| `$date(val).format('YYYY-MM')`               | `toPlainDate(val)?.toPlainYearMonth().toString()`                                                      |
| `$date(val).year()` / `.month()` / `.date()` | `d.year` / `d.month` (**1-based: 1..12!**) / `d.day`                                                   |
| `$date(val).day()` (0=Sun..6=Sat)            | `d.dayOfWeek` (**1=Mon..7=Sun!**; use `d.dayOfWeek % 7` for Sunday=0)                                  |
| `d.add(1, 'day')`                            | `d.add({ days: 1 })`                                                                                   |
| `d.month(0)` (January)                       | `d.with({ month: 1 })`                                                                                 |
| `d.startOf('month')`                         | `startOf(d, 'month')`                                                                                  |
| `a.isBefore(b)` / `a < b`                    | `Temporal.PlainDate.compare(a, b) < 0` or `Temporal.Instant.compare(a.toInstant(), b.toInstant()) < 0` |
| `a.isSame(b, 'day')`                         | `isSameDay(a, b)`                                                                                      |
| `d.valueOf()`                                | `d.epochMilliseconds` (on `ZonedDateTime` / `Instant`)                                                 |
| `d.toISOString()`                            | `d.toInstant().toString()` (or `d.toString()` on `PlainDate` / `Instant`)                              |
| `$duration(15, 'minute').as('ms')`           | `15 * 60 * 1000` or `useDuration()` / `Temporal.Duration`                                              |
| `$date(undefined)`                           | `now()` / `today()` (the helpers return `undefined` for `undefined`)                                   |
| `d.toDate()`                                 | `new Date(d.epochMilliseconds)`                                                                        |
| `d.tz(zone)`                                 | `d.withTimeZone(zone)`                                                                                 |
| `d.utcOffset()`                              | `d.offsetNanoseconds / 6e10` (or `d.offset` for `+01:00`)                                              |
| `d.isoWeek()` / `d.isoWeekday()`             | `d.weekOfYear` / `d.dayOfWeek`                                                                         |
| `a.diff(b, 'day')`                           | `b.until(a, { largestUnit: 'day' }).days` (or `a.since(b, ...)`)                                       |
| `a.diff(b)` (ms)                             | `a.epochMilliseconds - b.epochMilliseconds`                                                            |
| `d.clone()`                                  | `d` (Temporal values are immutable)                                                                    |

`valueOf()` throws on every Temporal type, so `a < b`, `a - b` and `+d` throw too. Compare with `compare()` / `.equals()`, subtract epoch milliseconds.

## Format Tokens

`formatDatePattern` and `parseDatePattern` (and so `parseValue`/`formatValue` with `dateFormat`, `DateInput` with `format`) take these tokens:

`YYYY YY M MM MMM MMMM D DD d dd ddd dddd H HH h hh a A m mm s ss SSS Z ZZ`, with literal text in `[brackets]`.

dayjs tokens that are **not** supported, and print as literal text: `Q`, `Do`, `w`/`ww`/`W`/`WW`, `X`/`x`, `z`/`zzz`, and the localized `L`, `LL`, `LLL`, `LLLL`, `LT`, `LTS`. Use `Intl.DateTimeFormat` or `useDateUtils().formatDate(value, 'short' | 'long' | ...)` for localized output.

## Serialized Values (JSON, APIs, Saved Layouts)

No codemod can fix data, so check every place where a date value leaves the app:

| Value                                                            | `JSON.stringify` before (`DateValue`)                       | Now                                          |
| ---------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------- |
| `DatePicker` / `DateInput` model (`PlainDate`)                   | `"2026-12-08T23:00:00.000Z"` (local midnight as an instant) | `"2026-12-09"`                               |
| `DateTimeFullInput` model, `parseValue` result (`ZonedDateTime`) | `"2026-12-09T13:30:00.000Z"`                                | `"2026-12-09T14:30:00+01:00[Europe/Prague]"` |
| `Instant`                                                        | (same)                                                      | `"2026-12-09T13:30:00Z"`                     |

- `new Date(...)`, Prisma, Postgres and most backends **reject** the `[Zone]` suffix of a `ZonedDateTime`. Send `.toInstant().toString()` (or `.epochMilliseconds`) instead of the raw value.
- A `PlainDate` is a calendar day and serializes without a time. A backend that read the old instant and took its date in UTC got the previous day east of UTC; it now gets the day the user picked. Check endpoints that compensated for that.
- Saved layouts and filters keep loading: every old value is an ISO instant that the helpers still parse. Table filter URLs (`tableSerializeFilters`) still send `YYYY-MM-DD` for dates.

## Other Behaviour Changes

- **`useDateUtils().parseDate`** returns `Temporal.ZonedDateTime | undefined` (it returned an invalid `DateValue` before). **`getCalendarDateValue`** returns `Temporal.PlainDate`.
- **`getPeriod` / `getExtendedPeriod` `unit`** takes `'year' | 'quarter' | 'month' | 'week' | 'isoWeek' | 'day'`. dayjs short units (`'d'`, `'M'`, `'w'`) are gone.
- **`new Day(date, ...)`** throws a `RangeError` for an invalid date (it built an invalid day before).
- **Date validators** (`ark-validators`, `zod-validators`): an empty value (`''`, `null`, `undefined`, `0`) of a field that is not required is **valid**. Before, `''` and `null` failed, while `undefined` (read as now) and `0` (the epoch) passed.
- **`isValidDate`** returns `true` for any Temporal value (a Temporal value cannot be invalid).
- **`useDuration`** works on plain milliseconds; a month is still 1/12 of a 365-day year.
- **`MonthSelector` / `YearSelector`** still emit epoch milliseconds: no change.

### Where Temporal Gives Other Results Than dayjs

- A time in the repeated hour after a DST change keeps its offset; dayjs moved it to the first occurrence on any operation.
- Dates in a named zone follow that zone's DST; dayjs' `.tz()` kept the offset of the starting moment, so results that crossed a DST change were an hour off.
- A wall-clock time that a DST change skips moves forward; a repeated one takes the earlier instant.
- A fraction of a second is decimal: `12:30:45.5` is 500 ms (dayjs read 5 ms).
- Historical offsets keep their minutes (`+00:58` for Prague before 1891; dayjs rounded to 15 minutes). The instant is the same.

## Breaking Component Changes

- **`DatePicker` & `DateInput` (without `format`):** emit `Temporal.PlainDate` (instead of `DateValue`). `disabledDays` and `allowedDays` callbacks receive `Temporal.PlainDate`.
- **`DateTimeFullInput`:** emits `Temporal.ZonedDateTime`.
- **`DatePicker` `multi`:** every click (and Enter or Space) toggles a day, as in other multi-date calendars. A plain click no longer replaces the selection, and Ctrl and Shift (a span of days) do nothing special. The calendar runs on ui-sdk's Calendar; props, emits and the `day` slot are unchanged. In mono_new, `BuildingBlockAttendanceCalendar` uses `multi`.
- **`Period` (`getPeriod`, `getExtendedPeriod`, `DatePicker` `@update:period`):** `{ periodStart: Temporal.PlainDate, periodEnd: Temporal.PlainDate }`.
- **`Day` (`day.model.ts`):** `day.dateObj` is `Temporal.PlainDate`. `day.dayOfWeek` remains `0..6` (`DayEnum`) for `excludedDays` compatibility.
- **`parseValue` (date types without `dateFormat`):** returns `Temporal.ZonedDateTime | undefined`.

## Codemod

`scripts/dayjs-to-temporal.mjs` needs only Node (no dependencies). It applies the rewrites it can prove and lists every other site with its `file:line`:

```bash
node packages/Utilities/scripts/dayjs-to-temporal.mjs <dir>...          # dry run: what would change, what to review
node packages/Utilities/scripts/dayjs-to-temporal.mjs --write <dir>...  # apply the safe rewrites
```

It rewrites:

- dayjs imports, plugins, locales and `dayjs.extend(...)` (removed); `Dayjs` / `DateValue` → `TemporalDate`, `ConfigType` → `Datetime`
- `$date()` / `$date(undefined)` → `now()`; `.format('YYYY-MM-DD')` → `toPlainDate(x)?.toString()`; `.toISOString()` → `toInstant(x)?.toString()`; `.valueOf()`, `.isValid()`, `dayjs.utc/tz/unix(...)`, `isDayjs` / `isDateValue`
- `.add(n, 'day')` / `.subtract(n, 'week')` → `.add({ days: n })` / `.subtract({ weeks: n })`, for a literal unit
- `<template>` expressions too, in Nuxt apps (auto-imports)
- outside a Nuxt app, it adds the helper imports

It does not rewrite (and reports instead):

- the remaining `$date(x)` calls: choose `toPlainDate`, `toZonedDateTime` or `toInstant` by what the value means
- an argument that may be `undefined` (`x ?? undefined`, `a?.b`, `a || b`): dayjs read it as now
- `.startOf/.endOf`, `.diff`, comparisons, `.format(...)`, `.toDate()`, `.valueOf()`, getters/setters (`.month()` is 0-based in dayjs, `.day()` counts from Sunday), `.tz()`, `$duration`
- a helper call chained without `?.` (the `to*()` helpers return `undefined` for empty input)
- a rewrite to a helper name the file uses for its own variable (`const now = $date()`)

Run it again after you fix a file: it is idempotent, and the list shrinks to what is left. Expect most of the work to be in the review list, then run the type checker: `TemporalDate` types catch most of the rest.
