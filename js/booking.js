// Booking wizard: laundromat & laundry -> pickup -> review & pay (Ozow).
// Each laundromat sets its own prices: the customer picks a laundromat first and then sees that
// laundromat's prices (get-pricing?laundromat_id=…); create-order charges exactly those.
import { $, $$, html, raw, render, money, toast, busy, uuid, store, validate } from './ui.js';
import {
  SERVICES, BASKET_SIZES, TIME_SLOTS, MAX_ITEMS, fetchPricing, EMPTY_PRICING, estimate, quoteOrder, createOrder, offers, fromBasketPrice,
  returnUrlFor, isSafePaymentUrl, listLaundromats, listAddresses, addAddress, getWalletBalance,
} from './orders-api.js';
import { isConfigured, resendVerification, refreshVerification } from './backend.js';
import { attachAutocomplete } from './maps.js';
import { getLaundromatHours } from './public-api.js';
import { weekFromRows, pickupDays, slotText, parseSlotText } from './slots.js';

const KEY = 'mm.booking.v1';
const STEPS = ['Your laundry', 'Pickup', 'Review and pay'];
const DETERGENTS = [
  { id: '', label: 'Standard detergent' },
  { id: 'hypoallergenic', label: 'Hypoallergenic, fragrance-free' },
];

let ctx = null;          // { navigate, getSession }
let draft = null;
let pricing = EMPTY_PRICING; // the chosen laundromat's prices (none until one is chosen and its prices load)
let pricingFor = '';           // laundromat id `pricing` belongs to ('' = "from" prices)
let laundromats = null;  // null = loading
let addresses = [];
let quote = null;
let quoteKey = '';
let root = null;
let walletBalance = null; // signed-in customer's M&M wallet (null = unknown / not loaded)
let hours = null;        // { week, isDefault } of the chosen laundromat (null = loading)
let hoursFor = '';

function defaults() {
  return {
    step: 0, service: 'wash_fold', basket_size: 'small', item_count: 1,
    address_mode: 'new', address_id: null, address: { address: '', unit: '', lat: null, lng: null },
    delivery_same: true, delivery_mode: 'new', delivery_address_id: null, delivery_address: { address: '', unit: '', lat: null, lng: null },
    laundromat_id: '', pickup_date: '', pickup_slot: '', detergent: '', notes: '', promo_code: '',
    request_id: null, terms: false, payment_method: 'ozow',
  };
}
const save = () => store.set(KEY, draft);

// Pickup windows come from the chosen laundromat's opening hours, in South African time
// (js/slots.js, the same rules create-order enforces). Booking is open at any hour; the earliest
// window is the next one the laundromat is open for.
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayName(date, list) {
  const d = new Date(`${date}T00:00:00Z`);
  const today = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 26 * 3600e3).toISOString().slice(0, 10);
  const name = date === today ? 'Today' : date === tomorrow ? 'Tomorrow' : WEEKDAY[d.getUTCDay()];
  return list ? `${name}, ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}` : name;
}
const pickupOptions = () => (hours ? pickupDays(hours.week, new Date()) : []);
function windowLabel(text) {
  const p = parseSlotText(text);
  return p ? `${dayName(p.date, true)}, ${p.start} – ${p.end}` : '';
}
async function loadHours() {
  const id = draft.laundromat_id;
  if (!id || hoursFor === id) return;
  hours = null; hoursFor = id;
  const rows = await getLaundromatHours(id);
  if (draft.laundromat_id !== id) return;
  hours = weekFromRows(rows);
  if (draft.step === 1) draw();
}

// ---------- render ----------
function progress() {
  return html`<ol class="progress" aria-label="Booking steps">${STEPS.map((s, i) => html`<li class="${i < draft.step ? 'is-done' : i === draft.step ? 'is-current' : ''}" ${raw(i === draft.step ? 'aria-current="step"' : '')}>${i + 1}. ${s}</li>`)}</ol>`;
}

