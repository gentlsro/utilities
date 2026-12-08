# `$date`: from dayjs to Temporal

`$date()` and `$duration()` keep their dayjs signatures and methods, but run on
[Temporal](https://tc39.es/proposal-temporal/) instead of dayjs. App code that calls `$date(...)` needs no change.

- `$date(input, format?, strict?)` returns a `GentlDate` (the `Dayjs` type name is kept as an alias).
- `$duration(input, unit?)` returns a `GentlDuration`.
- A `dayjs` stand-in is auto-imported too, so leftover `dayjs(...)`, `dayjs.utc`, `dayjs.tz`, `dayjs.unix`,
  `dayjs.isDayjs` and `dayjs.duration` calls keep working. `dayjs.extend` does nothing.
- To get native Temporal, call `toZonedDateTime()` or `toPlainDate()`.

The code is in `shared/date/`. `test/date/parity.test.ts` runs the same operations through dayjs (with the
plugins the apps loaded) and through `$date`, in 6 process time zones (Prague, New York, Santiago, Lord Howe,
Kolkata, UTC) and in local, UTC and named-zone modes. Every result must match, except the cases in
`test/date/known-differences.ts`. That list fails the test when a new difference appears and when an entry no
longer matches anything.

## Requirements

- **Temporal runtime.** Chrome, Firefox and Node 26 have Temporal. Node 20/24 (our servers) and older
  browsers do not.
  The apps must load `temporal-polyfill` before the first `$date()` call. Until the polyfill and its Nuxt and
  Nitro plugins are added, `$date` works only where Temporal is native.
- **No `$date()` at module scope** in code that runs before plugins (for example a top-level
  `const today = $date()` in a shared module). Create the date inside a function or a composable.
- **Types:** TypeScript's `esnext.temporal` lib supplies the `Temporal` types.

## What changes (Temporal wins)

Where dayjs was wrong, `$date` follows Temporal. These are the 7 entries in `known-differences.ts`:

1. **A time in the repeated hour keeps its offset.** Moving a date that is in the second 02:00–03:00 of a
   DST fall-back (with `set`, `startOf`, `add` of days and so on) keeps the same offset when the result is still
   in that hour. dayjs jumped to the first occurrence, one hour earlier.
2. **Dates in a named zone follow that zone's DST.** dayjs' timezone plugin kept a fixed offset after
   `.tz(zone)`, so `add`, `startOf` and `set` across a DST change gave a time one hour off. `$date` computes in
   the zone.
3. **`tz(zone, true)` and `utc(true)` keep the wall-clock time** exactly, also near a DST change.
   dayjs could move it by an hour.
4. **`dayjs.tz('2024-03-31 02:30', zone)` in a DST gap or overlap** gives what Temporal's `'compatible'` rule
   gives: a skipped time moves forward, a repeated time takes the earlier instant. dayjs sometimes gave an
   instant one hour off.
5. **A fraction of a second is decimal.** `'12:00:00.5'` is 500 ms; dayjs read it as 5 ms.
6. **`dayjs.utc(text, [formats])` parses in UTC.** dayjs read the text in local time when given an array of
   formats, then switched to UTC.
7. **Historical offsets keep their minutes.** Dates before about 1900 use local mean time (Prague is
   +00:57:44). dayjs rounded the offset to whole minutes or 15-minute steps.

## What stays as in dayjs (on purpose)

These are odd, but app code may rely on them, so `$date` keeps them:

- **`add(duration)` adds exact milliseconds; `subtract(duration)` works field by field.** A 1-day duration
  added across a DST change gives 23 or 25 hours on the clock. Use `add(1, 'day')` for calendar days.
- **Unknown units are milliseconds.** `add(1, 'isoWeek')` adds 1 ms (dayjs has no `isoWeek` unit for `add`).
  `getPeriod` in `useDateUtils` does this today; that bug is older than this change and is not fixed here.
- **Weeks start on Sunday** for `startOf('week')`. Use `'isoWeek'` for Monday.
- **Names are English** (`MMMM`, `dddd`) unless `.locale(...)` is set; other locales come from `Intl`.
- **`{ utc: undefined }` means UTC** for `$date`, because the key is present. The `dayjs` stand-in reads
  `!!utc`, as dayjs did.
- **Lenient parsing:** `'2024-02-31'` rolls over to 2 March; format parsing ignores separators; `strict`
  formats the result back and compares.
- **Fractional amounts:** `add(1.5, 'month')` adds 1 month, `add(1.5, 'day')` rounds to 2 days.
- **Instances are plain objects** (epoch ms, mode, zone, locale), so `klona`, `cloneDeep`, `isEqual`, `<`,
  `+date`, `JSON.stringify` and Vue refs work as before. Vue does not proxy them (`__v_skip`).

## Moving code that imports dayjs directly

`scripts/dayjs-to-temporal.mjs` removes direct dayjs imports and lists what needs a person:

```bash
node packages/Utilities/scripts/dayjs-to-temporal.mjs <dir>...          # dry run
node packages/Utilities/scripts/dayjs-to-temporal.mjs --write <dir>...  # apply
```

It removes `import dayjs from 'dayjs'`, plugin and locale imports and `dayjs.extend(...)`, and renames
`dayjs.Dayjs` to `Dayjs`, `ConfigType` to `Datetime` and `OptionType` to `DateOptionType` (only where the file
imported them from dayjs). Inside a Nuxt layer the names are auto-imported. Specs and files outside a layer get
an explicit `import { dayjs } from '@gentl/utilities/shared/utils/$date'` (with the types they use). Files that
set dayjs up (old `$date.ts` copies) are left alone and listed for deletion. It also lists `.week()`, relative
time (`fromNow`, `humanize`), dayjs internals (`$d`, `$y`), aliased imports and global locale settings.

Applied to copies of the apps on 2026-12-08, it changed:

- **playground:** `UI/.../table-serialize-filters.ts` and `UI/.../pivot-group-key-value.spec.ts`.
- **mono_new:** the same two UI files (also in the DynamicGrid copy), plus the old Utilities copies, plus
  `apps/api/domains/Reservation/services/compute-slots.ts`, which gets the explicit import. The API runs on
  Node 24, so it needs the polyfill first.
- **app-lc and app-tasks:** only their vendored `libs/Utilities` and `libs/UI` copies, which this layer replaces.

Nothing was flagged for a person apart from the old dayjs setup files.

## Performance

These are 20,000 operations on Node 26 with native Temporal:

| Operation                                  | `$date` | dayjs |
| ------------------------------------------ | ------- | ----- |
| `format()`                                 | 45 ms   | 40 ms |
| `isSame(other, 'day')`                     | 82 ms   | 81 ms |
| parse + `startOf('day')` + `add(1, 'day')` | 117 ms  | 56 ms |

Parsing and calendar math are about 2× slower than dayjs. Formatting and comparing are about the same. With
the polyfill, expect slower calendar math. Each instance keeps its `ZonedDateTime` in a cache, so a chain on
one date computes it once.
