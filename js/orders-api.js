// ONE place for the order/pricing contract with the shared Supabase backend.
// If the edge-function field names change, only this file needs to follow.
//
//   GET  {SUPABASE_URL}/functions/v1/get-pricing                    (public) "from" prices across laundromats
//   GET  {SUPABASE_URL}/functions/v1/get-pricing?laundromat_id=<id> (public) that laundromat's own prices
//        Base prices belong to each laundromat; M&M sets only the delivery fee, VAT and promo codes.
//   POST {SUPABASE_URL}/functions/v1/create-order       (Bearer Firebase ID token + X-Firebase-AppCheck)
//
// Orders are read back through Supabase under RLS (customers can read their own rows).
import { callFunction, sb } from './backend.js';
import { getPricing, normalizePricing, listLaundromatsPublic } from './public-api.js';

export const SERVICES = {
  wash_fold: { label: 'Wash & fold', kind: 'basket', unit: 'basket' },
  iron_press: { label: 'Wash & iron', kind: 'basket', unit: 'basket' },
  sneakers: { label: 'Sneakers', kind: 'item', unit: 'pair' },
  blankets: { label: 'Blankets and duvets', kind: 'item', unit: 'item' },
  carpets: { label: 'Carpets and rugs', kind: 'item', unit: 'item' },
  dry_clean: { label: 'Dry cleaning', kind: 'item', unit: 'garment' },
};

export const BASKET_SIZES = {
  small: { label: 'Small basket', hint: 'About 1 hamper' },
  medium: { label: 'Medium basket', hint: 'About 2 hampers' },
  large: { label: 'Large basket', hint: 'About 3 hampers' },
  family: { label: 'Family basket', hint: 'About 4 hampers' },
};

export const MAX_ITEMS = 20;

// Shown on the 24-hour clock like the app ("08:00 – 10:00"). `stored` is the app's slot label
// (src/lib/scheduling.ts), still what goes into orders.pickup_time so both clients write the same text.
export const TIME_SLOTS = [
  { id: 'morning_1', label: '08:00 – 10:00', stored: '08:00 AM - 10:00 AM', start: '08:00', end: '10:00' },
  { id: 'morning_2', label: '10:00 – 12:00', stored: '10:00 AM - 12:00 PM', start: '10:00', end: '12:00' },
  { id: 'afternoon_1', label: '12:00 – 14:00', stored: '12:00 PM - 02:00 PM', start: '12:00', end: '14:00' },
  { id: 'afternoon_2', label: '14:00 – 16:00', stored: '02:00 PM - 04:00 PM', start: '14:00', end: '16:00' },
  { id: 'evening_1', label: '16:00 – 18:00', stored: '04:00 PM - 06:00 PM', start: '16:00', end: '18:00' },
  { id: 'evening_2', label: '18:00 – 20:00', stored: '06:00 PM - 08:00 PM', start: '18:00', end: '20:00' },
];

const to24 = (hhmm, ampm) => {
  let [h, m] = hhmm.split(':').map(Number);
  if (ampm) {
    const pm = ampm.toUpperCase() === 'PM';
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Human pickup window from orders.pickup_time, which is free text written by the app or the site:
 * "2026-10-22 08:00 AM - 10:00 AM", "2026-10-22 08:00" or already friendly text.
 * Returns e.g. "Thu 22 Oct, 08:00 – 10:00"; unknown shapes are returned unchanged.
 */
export function formatPickupWindow(value) {
  if (!value) return '';
  const m = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2})(?::\d{2})?\s*(AM|PM)?(?:\s*[-–]\s*(\d{1,2}:\d{2})\s*(AM|PM)?)?)?$/i);
  if (!m) return String(value);
  const [, date, start, startAp, end, endAp] = m;
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  const day = d.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
  if (!start) return day;
  const from = to24(start, startAp);
  const to = end ? to24(end, endAp || startAp) : TIME_SLOTS.find((s) => s.start === from)?.end;
  return `${day}, ${from}${to ? ` – ${to}` : ''}`;
}

const num = (v, d) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

// Prices come only from get-pricing (each laundromat's own published prices); see public-api.js.
export { normalizePricing } from './public-api.js';
/** No prices known yet (before a laundromat is chosen or while its prices load). */
export const EMPTY_PRICING = Object.freeze(normalizePricing(null));