function summary() {
  const priced = draft.laundromat_id && pricingFor === draft.laundromat_id;
  const est = quote && quoteKey === keyFor() ? quote : priced ? estimate(pricing, draft) : null;
  if (!est) return html`<div class="card stack-2" aria-live="polite"><h2 class="t-h4">Summary</h2><p class="t-small t-secondary">${draft.laundromat_id ? (priced ? 'Choose something this laundromat offers to see the price.' : 'Loading prices…') : 'Choose a laundromat to see its prices.'}</p></div>`;
  const l = laundromats?.find((x) => x.id === draft.laundromat_id);
  return html`
    <div class="card stack-4" aria-live="polite">
      <h2 class="t-h4">Summary</h2>
      <dl class="kv">
        ${(est.lines || []).map((line) => html`<div class="kv-row"><dt>${line.label || line.name || SERVICES[line.service]?.label || 'Item'}</dt><dd>${money(line.amount ?? line.total ?? 0)}</dd></div>`)}
        ${est.discount ? html`<div class="kv-row"><dt>Promo</dt><dd>−${money(est.discount)}</dd></div>` : ''}
        <div class="kv-row"><dt>Delivery</dt><dd>${est.delivery_fee ? money(est.delivery_fee) : 'Free'}</dd></div>
        ${est.service_fee ? html`<div class="kv-row"><dt>Service fee</dt><dd>${money(est.service_fee)}</dd></div>` : ''}
        ${est.protection_fee ? html`<div class="kv-row"><dt>Protection</dt><dd>${money(est.protection_fee)}</dd></div>` : ''}
        <div class="kv-row kv-total"><dt>${est.estimated ? 'Estimated total' : 'Total'}</dt><dd>${money(est.total_amount)}</dd></div>
      </dl>
      <p class="t-caption t-secondary">Includes VAT${est.tax_amount ? html` of ${money(est.tax_amount)}` : ''}. ${est.delivery_fee && Number(pricing.free_delivery_threshold) > 0 ? html`Free delivery from ${money(pricing.free_delivery_threshold)}.` : ''}</p>
      ${l ? html`<p class="t-small t-secondary">Laundromat: <span class="t-medium" style="color:var(--text)">${l.name}</span></p>` : ''}
    </div>`;
}

// The name alone fits the select at phone width; the chosen shop's address shows underneath
const chosenAddress = () => laundromats?.find((x) => x.id === draft.laundromat_id)?.address || '';

function laundromatField() {
  return html`
    <div class="field" style="max-width:560px">
      <label class="label" for="bkLaundromat">Laundromat</label>
      ${laundromats === null ? html`<div class="skeleton" style="height:48px"></div>` : laundromats.length ? html`
        <select class="select" id="bkLaundromat" name="laundromat_id" required>
          <option value="">Choose a laundromat</option>
          ${laundromats.map((l) => html`<option value="${l.id}" ${raw(draft.laundromat_id === l.id ? 'selected' : '')}>${l.name}</option>`)}
        </select>
        ${chosenAddress() ? html`<span class="hint">${chosenAddress()}</span>` : ''}
        <span class="hint">Each laundromat sets its own prices. See all <a class="text-link" href="/partners" data-link>partner laundromats</a>.</span>` : html`
        <div class="notice notice-warning">No partner laundromats are available right now. Please try again later.</div>`}
    </div>`;
}

