/**
 * LOG-020: day / week / month boundaries in the SHOP's time zone (default Asia/Kolkata, change with SHOP_TIMEZONE), not in the time zone
 * of whatever machine the server runs on. A server hosted in UTC used to start "today", "this week" and "this month" 5.5 hours late for
 * an Indian shop. All functions return real instants (Date), which is what the database queries compare with.
 */
export const SHOP_TIMEZONE = process.env.SHOP_TIMEZONE || 'Asia/Kolkata';

const fmtCache = new Map();
const parts = (date, tz) => {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
    fmtCache.set(tz, f);
  }
  const o = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { year: +o.year, month: +o.month, day: +o.day, hour: +o.hour, minute: +o.minute, second: +o.second, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) };
};

/** zone offset (local - UTC) in ms at the given instant */
const offsetMs = (date, tz) => {
  const p = parts(date, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
};

/** the instant at which the wall clock in `tz` shows y-m-d 00:00:00 (month may overflow: 12 = next January) */
const zonedMidnight = (tz, y, m, d) => {
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetMs(new Date(guess), tz);
  t = guess - offsetMs(new Date(t), tz); // second pass for zones whose offset changes around that moment
  return new Date(t);
};

export const startOfShopDay = (now = new Date(), tz = SHOP_TIMEZONE) => { const p = parts(now, tz); return zonedMidnight(tz, p.year, p.month, p.day); };
export const endOfShopDay = (now = new Date(), tz = SHOP_TIMEZONE) => { const p = parts(now, tz); return new Date(zonedMidnight(tz, p.year, p.month, p.day + 1).getTime() - 1); };
/** Sunday 00:00 of the current week (the week the dashboard has always used) */
export const startOfShopWeek = (now = new Date(), tz = SHOP_TIMEZONE) => { const p = parts(now, tz); return zonedMidnight(tz, p.year, p.month, p.day - p.weekday); };
export const startOfShopMonth = (now = new Date(), tz = SHOP_TIMEZONE) => { const p = parts(now, tz); return zonedMidnight(tz, p.year, p.month, 1); };
/** first instant of the month that is `offset` months from the month of `now` (offset -1 = last month, 1 = next month) */
export const startOfShopMonthOffset = (offset, now = new Date(), tz = SHOP_TIMEZONE) => { const p = parts(now, tz); return zonedMidnight(tz, p.year, p.month + offset, 1); };
export const shopMonthLabel = (date, tz = SHOP_TIMEZONE) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', year: 'numeric' }).format(date);

/** { year, month (1-12), day } of the given instant on the shop's calendar */
export const shopDateParts = (now = new Date(), tz = SHOP_TIMEZONE) => { const p = parts(now, tz); return { year: p.year, month: p.month, day: p.day }; };
