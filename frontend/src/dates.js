// Short, friendly dates for dish and order times, in the visitor's own locale:
//   today        → "4:10 PM"
//   tomorrow     → "tomorrow 4:10 PM"     (and "yesterday 4:10 PM")
//   within a week → "Fri 4:10 PM"
//   this year    → "Dec 12, 4:10 PM"
//   other years  → "Dec 12, 2027"
const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function compactDate(value, now = new Date()) {
  const date = new Date(value);
  const days = Math.round((startOfDay(date) - startOfDay(now)) / DAY);
  const clock = time.format(date);
  if (days === 0) return clock;
  if (days === 1) return `tomorrow ${clock}`;
  if (days === -1) return `yesterday ${clock}`;
  if (Math.abs(days) < 7) return `${weekday.format(date)} ${clock}`;
  if (date.getFullYear() === now.getFullYear()) return `${monthDay.format(date)}, ${clock}`;
  return fullDate.format(date);
}

/** The complete date and time, for tooltips. */
export function fullDateTime(value) {
  return full.format(new Date(value));
}