function stepLaundry() {
  const svc = SERVICES[draft.service];
  const chosen = Boolean(draft.laundromat_id);
  const ready = chosen && pricingFor === draft.laundromat_id;
  const l = laundromats?.find((x) => x.id === draft.laundromat_id);
  const tilePrice = (id, s) => {
    if (!ready) return '';
    if (!offers(pricing, id)) return 'Not offered';
    return s.kind === 'basket' ? `from ${money(fromBasketPrice(pricing))}` : money(pricing.item_pricing[id]);
  };
  return html`
    ${laundromatField()}
    ${chosen && ready && pricing.unpublished ? html`<div class="notice notice-warning mt-6">${l?.name || 'This laundromat'} hasn’t added its prices yet. Choose another laundromat for now.</div>` : ''}
    ${chosen && ready && pricing.unavailable ? html`<div class="notice notice-warning mt-6">We could not load this laundromat's prices. Check your connection and try again.</div>` : ''}
    <fieldset class="fieldset mt-8" ${raw(chosen ? '' : 'disabled')}>
      <legend class="t-h3">What needs washing?</legend>
      ${chosen ? '' : html`<p class="t-small t-secondary">Choose a laundromat first to see its prices.</p>`}
      ${chosen && !ready ? html`<div class="skeleton" style="height:96px"></div>` : html`
      <div class="tiles tiles-2">
        ${Object.entries(SERVICES).map(([id, s]) => html`
          <label class="tile"><input type="radio" name="service" value="${id}" ${raw(draft.service === id ? 'checked' : '')} ${raw(ready && !offers(pricing, id) ? 'disabled' : '')}>
            <span class="tile-body"><span><span class="tile-title">${s.label}</span><br><span class="tile-meta">${s.kind === 'basket' ? 'Priced by basket' : `Priced per ${s.unit}`}</span></span>
            <span class="tile-price">${tilePrice(id, s)}</span></span>
          </label>`)}
      </div>`}
    </fieldset>
    ${ready && svc.kind === 'basket' && offers(pricing, draft.service) ? html`
      <fieldset class="fieldset mt-8">
        <legend class="t-h3">Basket size</legend>
        <div class="tiles tiles-2">
          ${Object.entries(BASKET_SIZES).map(([id, b]) => html`
            <label class="tile"><input type="radio" name="basket_size" value="${id}" ${raw(draft.basket_size === id ? 'checked' : '')} ${raw(offers(pricing, draft.service, id) ? '' : 'disabled')}>
              <span class="tile-body"><span><span class="tile-title">${b.label}</span><br><span class="tile-meta">${b.hint}</span></span><span class="tile-price">${offers(pricing, draft.service, id) ? money(pricing.basket_pricing[id]) : 'Not offered'}</span></span>
            </label>`)}
        </div>
      </fieldset>` : ''}
    ${ready && svc.kind !== 'basket' && offers(pricing, draft.service) ? html`
      <div class="mt-8 stack-3">
        <h3 class="t-h3" id="qtyLabel">How many ${svc.unit}s?</h3>
        <div class="row">
          <div class="stepper" role="group" aria-labelledby="qtyLabel">
            <button type="button" data-qty="-1" aria-label="Fewer">−</button>
            <output aria-live="polite" id="qtyOut">${draft.item_count}</output>
            <button type="button" data-qty="1" aria-label="More">+</button>
          </div>
          <span class="t-secondary">${money(pricing.item_pricing[draft.service])} per ${svc.unit}</span>
        </div>
      </div>` : ''}
    <div class="field mt-8" style="max-width:420px">
      <label class="label" for="bkDetergent">Detergent</label>
      <select class="select" id="bkDetergent" name="detergent">${DETERGENTS.map((d) => html`<option value="${d.id}" ${raw(draft.detergent === d.id ? 'selected' : '')}>${d.label}</option>`)}</select>
    </div>`;
}

function addressBlock(kind, user) {
  const pre = kind === 'pickup' ? '' : 'dl_';
  const a = kind === 'pickup' ? draft.address : draft.delivery_address;
  const mode = kind === 'pickup' ? draft.address_mode : draft.delivery_mode;
  const chosenId = kind === 'pickup' ? draft.address_id : draft.delivery_address_id;
  const useSaved = user && addresses.length && mode === 'saved';
  return html`
    ${user && addresses.length ? html`
      <div class="tiles">
        ${addresses.map((x) => html`<label class="tile"><input type="radio" name="${pre}address_pick" value="${x.id}" ${raw(useSaved && chosenId === x.id ? 'checked' : '')}>
          <span class="tile-body"><span><span class="tile-title">${x.label || 'Saved address'}</span><br><span class="tile-meta break">${x.address}</span></span></span></label>`)}
        <label class="tile"><input type="radio" name="${pre}address_pick" value="new" ${raw(!useSaved ? 'checked' : '')}><span class="tile-body"><span class="tile-title">Use a different address</span></span></label>
      </div>` : ''}
    <div ${raw(useSaved ? 'hidden' : '')} class="mt-4" id="${pre}newAddress">
      <div class="field"><label class="label" for="${pre}bkAddress">Street address</label>
        <input class="input" id="${pre}bkAddress" name="${pre}address" autocomplete="${kind === 'pickup' ? 'street-address' : 'off'}" maxlength="300" value="${a.address}" ${raw(useSaved ? '' : 'required')} placeholder="Start typing, then pick your address"></div>
      <div class="field"><label class="label" for="${pre}bkUnit">Unit, complex or gate code <span class="t-tertiary">(optional)</span></label>
        <input class="input" id="${pre}bkUnit" name="${pre}unit" maxlength="120" value="${a.unit}"></div>
    </div>`;
}

function stepPickup() {
  const { user } = ctx.getSession();
  const shop = laundromats?.find((x) => x.id === draft.laundromat_id)?.name || 'This laundromat';
  const options = pickupOptions();
  const all = options.flatMap((d) => d.slots);
  if (options.length && !all.some((s) => slotText(s) === draft.pickup_slot)) {
    draft.pickup_date = options[0].date;
    draft.pickup_slot = slotText(options[0].slots[0]);
  }
  const day = options.find((d) => d.date === draft.pickup_date) || options[0];
  const first = all[0];
  const openSoon = first && first.startAt.getTime() - Date.now() < 3 * 3600e3;
  const note = !first ? '' : openSoon
    ? `Pickup times follow ${shop}'s opening hours.`
    : `${shop} is closed right now. You can still book: the earliest pickup is ${dayName(first.date).toLowerCase().replace(/^(?!today|tomorrow)(.)/, (c) => `on ${c.toUpperCase()}`)} at ${first.start}.`;
  return html`
    <div class="stack-6">
      <fieldset class="fieldset">
        <legend class="t-h3">Pickup address</legend>
        ${addressBlock('pickup', user)}
      </fieldset>
      <fieldset class="fieldset">
        <legend class="t-h3">Delivery address</legend>
        <label class="check"><input type="checkbox" name="delivery_same" ${raw(draft.delivery_same !== false ? 'checked' : '')}> <span>Deliver to the pickup address</span></label>
        <div id="deliveryBlock" class="mt-4" ${raw(draft.delivery_same !== false ? 'hidden' : '')}>${addressBlock('delivery', user)}</div>
      </fieldset>
      ${!hours ? html`<div class="skeleton" style="height:96px"></div>` : !options.length ? html`
        <div class="notice notice-warning">${shop} isn't open for pickups in the next 7 days. Please choose another laundromat.</div>` : html`
        <div class="stack-3">
          <p class="t-small t-secondary">${note}</p>
          <div class="form-grid form-grid-2">
            <div class="field"><label class="label" for="bkDate">Pickup day</label>
              <select class="select" id="bkDate" name="pickup_date" required>${options.map((d) => html`<option value="${d.date}" ${raw(day.date === d.date ? 'selected' : '')}>${dayName(d.date, true)}</option>`)}</select></div>
            <div class="field"><label class="label" for="bkSlot">Pickup time</label>
              <select class="select" id="bkSlot" name="pickup_slot" required>${day.slots.map((s) => html`<option value="${slotText(s)}" ${raw(draft.pickup_slot === slotText(s) ? 'selected' : '')}>${s.start} – ${s.end}</option>`)}</select></div>
          </div>
          <p class="t-caption t-secondary">Get reminders before pickup in the M&amp;M app, where you can also track your driver.</p>
        </div>`}
      <div class="field"><label class="label" for="bkNotes">Notes for the driver and laundromat <span class="t-tertiary">(optional)</span></label>
        <textarea class="textarea" id="bkNotes" name="notes" maxlength="300" placeholder="For example: intercom 12, wash darks cold">${draft.notes}</textarea></div>
    </div>`;
}