/**
 * fetchPricing()            "from" prices (lowest across partner laundromats)
 * fetchPricing(laundromatId) that laundromat's prices; `unpublished` / `unavailable` flags when missing
 */
export const fetchPricing = (laundromatId = null) => getPricing(laundromatId);

/** True when the laundromat behind `pricing` offers this service (and basket size). */
export function offers(pricing, service, basketSize) {
  const svc = SERVICES[service];
  if (!svc) return false;
  if (svc.kind === 'basket') return basketSize ? num(pricing.basket_pricing[basketSize], 0) > 0 : Object.keys(pricing.basket_pricing).length > 0;
  return num(pricing.item_pricing[service], 0) > 0;
}

/** Lowest basket price for a service tile ("from R…"), or null when no basket is offered. */
export function fromBasketPrice(pricing) {
  const v = Object.values(pricing.basket_pricing).map(Number).filter((n) => n > 0);
  return v.length ? Math.min(...v) : null;
}

export function unitPrice(pricing, draft) {
  const svc = SERVICES[draft.service];
  if (!svc) return 0;
  return svc.kind === 'basket' ? num(pricing.basket_pricing[draft.basket_size], 0) : num(pricing.item_pricing[draft.service], 0);
}

/** Client-side estimate for display only; create-order recomputes everything on the server. */
export function estimate(pricing, draft) {
  const svc = SERVICES[draft.service];
  if (!svc || !offers(pricing, draft.service, svc.kind === 'basket' ? draft.basket_size : null)) return null;
  const qty = svc.kind === 'basket' ? 1 : Math.max(1, Math.min(MAX_ITEMS, Math.trunc(num(draft.item_count, 1))));
  const price = unitPrice(pricing, draft);
  const subtotal = price * qty;
  const threshold = num(pricing.free_delivery_threshold, null);
  const delivery_fee = threshold !== null && subtotal >= threshold ? 0 : num(pricing.delivery_fee, 0);
  const service_fee = pricing.service_fee || 0;
  const total_amount = Math.round((subtotal + delivery_fee + service_fee) * 100) / 100;
  const vat = num(pricing.vat_rate, 0);
  const tax_amount = vat > 0 ? Math.round((total_amount - total_amount / (1 + vat)) * 100) / 100 : 0;
  const label = svc.kind === 'basket'
    ? `${svc.label} · ${BASKET_SIZES[draft.basket_size]?.label || ''}`
    : `${svc.label} · ${qty} ${svc.unit}${qty === 1 ? '' : 's'}`;
  return { lines: [{ label, amount: subtotal }], subtotal, discount: 0, delivery_fee, service_fee, tax_amount, total_amount, estimated: true };
}

// draft.pickup_slot holds the window as stored ("2026-12-15 07:00 AM - 09:00 AM", see js/slots.js);
// older drafts held a TIME_SLOTS id.
export function pickupTimeString(draft) {
  if (/^\d{4}-\d{2}-\d{2} /.test(String(draft.pickup_slot || ''))) return draft.pickup_slot;
  const slot = TIME_SLOTS.find((s) => s.id === draft.pickup_slot);
  return draft.pickup_date && slot ? `${draft.pickup_date} ${slot.stored}` : '';
}

/**
 * Builds the create-order body from the booking draft.
 * Contract (create-order, Ozow version):
 *   request_id, laundromat_id, service, basket_size | item_count, address_id, delivery_address_id?, pickup_time,
 *   payment_method: 'ozow' | 'wallet', promo_code?, notes?, return_url?, dry_run?
 * 'wallet' charges the customer's M&M wallet on the server (insufficient balance is refused there).
 */
export function buildCreateOrderRequest(draft, { addressId, deliveryAddressId, requestId, returnUrl, dryRun = false } = {}) {
  const svc = SERVICES[draft.service];
  const body = {
    request_id: requestId,
    laundromat_id: draft.laundromat_id,
    service: draft.service,
    pickup_time: pickupTimeString(draft),
    payment_method: draft.payment_method === 'wallet' ? 'wallet' : 'ozow',
  };
  if (svc?.kind === 'basket') body.basket_size = draft.basket_size;
  else body.item_count = Math.max(1, Math.min(MAX_ITEMS, Math.trunc(num(draft.item_count, 1))));
  if (addressId) body.address_id = addressId;
  if (deliveryAddressId) body.delivery_address_id = deliveryAddressId;
  const notes = [draft.address?.unit ? `Unit/complex: ${draft.address.unit}` : '',
    draft.delivery_same === false && draft.delivery_address?.unit ? `Delivery unit/complex: ${draft.delivery_address.unit}` : '', draft.detergent ? `Detergent: ${draft.detergent}` : '', draft.notes || '']
    .filter(Boolean).join(' | ').slice(0, 500);
  if (notes) body.notes = notes;
  if (draft.promo_code) body.promo_code = String(draft.promo_code).trim().toUpperCase().slice(0, 32);
  if (returnUrl) body.return_url = returnUrl;
  if (dryRun) body.dry_run = true;
  return body;
}

