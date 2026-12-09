export type TemporalDate
  = | Temporal.PlainDate
    | Temporal.PlainDateTime
    | Temporal.ZonedDateTime
    | Temporal.Instant
    | Temporal.PlainYearMonth

export type DatetimeStrict = TemporalDate | Date | number | string
export type Datetime = DatetimeStrict | null | undefined