function stepReview() {
  const { user, profile } = ctx.getSession();
  const verified = Boolean(user?.emailVerified || profile?.is_verified);
  const svc = SERVICES[draft.service];
  const addr = draft.address_mode === 'saved' ? addresses.find((a) => a.id === draft.address_id)?.address : draft.address.address;
  const dropAddr = draft.delivery_same !== false ? '' : draft.delivery_mode === 'saved'
    ? addresses.find((a) => a.id === draft.delivery_address_id)?.address
    : [draft.delivery_address.address, draft.delivery_address.unit].filter(Boolean).join(', ');
  return html`
    <div class="stack-6">
      <div class="card stack-3">
        <div class="row-between"><h2 class="t-h4">Your laundry</h2><button type="button" class="btn btn-tertiary btn-sm" data-goto="0">Change</button></div>
        <p class="t-secondary">${laundromats?.find((x) => x.id === draft.laundromat_id)?.name || 'Laundromat'}</p>
        <p class="t-secondary">${svc.label} · ${svc.kind === 'basket' ? BASKET_SIZES[draft.basket_size].label : `${draft.item_count} ${svc.unit}${draft.item_count === 1 ? '' : 's'}`}${draft.detergent ? ' · Hypoallergenic detergent' : ''}</p>
      </div>
      <div class="card stack-3">
        <div class="row-between"><h2 class="t-h4">Pickup</h2><button type="button" class="btn btn-tertiary btn-sm" data-goto="1">Change</button></div>
        <p class="t-secondary break">${addr || ''}${draft.address_mode === 'new' && draft.address.unit ? ` (${draft.address.unit})` : ''}</p>
        <p class="t-secondary">${windowLabel(draft.pickup_slot)}</p>
        ${dropAddr ? html`<p class="t-secondary break">Deliver to ${dropAddr}</p>` : ''}
      </div>
      <div class="field" style="max-width:360px"><label class="label" for="bkPromo">Promo code <span class="t-tertiary">(optional)</span></label>
        <div class="row"><input class="input" id="bkPromo" name="promo_code" maxlength="32" value="${draft.promo_code}" autocomplete="off" style="flex:1;min-width:0"><button type="button" class="btn btn-secondary" data-action="apply-promo">Apply</button></div></div>
      ${!isConfigured ? html`<div class="notice notice-warning">Online payment is not available right now. Please try again later or <a class="text-link" href="/contact" data-link>contact us</a>.</div>` : ''}
      ${isConfigured && !user ? html`
        <div class="card card-subtle stack-3">
          <h2 class="t-h4">Log in to pay</h2>
          <p class="t-small t-secondary">Your booking is saved. Use the same email or mobile number as in the M&amp;M app.</p>
          <div class="row"><a class="btn btn-primary" href="/login?next=/book" data-link>Log in</a><a class="btn btn-secondary" href="/signup?next=/book" data-link>Create account</a></div>
        </div>` : ''}
      ${isConfigured && user && !verified && !user.email ? html`
        <div class="notice notice-warning"><p>Your account is not verified yet. Sign out and sign in again with your mobile number, or <a class="text-link" href="/contact" data-link>contact us</a>.</p></div>` : ''}
      ${isConfigured && user && !verified && user.email ? html`
        <div class="notice notice-warning"><div class="stack-2">
          <p>Please verify your email address before paying. We sent a link to <strong>${user.email}</strong>.</p>
          <div class="row"><button type="button" class="btn btn-secondary btn-sm" data-action="resend-verification">Resend email</button><button type="button" class="btn btn-tertiary btn-sm" data-action="check-verification">I have verified</button></div>
        </div></div>` : ''}
      ${isConfigured && user ? html`
        <label class="check"><input type="checkbox" name="terms" required ${raw(draft.terms ? 'checked' : '')}> <span>I agree to the <a class="text-link" href="/terms" data-link>terms of service</a> and the <a class="text-link" href="/privacy" data-link>privacy policy</a>, and I understand that my details are shared with the laundromat and driver for this order.</span></label>
        ${paymentChoice()}` : ''}
      <p class="form-status" role="status" aria-live="polite"></p>
    </div>`;
}

