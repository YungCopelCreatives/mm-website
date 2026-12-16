// GENERATED from MnM-Laundromat-Application supabase/functions/_shared/slots.ts (types stripped).
// The same rules create-order enforces. Change both together.
const SAST_OFFSET_MIN = 120;
const MIN = 6e4;
const WINDOW_MIN = 120;
const SHORTEST_WINDOW_MIN = 60;
const EARLIEST_MIN = 6 * 60;
const LATEST_MIN = 21 * 60;
const PICKUP_LEAD_MIN = 60;
const BOOKING_DAYS = 7;
const DEFAULT_WEEK = [
  null,
  { open: 7 * 60, close: 18 * 60 },
  { open: 7 * 60, close: 18 * 60 },
  { open: 7 * 60, close: 18 * 60 },
  { open: 7 * 60, close: 18 * 60 },
  { open: 7 * 60, close: 18 * 60 },
  { open: 8 * 60, close: 14 * 60 }
];
const pad = (n) => String(n).padStart(2, "0");
const minutesToHHMM = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
function toMinutes(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 24 || mm > 59 || h === 24 && mm > 0) return null;
  return h * 60 + mm;
}
function weekFromRows(rows) {
  if (!rows?.length) return { week: DEFAULT_WEEK, isDefault: true };
  const week = [null, null, null, null, null, null, null];
  for (const r of rows) {
    const d = Number(r?.day_of_week);
    if (!Number.isInteger(d) || d < 0 || d > 6 || r.is_closed) continue;
    const open = toMinutes(r.open_time);
    let close = toMinutes(r.close_time);
    if (open === null || close === null) continue;
    if (close === 0) close = 24 * 60;
    if (close <= open) continue;
    week[d] = { open, close };
  }
  return { week, isDefault: false };
}
function saParts(at) {
  const local = new Date(at.getTime() + SAST_OFFSET_MIN * MIN);
  return {
    date: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    dow: local.getUTCDay(),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes()
  };
}
function saInstant(date, minutes) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + (minutes - SAST_OFFSET_MIN) * MIN);
}
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const dowOf = (date) => (/* @__PURE__ */ new Date(`${date}T00:00:00Z`)).getUTCDay();
const addDays = (date, n) => {
  const t = /* @__PURE__ */ new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
function windowsForDate(week, date) {
  const h = week[dowOf(date)];
  if (!h) return [];
  const from = Math.max(h.open, EARLIEST_MIN);
  const to = Math.min(h.close, LATEST_MIN);
  const out = [];
  for (let s = from; to - s >= SHORTEST_WINDOW_MIN; s += WINDOW_MIN) {
    const e = Math.min(s + WINDOW_MIN, to);
    out.push({ date, start: minutesToHHMM(s), end: minutesToHHMM(e), startAt: saInstant(date, s), endAt: saInstant(date, e) });
  }
  return out;
}
function pickupDays(week, now = /* @__PURE__ */ new Date(), opts = {}) {
  const days = opts.days ?? BOOKING_DAYS;
  const earliest = now.getTime() + (opts.leadMin ?? PICKUP_LEAD_MIN) * MIN;
  const today = saParts(now).date;
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const slots = windowsForDate(week, date).filter((s) => s.startAt.getTime() >= earliest);
    if (slots.length) out.push({ date, dow: dowOf(date), slots });
  }
  return out;
}
function deliveryEarliest(pickup, express) {
  return new Date(pickup.endAt.getTime() + (express ? 4 : 12) * 60 * MIN);
}
function deliveryDays(week, pickup, opts = {}) {
  const express = opts.express === true;
  const earliest = deliveryEarliest(pickup, express).getTime();
  const out = [];
  for (let i = express ? 0 : 1; i <= (opts.days ?? BOOKING_DAYS); i++) {
    const date = addDays(pickup.date, i);
    const slots = windowsForDate(week, date).filter((s) => s.startAt.getTime() >= earliest);
    if (slots.length) out.push({ date, dow: dowOf(date), slots });
  }
  return out;
}
const to12h = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${pad(hh)}:${pad(m)} ${h < 12 || h === 24 ? "AM" : "PM"}`;
};
const slotText = (s) => `${s.date} ${to12h(s.start)} - ${to12h(s.end)}`;
function parseSlotText(text) {
  const m = /^\s*(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)?\s*$/i.exec(String(text ?? ""));
  if (!m || !isDate(m[1])) return null;
  const to24 = (h, mm, ap) => {
    let hh = Number(h);
    if (ap) {
      if (hh < 1 || hh > 12) return null;
      hh = hh % 12 + (ap.toUpperCase() === "PM" ? 12 : 0);
    }
    if (hh > 24 || Number(mm) > 59) return null;
    return `${pad(hh)}:${mm}`;
  };
  const start = to24(m[2], m[3], m[4]);
  const end = to24(m[5], m[6], m[7]);
  return start && end ? { date: m[1], start, end } : null;
}
function matchWindow(week, text, what) {
  const p = parseSlotText(text);
  if (!p) return { ok: false, error: `Please choose a ${what} time.` };
  const slot = windowsForDate(week, p.date).find((s) => s.start === p.start && s.end === p.end);
  if (!slot) {
    return { ok: false, error: `The laundromat isn't open for that ${what} time. Please choose one of the times shown.` };
  }
  return { ok: true, slot };
}
function checkPickup(week, text, now = /* @__PURE__ */ new Date()) {
  const r = matchWindow(week, text, "pickup");
  if (!r.ok) return r;
  if (r.slot.endAt.getTime() - now.getTime() < 60 * MIN) {
    return { ok: false, error: "That pickup time has passed. Please choose a later time." };
  }
  if (r.slot.startAt.getTime() - now.getTime() > (BOOKING_DAYS + 1) * 24 * 60 * MIN) {
    return { ok: false, error: `Pickups can be booked up to ${BOOKING_DAYS} days ahead.` };
  }
  return r;
}
function checkDelivery(week, text, pickup, express) {
  const r = matchWindow(week, text, "delivery");
  if (!r.ok) return r;
  if (r.slot.startAt.getTime() < deliveryEarliest(pickup, express).getTime() || !express && r.slot.date === pickup.date) {
    return { ok: false, error: "That delivery time is too soon after pickup. Please choose a later time." };
  }
  if (r.slot.date > addDays(pickup.date, BOOKING_DAYS)) {
    return { ok: false, error: "Please choose a delivery time within a week of pickup." };
  }
  return r;
}
export {
  BOOKING_DAYS,
  DEFAULT_WEEK,
  EARLIEST_MIN,
  LATEST_MIN,
  PICKUP_LEAD_MIN,
  WINDOW_MIN,
  addDays,
  checkDelivery,
  checkPickup,
  deliveryDays,
  deliveryEarliest,
  minutesToHHMM,
  parseSlotText,
  pickupDays,
  saInstant,
  saParts,
  slotText,
  toMinutes,
  weekFromRows,
  windowsForDate
};