/** Server quote (create-order with dry_run). Returns {lines, subtotal, discount, delivery_fee, service_fee, protection_fee, tax_amount, total_amount}. */
export async function quoteOrder(draft, opts = {}) {
  const data = await callFunction('create-order', { auth: true, body: buildCreateOrderRequest(draft, { ...opts, dryRun: true }) });
  return data.quote || null;
}

/** Creates the order and returns {order_id, order_number, total_amount, payment_url}. */
export async function createOrder(draft, opts) {
  const data = await callFunction('create-order', { auth: true, body: buildCreateOrderRequest(draft, opts) });
  return {
    order_id: data.order_id,
    order_number: data.order_number,
    total_amount: data.total_amount,
    payment_url: data.payment_url || null,
  };
}

/** Ozow returns the customer here: /orders/<id>?payment=success|cancelled|error */
export const returnUrlFor = (orderId) => `${location.origin}/orders/${orderId}`;

/** Accept only an https Ozow-hosted payment page (never redirect to an arbitrary URL). */
export function isSafePaymentUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (/(^|\.)ozow\.com$/i.test(u.hostname));
  } catch { return false; }
}

// ---- reads under RLS ----
export const ORDER_STATUSES = ['Awaiting Payment', 'Pending', 'Accepted', 'Picked Up', 'In Progress', 'Ready for Delivery', 'Out for Delivery', 'Delivered'];
const ORDER_COLUMNS = 'id, order_number, status, created_at, updated_at, pickup_time, pickup_address, delivery_address, total_amount, delivery_fee, service_fee, protection_fee, tax_amount, discount_amount, items, laundromat_rating, driver_rating, payment_method, driver_id, laundromat_id, delivered_at, cancellation_reason, pickup_lat, pickup_lng, laundromat:laundromats(id, name, address, phone)';

export async function listMyOrders(uid) {
  const { data, error } = await sb.from('orders').select(ORDER_COLUMNS).eq('customer_id', uid).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data || [];
}