function orderTotal() {
  return quote?.total_amount ?? estimate(pricing, draft)?.total_amount ?? null;
}

function payLabel() {
  const total = orderTotal();
  return draft.payment_method === 'wallet' ? `Pay${total != null ? ` ${money(total)}` : ''} from wallet` : 'Pay with Ozow';
}

// Wallet (same balance as the app, topped up there) or Ozow instant EFT. The server charges the
// wallet and refuses the order if the balance is too low, so this is display only.
function paymentChoice() {
  const total = orderTotal();
  const hasWallet = walletBalance != null && walletBalance > 0;
  const enough = hasWallet && total != null && walletBalance >= total;
  if (draft.payment_method === 'wallet' && !enough) draft.payment_method = 'ozow';
  return html`
    ${hasWallet ? html`
      <fieldset class="fieldset">
        <legend class="t-h4">Pay with</legend>
        <div class="tiles tiles-2">
          <label class="tile"><input type="radio" name="payment_method" value="wallet" ${raw(draft.payment_method === 'wallet' ? 'checked' : '')} ${raw(enough ? '' : 'disabled')}>
            <span class="tile-body"><span><span class="tile-title">M&amp;M wallet</span><br><span class="tile-meta">Balance ${money(walletBalance)}${enough ? '' : ', not enough for this order'}</span></span></span></label>
          <label class="tile"><input type="radio" name="payment_method" value="ozow" ${raw(draft.payment_method !== 'wallet' ? 'checked' : '')}>
            <span class="tile-body"><span><span class="tile-title">Ozow instant EFT</span><br><span class="tile-meta">Pay from your bank</span></span></span></label>
        </div>
      </fieldset>` : ''}
    <p class="t-small t-secondary" id="payNote">${draft.payment_method === 'wallet'
      ? 'The total is taken from your M&M wallet when you confirm. Top up your wallet in the M&M app.'
      : 'You will be sent to Ozow to pay by instant EFT. If payment is not completed within an hour, the booking is cancelled and nothing is charged.'}</p>`;
}

async function loadWallet() {
  const { user } = ctx.getSession();
  const prev = walletBalance;
  walletBalance = user ? await getWalletBalance(user.uid).catch(() => null) : null;
  if (walletBalance !== prev && draft.step === 2) draw();
}

