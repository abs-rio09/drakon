// Calendar days for the sales report, as the text the API reads: 2026-11-01.
// Always Bangladesh days, whatever the clock of this computer says.

const dhakaDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function dhakaDay(at: Date): string {
  return dhakaDayFormat.format(at)
}

// Day arithmetic on the calendar: UTC has no clock changes to trip over.
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export type ReportPreset = { label: string; from: string; to: string }

// The quick choices above the date boxes.
export function reportPresets(now: Date): ReportPreset[] {
  const today = dhakaDay(now)
  return [
    { label: 'Today', from: today, to: today },
    { label: '7 days', from: addDays(today, -6), to: today },
    { label: '30 days', from: addDays(today, -29), to: today },
    { label: 'This month', from: `${today.slice(0, 8)}01`, to: today },
  ]
}

const dayLabelFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

export function dayLabel(day: string): string {
  return dayLabelFormat.format(new Date(`${day}T00:00:00Z`))
}