export async function getOrder(id) {
  const { data, error } = await sb.from('orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getOrderPin(orderId) {
  const { data } = await sb.from('order_pins').select('pin').eq('order_id', orderId).maybeSingle();
  return data?.pin || null;
}

/** Wallet balance for paying from the M&M wallet (own profile, RLS). Top-ups: startTopUp below. */
export async function getWalletBalance(uid) {
  if (!uid) return null;
  const { data, error } = await sb.from('profiles').select('wallet_balance').eq('id', uid).maybeSingle();
  if (error) return null;
  return data ? Number(data.wallet_balance || 0) : null;
}

/** Driver card (name, phone, vehicle), visible to the customer only while the order is active.
 *  Reads the profile_cards / driver_cards views (20261226000000_profile_privacy.sql: full profile and
 *  driver rows are owner/admin only). Falls back to the tables while that migration is not run yet.
 *  Live position: realtime-adapter.js. */
async function readCard(view, table, columns, key, id) {
  const res = await sb.from(view).select(columns).eq(key, id).maybeSingle();
  if (!res.error) return res.data;
  const { data } = await sb.from(table).select(columns).eq(key, id).maybeSingle();
  return data;
}
export async function getDriver(driverId) {
  if (!driverId) return null;
  const [profile, drv] = await Promise.all([
    readCard('profile_cards', 'profiles', 'full_name, phone', 'id', driverId),
    readCard('driver_cards', 'drivers', 'vehicle_model, vehicle_plate, vehicle_type, rating, reviews_count', 'profile_id', driverId),
  ]);
  if (!profile && !drv) return null;
  return { ...(profile || {}), ...(drv || {}) };
}

/* ---------- wallet ---------- */
export const TOPUP_MIN = 20;
export const TOPUP_MAX = 500; // same cap as the app's wallet screen (initiate-topup allows up to R5,000)

/** Last wallet movements (own rows, RLS). The sign of `amount` is the direction; only COMPLETED rows moved money. */
export async function listWalletTransactions(uid, limit = 20) {
  if (!uid) return [];
  const { data, error } = await sb.from('transactions').select('id, amount, type, title, status, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

/** Starts an Ozow instant-EFT top-up and returns Ozow's payment page. The wallet is credited by the
 *  ozow-webhook function once Ozow confirms, never by this page. Ozow sends the customer back to /account. */
export async function startTopUp(amount) {
  const data = await callFunction('initiate-topup', { auth: true, body: { amount, return_url: `${location.origin}/account` } });
  if (!isSafePaymentUrl(data?.payment_url)) throw new Error('We couldn’t start the payment. Try again.');
  return data.payment_url;
}

/* ---------- after-booking actions (same database functions as the app) ---------- */
async function rpc(name, args, fallback) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw new Error(fallback);
  if (data && data.success === false) throw new Error(data.error || fallback);
  return data;
}

/** A private text-only tracking link (/t/<token>) for someone at home. Sharing again replaces the old link. */
export async function createTrackingLink(orderId) {
  const data = await rpc('create_tracking_link', { p_order_id: orderId }, 'We could not make a tracking link. Try again.');
  return `${location.origin}/t/${data.token}`;
}
export const revokeTrackingLink = (orderId) => rpc('revoke_tracking_link', { p_order_id: orderId }, 'We could not turn the link off. Try again.');

/** Rate the laundromat or the driver of a delivered order (once each). */
export const submitReview = (orderId, targetType, rating, comment) =>
  rpc('submit_review', { p_order_id: orderId, p_target_type: targetType, p_rating: rating, p_comment: comment || null }, 'Your rating didn’t save. Try again.');

export const ISSUE_TYPES = [
  ['damaged', 'Damaged items'],
  ['missing', 'Missing items'],
  ['delivery', 'Delivery problem'],
  ['quality', 'Cleaning quality'],
  ['other', 'Something else'],
];
const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_ISSUE_PHOTOS = 4;

/** Upload issue photos to the `media` bucket (disputes/<orderId>/<uid>/, the only folder the database accepts). */
async function uploadIssuePhoto(orderId, uid, file) {
  const ext = PHOTO_TYPES[file.type];
  if (!ext) throw new Error('Please choose JPG, PNG or WebP photos.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Each photo must be under 8 MB.');
  const path = `disputes/${orderId}/${uid}/issue_${uuidv4()}.${ext}`;
  const { error } = await sb.storage.from('media').upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error('A photo didn’t upload. Check your connection and try again.');
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
}
const uuidv4 = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Report a problem with an order. Lands in the admin Disputes queue, like the app's Report an issue. */
export async function reportProblem(order, uid, { issueType, description, photos = [] }) {
  const photo_urls = [];
  for (const file of photos.slice(0, MAX_ISSUE_PHOTOS)) photo_urls.push(await uploadIssuePhoto(order.id, uid, file));
  const { error } = await sb.from('disputes').insert({ order_id: order.id, customer_id: uid, issue_type: issueType, description, photo_urls, status: 'pending' });
  if (error) throw new Error('Your report didn’t send. Try again, or start a live chat.');
}

/** Customers may cancel while the order is still Pending (guard_orders trigger); the DB refunds automatically. */
export async function cancelOrder(id) {
  const { error } = await sb.from('orders').update({ status: 'Cancelled', cancellation_reason: 'Cancelled by customer on the website' }).eq('id', id);
  if (error) throw error;
}

// Partner list for booking: verified laundromats only (RLS hides unverified ones from visitors).
export const listLaundromats = () => listLaundromatsPublic();

export async function listAddresses(uid) {
  const { data, error } = await sb.from('addresses').select('id, label, address, latitude, longitude, is_default, created_at').eq('user_id', uid)
    .order('is_default', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function addAddress(uid, { label, address, latitude = null, longitude = null, is_default = false }) {
  const { data, error } = await sb.from('addresses')
    .insert({ user_id: uid, label: (label || 'Home').slice(0, 40), address: address.slice(0, 300), latitude, longitude, is_default })
    .select('id, label, address, latitude, longitude, is_default').single();
  if (error) throw error;
  return data;
}

export async function deleteAddress(id) {
  const { error } = await sb.from('addresses').delete().eq('id', id);
  if (error) throw error;
}