function draw() {
  if (!root) return;
  const body = [stepLaundry, stepPickup, stepReview][draft.step]();
  const { user, profile } = ctx.getSession();
  const canPay = isConfigured && user && (user.emailVerified || profile?.is_verified);
  render(root, html`
    <div class="wizard">
      <form id="bookForm" novalidate>
        ${progress()}
        <div class="mt-8">${body}</div>
        <div class="wizard-actions">
          ${draft.step > 0 ? html`<button type="button" class="btn btn-secondary" data-action="back">Back</button>` : html`<span></span>`}
          ${draft.step < 2 ? html`<button type="submit" class="btn btn-primary">Continue</button>`
            : html`<button type="submit" class="btn btn-primary" ${raw(canPay ? '' : 'disabled')}>${payLabel()}</button>`}
        </div>
      </form>
      <aside class="wizard-aside" id="bookSummary">${summary()}</aside>
    </div>`);
  const addr = $('#bkAddress', root);
  if (addr) attachAutocomplete(addr, ({ address, lat, lng }) => { draft.address = { ...draft.address, address, lat, lng }; addr.value = address; save(); });
  const drop = $('#dl_bkAddress', root);
  if (drop) attachAutocomplete(drop, ({ address, lat, lng }) => { draft.delivery_address = { ...draft.delivery_address, address, lat, lng }; drop.value = address; save(); });
}

function redrawSummary() { const el = $('#bookSummary', root); if (el) render(el, summary()); }

const keyFor = () => JSON.stringify([draft.service, draft.basket_size, draft.item_count, draft.laundromat_id, draft.promo_code]);

async function refreshQuote() {
  const { user } = ctx.getSession();
  if (!isConfigured || !user || draft.step !== 2 || !draft.laundromat_id) return;
  const k = keyFor();
  try {
    const q = await quoteOrder(draft, { addressId: draft.address_mode === 'saved' ? draft.address_id : null, requestId: draft.request_id || uuid() });
    if (q && k === keyFor()) {
      quote = { ...q, lines: (q.lines || []).map((l) => ({ label: l.label || l.name || `${SERVICES[l.service]?.label || 'Item'}${l.basket_size ? ` · ${BASKET_SIZES[l.basket_size]?.label || l.basket_size}` : l.quantity ? ` · ${l.quantity}` : ''}`, amount: l.amount ?? l.total ?? l.line_total ?? 0 })) };
      quoteKey = k;
      if (walletBalance) draw(); else redrawSummary();
    }
  } catch (err) {
    quote = null;
    if (draft.promo_code && /promo/i.test(err.message)) toast(err.message, 'negative');
  }
}

// ---------- prices of the chosen laundromat ----------
function fixSelection() {
  // keep the draft on something this laundromat offers
  if (!offers(pricing, draft.service)) {
    const first = Object.keys(SERVICES).find((id) => offers(pricing, id));
    if (first) draft.service = first;
  }
  if (SERVICES[draft.service]?.kind === 'basket' && !offers(pricing, draft.service, draft.basket_size)) {
    const size = Object.keys(BASKET_SIZES).find((id) => offers(pricing, draft.service, id));
    if (size) draft.basket_size = size;
  }
}

function loadLaundromatPricing() {
  const id = draft.laundromat_id;
  if (!id) { pricingFor = ''; draw(); return; }
  if (pricingFor !== id) { pricingFor = ''; draw(); }
  fetchPricing(id).then((p) => {
    if (draft.laundromat_id !== id) return; // the customer picked another laundromat meanwhile
    pricing = p;
    pricingFor = id;
    fixSelection();
    save();
    draw();
    if (draft.step === 2) refreshQuote();
  });
}

function canContinueLaundry() {
  if (!draft.laundromat_id) { toast('Choose a laundromat first', 'negative'); return false; }
  if (pricingFor !== draft.laundromat_id) { toast('Loading this laundromat\'s prices. Try again in a moment.'); return false; }
  const svc = SERVICES[draft.service];
  if (!offers(pricing, draft.service, svc?.kind === 'basket' ? draft.basket_size : null)) {
    toast('This laundromat does not offer that. Choose another service or laundromat.', 'negative');
    return false;
  }
  return true;
}

// ---------- events ----------
function readStep(form) {
  const f = new FormData(form);
  if (draft.step === 0) {
    draft.laundromat_id = f.get('laundromat_id') || draft.laundromat_id || '';
    draft.detergent = f.get('detergent') || '';
  } else if (draft.step === 1) {
    const pick = f.get('address_pick');
    if (pick && pick !== 'new') { draft.address_mode = 'saved'; draft.address_id = pick; }
    else {
      const typed = String(f.get('address') || '').trim();
      if (typed !== draft.address.address) draft.address = { ...draft.address, address: typed, lat: null, lng: null };
      draft.address.unit = String(f.get('unit') || '').trim();
      draft.address_mode = 'new';
      if (draft.address_id && !addresses.some((a) => a.id === draft.address_id)) draft.address_id = null;
    }
    draft.delivery_same = f.get('delivery_same') === 'on';
    if (!draft.delivery_same) {
      const dpick = f.get('dl_address_pick');
      if (dpick && dpick !== 'new') { draft.delivery_mode = 'saved'; draft.delivery_address_id = dpick; }
      else {
        const typed = String(f.get('dl_address') || '').trim();
        if (typed !== draft.delivery_address.address) draft.delivery_address = { ...draft.delivery_address, address: typed, lat: null, lng: null };
        draft.delivery_address.unit = String(f.get('dl_unit') || '').trim();
        draft.delivery_mode = 'new';
        if (draft.delivery_address_id && !addresses.some((a) => a.id === draft.delivery_address_id)) draft.delivery_address_id = null;
      }
    }
    draft.pickup_date = f.get('pickup_date') || draft.pickup_date;
    draft.pickup_slot = f.get('pickup_slot') || draft.pickup_slot;
    draft.notes = String(f.get('notes') || '').trim();
  } else {
    draft.promo_code = String(f.get('promo_code') || '').trim();
    draft.terms = f.get('terms') === 'on';
  }
  save();
}

function go(step) {
  draft.step = Math.max(0, Math.min(2, step));
  save();
  draw();
  $('.progress', root)?.scrollIntoView({ block: 'nearest' });
  if (draft.step === 2) { refreshQuote(); loadWallet(); }
}

async function pay(form, button) {
  const { user } = ctx.getSession();
  if (!user) return;
  if (!validate(form)) return;
  const restore = busy(button, draft.payment_method === 'wallet' ? 'Paying from wallet' : 'Preparing payment');
  const status = $('.form-status', form);
  status.textContent = '';
  try {
    let addressId = draft.address_mode === 'saved' ? draft.address_id : draft.address_id;
    if (draft.address_mode === 'new' && !addressId) {
      const saved = await addAddress(user.uid, {
        label: 'Pickup', address: [draft.address.address, draft.address.unit].filter(Boolean).join(', '),
        latitude: draft.address.lat, longitude: draft.address.lng,
      });
      addressId = saved.id;
      draft.address_id = saved.id;
      save();
    }
    let deliveryAddressId = addressId;
    if (draft.delivery_same === false) {
      deliveryAddressId = draft.delivery_address_id;
      if (draft.delivery_mode === 'new' && !deliveryAddressId) {
        const saved = await addAddress(user.uid, {
          label: 'Delivery', address: [draft.delivery_address.address, draft.delivery_address.unit].filter(Boolean).join(', '),
          latitude: draft.delivery_address.lat, longitude: draft.delivery_address.lng,
        });
        deliveryAddressId = saved.id;
        draft.delivery_address_id = saved.id;
        save();
      }
    }
    if (!draft.request_id) { draft.request_id = uuid(); save(); }
    const result = await createOrder(draft, { addressId, deliveryAddressId, requestId: draft.request_id, returnUrl: returnUrlFor(draft.request_id) });
    store.set('mm.lastOrder', { id: result.order_id, at: Date.now() });
    if (result.payment_url && isSafePaymentUrl(result.payment_url)) {
      store.remove(KEY);
      location.assign(result.payment_url);
      return;
    }
    if (result.payment_url) throw new Error('We couldn’t open the payment page. You haven’t been charged. Try again, or chat to us.');
    store.remove(KEY);
    ctx.navigate(`/orders/${result.order_id}`);
  } catch (err) {
    restore();
    status.style.color = 'var(--negative)';
    status.textContent = err.message || 'Something went wrong on our side. Try again in a moment.';
    // A different order body with the same request_id would be rejected; start fresh after a hard failure.
    if (err.status && err.status >= 400 && err.status < 500 && err.status !== 401) { draft.request_id = null; save(); }
  }
}

function bind() {
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'service') { draft.service = t.value; quote = null; save(); draw(); return; }
    if (t.name === 'basket_size') { draft.basket_size = t.value; quote = null; save(); redrawSummary(); return; }
    if (t.name === 'address_pick') {
      const isNew = t.value === 'new';
      $('#newAddress', root).hidden = !isNew;
      $('#bkAddress', root).required = isNew;
      draft.address_mode = isNew ? 'new' : 'saved';
      if (!isNew) draft.address_id = t.value; else draft.address_id = null;
      save();
      return;
    }
    if (t.name === 'dl_address_pick') {
      const isNew = t.value === 'new';
      $('#dl_newAddress', root).hidden = !isNew;
      $('#dl_bkAddress', root).required = isNew;
      draft.delivery_mode = isNew ? 'new' : 'saved';
      draft.delivery_address_id = isNew ? null : t.value;
      save();
      return;
    }
    if (t.name === 'delivery_same') {
      draft.delivery_same = t.checked;
      $('#deliveryBlock', root).hidden = t.checked;
      const input = $('#dl_bkAddress', root);
      if (input) input.required = !t.checked && draft.delivery_mode !== 'saved';
      save();
      return;
    }
    if (t.name === 'pickup_date') {
      draft.pickup_date = t.value;
      const day = pickupOptions().find((d) => d.date === t.value);
      const slots = day ? day.slots : [];
      $('#bkSlot', root).innerHTML = slots.map((s) => `<option value="${slotText(s)}">${s.start} – ${s.end}</option>`).join('');
      draft.pickup_slot = slots[0] ? slotText(slots[0]) : '';
      save();
      return;
    }
    if (t.name === 'pickup_slot') { draft.pickup_slot = t.value; save(); return; }
    if (t.name === 'laundromat_id') { draft.laundromat_id = t.value; quote = null; save(); loadLaundromatPricing(); loadHours(); return; }
    if (t.name === 'terms') { draft.terms = t.checked; save(); }
    if (t.name === 'payment_method') { readStep($('#bookForm', root)); draft.payment_method = t.value === 'wallet' ? 'wallet' : 'ozow'; save(); draw(); }
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.qty) {
      draft.item_count = Math.max(1, Math.min(MAX_ITEMS, draft.item_count + Number(b.dataset.qty)));
      $('#qtyOut', root).textContent = String(draft.item_count);
      quote = null; save(); redrawSummary();
    } else if (b.dataset.goto) { readStep($('#bookForm', root)); go(Number(b.dataset.goto)); }
    else if (b.dataset.action === 'back') { readStep($('#bookForm', root)); go(draft.step - 1); }
    else if (b.dataset.action === 'apply-promo') {
      readStep($('#bookForm', root));
      quote = null; redrawSummary();
      if (!ctx.getSession().user) toast('Promo codes are checked when you log in to pay.');
      else { await refreshQuote(); if (quote) toast(quote.discount ? 'Promo code applied' : 'Total updated'); }
    } else if (b.dataset.action === 'resend-verification') {
      const restore = busy(b, 'Sending');
      try { await resendVerification(); toast('Verification email sent'); } catch (err) { toast(err.message, 'negative'); }
      restore();
    } else if (b.dataset.action === 'check-verification') {
      const restore = busy(b, 'Checking');
      const s = await refreshVerification().catch(() => null);
      restore();
      if (s?.user?.emailVerified) { toast('Email verified', 'positive'); draw(); refreshQuote(); } else toast('Your email is not verified yet. Open the link in the email we sent.', 'negative');
    }
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    if (draft.step < 2) {
      if (!validate(form)) return;
      readStep(form);
      if (draft.step === 0 && !canContinueLaundry()) return;
      go(draft.step + 1);
    } else {
      readStep(form);
      pay(form, form.querySelector('button[type="submit"]'));
    }
  });
}

export async function showBooking({ query, session }, context) {
  ctx = context;
  root = document.getElementById('bookApp');
  if (!root.dataset.bound) { bind(); root.dataset.bound = '1'; }
  draft = { ...defaults(), ...(store.get(KEY) || {}) };
  draft.address = { ...defaults().address, ...(draft.address || {}) };
  draft.delivery_address = { ...defaults().delivery_address, ...(draft.delivery_address || {}) };
  const qs = query.get('service');
  if (qs && SERVICES[qs]) { draft = { ...draft, service: qs, step: 0 }; history.replaceState({}, '', '/book'); }
  const size = query.get('size');
  if (size && BASKET_SIZES[size]) draft.basket_size = size;
  if (draft.step > 0 && !draft.laundromat_id) draft.step = 0;
  save();
  draw();

  loadLaundromatPricing();
  loadHours();
  if (laundromats === null) {
    listLaundromats().then((l) => { laundromats = l; }).catch((err) => { console.warn('laundromats', err?.message); laundromats = []; }).finally(() => {
      if (draft.laundromat_id && laundromats.length && !laundromats.some((x) => x.id === draft.laundromat_id)) { draft.laundromat_id = ''; draft.step = 0; save(); }
      draw();
    });
  }
  if (session.user) {
    listAddresses(session.user.uid).then((a) => {
      addresses = a;
      if (a.length && !draft.address.address && !draft.address_id) { draft.address_mode = 'saved'; draft.address_id = a[0].id; save(); }
      if (draft.step >= 1) draw();
    }).catch(() => { addresses = []; });
    if (draft.step === 2) { refreshQuote(); loadWallet(); }
  } else addresses = [];
}
