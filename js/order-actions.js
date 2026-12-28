// What a customer can do with an order after booking, the same as in the app: share tracking,
// rate, report a problem, download a receipt and book again. Also the wallet card on /account.
// Everything goes through the shared database functions under RLS (see orders-api.js).
import { $, html, render, money, formatDate, toast, busy, store } from './ui.js';
import {
  SERVICES, BASKET_SIZES, createTrackingLink, revokeTrackingLink, submitReview, reportProblem, ISSUE_TYPES, MAX_ISSUE_PHOTOS,
  getWalletBalance, listWalletTransactions, startTopUp, TOPUP_MIN, TOPUP_MAX, formatPickupWindow,
} from './orders-api.js';
import { site } from './site.js';

const BOOKING_KEY = 'mm.booking.v1'; // booking.js draft
const SHAREABLE = new Set(['Pending', 'Accepted', 'Picked Up', 'In Progress', 'Ready for Delivery', 'Out for Delivery']);
const COMPANY = 'M&M Laundry Services (Pty) Ltd';

const orderLines = (order) => (Array.isArray(order?.items?.lines) ? order.items.lines : []);
const lineLabel = (l) => {
  const s = SERVICES[l.service]?.label || l.name || 'Laundry';
  if (l.basket_size) return `${s}, ${BASKET_SIZES[l.basket_size]?.label.toLowerCase() || `${l.basket_size} basket`}`;
  return l.quantity > 1 ? `${s} × ${l.quantity}` : s;
};

/* ---------------- book again ---------------- */
/** Prefills the booking form with this order's laundromat, service, size and pickup address. */
export function bookAgain(order) {
  const line = orderLines(order).find((l) => SERVICES[l.service]) || (order.items?.basket?.size ? { service: 'wash_fold', basket_size: order.items.basket.size } : null);
  const draft = {
    step: 0,
    laundromat_id: order.laundromat_id || '',
    address_mode: 'new', address_id: null,
    address: { address: order.pickup_address || '', unit: '', lat: Number.isFinite(order.pickup_lat) ? order.pickup_lat : null, lng: Number.isFinite(order.pickup_lng) ? order.pickup_lng : null },
    pickup_date: '', pickup_slot: '', request_id: null, terms: false,
  };
  if (line) {
    draft.service = line.service;
    if (line.basket_size && BASKET_SIZES[line.basket_size]) draft.basket_size = line.basket_size;
    if (line.quantity) draft.item_count = Math.max(1, Math.min(20, Math.trunc(line.quantity)));
  }
  store.set(BOOKING_KEY, { ...(store.get(BOOKING_KEY) || {}), ...draft });
}

/* ---------------- receipt ---------------- */
/** Opens the browser's print dialog with a plain receipt (choose "Save as PDF" to download it). */
export function printReceipt(order) {
  const paid = order.status !== 'Awaiting Payment';
  const lines = orderLines(order);
  const row = (label, value) => html`<tr><td>${label}</td><td class="num">${value}</td></tr>`;
  const sheet = document.createElement('div');
  sheet.className = 'receipt-print';
  render(sheet, html`
    <div class="receipt-head"><strong>M&amp;M Laundromats</strong><span>${COMPANY}</span>${site.supportEmail ? html`<span>${site.supportEmail}</span>` : ''}<span>${location.host}</span></div>
    <h1>${paid ? 'Receipt' : 'Booking summary (not paid)'}</h1>
    <table class="receipt-meta">
      ${row('Order', `#${order.order_number}`)}
      ${row('Date', formatDate(order.created_at))}
      ${order.pickup_time ? row('Pickup', formatPickupWindow(order.pickup_time)) : ''}
      ${row('Laundromat', order.laundromat?.name || '—')}
      ${row('Payment', order.payment_method === 'wallet' ? 'M&M wallet' : 'Ozow instant EFT')}
      ${row('Status', order.status)}
    </table>
    <table class="receipt-lines">
      ${lines.length ? lines.map((l) => row(lineLabel(l), money(l.amount))) : ''}
      ${Number(order.delivery_fee) ? row('Delivery', money(order.delivery_fee)) : ''}
      ${Number(order.service_fee) ? row('Service fee', money(order.service_fee)) : ''}
      ${Number(order.protection_fee) ? row('Garment protection', money(order.protection_fee)) : ''}
      ${Number(order.discount_amount) ? row('Discount', `−${money(order.discount_amount)}`) : ''}
      <tr class="total"><td>Total</td><td class="num">${money(order.total_amount)}</td></tr>
    </table>
    ${order.tax_amount ? html`<p>Includes VAT of ${money(order.tax_amount)}.</p>` : ''}
    ${order.status === 'Cancelled' ? html`<p>This order was cancelled. Any payment went back to your M&amp;M wallet.</p>` : ''}
    <p class="receipt-foot">Printed ${formatDate(new Date().toISOString())}. Thank you for using M&amp;M Laundromats.</p>`);
  document.body.appendChild(sheet);
  document.body.classList.add('is-printing-receipt');
  const done = () => { sheet.remove(); document.body.classList.remove('is-printing-receipt'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(() => { if (document.body.contains(sheet) && !matchMedia('print').matches) done(); }, 1000);
}

/* ---------------- actions card on the order page ---------------- */
/**
 * Renders into its own element (not the live-updating tracking view) so typing in a form isn't
 * lost when the order updates. Call update(order) when the order changes.
 */
export function orderActions(uid) {
  const el = document.createElement('div');
  el.className = 'stack-6';
  let order = null;
  let mode = '';          // '' | 'report'
  let shared = false;
  let rated = {};         // target -> stars, once saved this visit
  let pick = { laundromat: 0, driver: 0 };
  let reported = false;

  const needsRating = (t) => (t === 'laundromat' ? !order.laundromat_rating : order.driver_id && !order.driver_rating) && !rated[t];
  const stars = (target) => html`<div class="stars" role="radiogroup" aria-label="${target === 'driver' ? 'Rate your driver' : 'Rate the laundromat'}">${[1, 2, 3, 4, 5].map((n) => html`<button type="button" class="star ${n <= pick[target] ? 'is-on' : ''}" role="radio" aria-checked="${n === pick[target] ? 'true' : 'false'}" aria-label="${n} star${n > 1 ? 's' : ''}" data-star="${target}:${n}">★</button>`)}</div>`;

  function draw() {
    if (!order) { el.replaceChildren(); return; }
    const delivered = order.status === 'Delivered';
    const canShare = SHAREABLE.has(order.status);
    const canReport = order.status !== 'Awaiting Payment';
    const canReorder = delivered || order.status === 'Cancelled';
    const rateTargets = delivered ? ['laundromat', 'driver'].filter(needsRating) : [];
    render(el, html`
      ${rateTargets.length ? html`<div class="card stack-4" data-rate>
          <h2 class="t-h4">How did it go?</h2>
          ${rateTargets.map((t) => html`<div class="stack-2"><div class="t-medium">${t === 'driver' ? 'Your driver' : order.laundromat?.name || 'The laundromat'}</div>${stars(t)}</div>`)}
          <div class="field"><label class="label" for="rateComment">Anything to add? (optional)</label><textarea class="textarea" id="rateComment" maxlength="1000" rows="2"></textarea></div>
          <div><button type="button" class="btn btn-primary" data-action="rate">Send rating</button></div>
        </div>` : ''}
      ${Object.keys(rated).length && !rateTargets.length ? html`<div class="notice notice-positive"><p>Thanks for rating this order.</p></div>` : ''}
      ${canShare ? html`<div class="card stack-3">
          <h2 class="t-h4">Share tracking</h2>
          <p class="t-small t-secondary">Send someone at home a link that shows the order status and the driver's first name. It stops working when the order is finished.</p>
          <div class="row"><button type="button" class="btn btn-secondary" data-action="share">Share tracking</button>${shared ? html`<button type="button" class="btn btn-tertiary" data-action="unshare">Turn link off</button>` : ''}</div>
        </div>` : ''}
      ${mode === 'report' ? html`<form class="card stack-4" data-report novalidate>
          <h2 class="t-h4">Report a problem</h2>
          <fieldset class="fieldset"><legend class="label">What went wrong?</legend>
            <div class="row" style="flex-wrap:wrap">${ISSUE_TYPES.map(([id, label]) => html`<label class="chip"><input type="radio" name="issue" value="${id}" required> ${label}</label>`)}</div>
          </fieldset>
          <div class="field"><label class="label" for="rpText">Tell us what happened</label><textarea class="textarea" id="rpText" name="description" required minlength="10" maxlength="2000" rows="4"></textarea></div>
          <div class="field"><label class="label" for="rpPhotos">Photos (optional, up to ${MAX_ISSUE_PHOTOS})</label><input class="input" id="rpPhotos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></div>
          <div class="row"><button class="btn btn-primary" type="submit">Send report</button><button class="btn btn-tertiary" type="button" data-action="close-report">Cancel</button></div>
        </form>` : ''}
      ${reported ? html`<div class="notice notice-positive"><p>We’ve got your report. Our team will look at it and reply by email or in live chat.</p></div>` : ''}
      <div class="row" style="flex-wrap:wrap">
        ${order.status !== 'Awaiting Payment' ? html`<button type="button" class="btn btn-secondary" data-action="receipt">Download receipt</button>` : ''}
        ${canReorder ? html`<a class="btn btn-secondary" href="/book" data-link data-action="reorder">Book again</a>` : ''}
        ${canReport && mode !== 'report' && !reported ? html`<button type="button" class="btn btn-secondary" data-action="report">Report a problem</button>` : ''}
      </div>`);
  }

  el.addEventListener('click', async (e) => {
    const star = e.target.closest('[data-star]');
    if (star) { const [t, n] = star.dataset.star.split(':'); pick[t] = Number(n); const c = $('#rateComment', el)?.value; draw(); if (c && $('#rateComment', el)) $('#rateComment', el).value = c; return; }
    const b = e.target.closest('[data-action]');
    if (!b || !order) return;
    const action = b.dataset.action;
    if (action === 'reorder') { bookAgain(order); return; } // the link then navigates to /book
    if (action === 'receipt') { printReceipt(order); return; }
    if (action === 'report') { mode = 'report'; draw(); $('#rpText', el)?.focus(); return; }
    if (action === 'close-report') { mode = ''; draw(); return; }
    if (action === 'share') {
      const restore = busy(b, 'Making link');
      try {
        const url = await createTrackingLink(order.id);
        shared = true;
        const text = `Follow my M&M Laundromats order #${order.order_number}`;
        let sent = false;
        if (navigator.share) { try { await navigator.share({ title: 'M&M order tracking', text, url }); sent = true; } catch (err) { sent = err?.name === 'AbortError'; } }
        if (!sent) { await navigator.clipboard?.writeText(`${text}: ${url}`); toast('Tracking link copied. Paste it into WhatsApp or a text message.', 'positive'); }
        draw();
      } catch (err) { restore(); toast(err.message, 'negative'); }
      return;
    }
    if (action === 'unshare') {
      const restore = busy(b, 'Turning off');
      try { await revokeTrackingLink(order.id); shared = false; toast('Tracking link turned off'); draw(); } catch (err) { restore(); toast(err.message, 'negative'); }
      return;
    }
    if (action === 'rate') {
      const targets = ['laundromat', 'driver'].filter((t) => needsRating(t) && pick[t]);
      if (!targets.length) { toast('Choose 1 to 5 stars first.', 'negative'); return; }
      const comment = $('#rateComment', el)?.value.trim() || '';
      const restore = busy(b, 'Sending');
      try {
        for (const t of targets) { await submitReview(order.id, t, pick[t], comment); rated[t] = pick[t]; }
        toast('Thanks for your rating', 'positive');
        draw();
      } catch (err) { restore(); toast(err.message, 'negative'); }
    }
  });

  el.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-report]');
    if (!form) return;
    e.preventDefault();
    const f = new FormData(form);
    const issueType = String(f.get('issue') || '');
    const description = String(f.get('description') || '').trim();
    if (!issueType) { toast('Choose what went wrong.', 'negative'); return; }
    if (description.length < 10) { toast('Tell us a bit more about what happened.', 'negative'); $('#rpText', el)?.focus(); return; }
    const photos = Array.from($('#rpPhotos', el)?.files || []);
    if (photos.length > MAX_ISSUE_PHOTOS) { toast(`Choose up to ${MAX_ISSUE_PHOTOS} photos.`, 'negative'); return; }
    const restore = busy(form.querySelector('[type=submit]'), photos.length ? 'Uploading' : 'Sending');
    try { await reportProblem(order, uid, { issueType, description, photos }); mode = ''; reported = true; draw(); } catch (err) { restore(); toast(err.message, 'negative'); }
  });

  return {
    el,
    update(next) {
      const statusChanged = !order || next.status !== order.status || next.laundromat_rating !== order.laundromat_rating || next.driver_rating !== order.driver_rating;
      order = next;
      if (statusChanged && mode !== 'report') draw();
    },
  };
}

/* ---------------- wallet card on /account ---------------- */
const TX_LABEL = { COMPLETED: '', PENDING: 'Pending', FAILED: 'Failed', CANCELLED: 'Cancelled' };

export async function walletCard(uid, payment) {
  const el = document.createElement('div');
  el.className = 'card stack-4';
  el.id = 'wallet';
  let balance = null;
  let txs = [];
  async function load() {
    [balance, txs] = await Promise.all([getWalletBalance(uid), listWalletTransactions(uid).catch(() => [])]);
    draw();
  }
  function draw() {
    render(el, html`
      <div class="row-between"><h2 class="t-h3">Wallet</h2><span class="t-h3 t-num">${balance == null ? '—' : money(balance)}</span></div>
      ${payment === 'success' ? html`<div class="notice notice-positive"><p>Thanks. Your top-up shows here as soon as Ozow confirms it, usually within a minute.</p></div>` : ''}
      ${payment === 'cancelled' ? html`<div class="notice notice-warning"><p>Top-up cancelled. Nothing was charged.</p></div>` : ''}
      ${payment === 'error' ? html`<div class="notice notice-negative"><p>The top-up didn’t go through. Nothing was charged.</p></div>` : ''}
      <p class="t-small t-secondary">Pay for orders from your wallet. Refunds for cancelled orders land here too. It’s the same wallet as in the M&amp;M app.</p>
      <form class="row" data-topup novalidate style="flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="min-width:12rem"><label class="label" for="tuAmount">Top up (R${TOPUP_MIN} to R${TOPUP_MAX})</label><input class="input" id="tuAmount" name="amount" type="number" inputmode="decimal" min="${TOPUP_MIN}" max="${TOPUP_MAX}" step="10" required placeholder="200"></div>
        <button class="btn btn-primary" type="submit">Top up with Ozow</button>
      </form>
      ${txs.length ? html`<div class="stack-2"><h3 class="t-h4">Recent activity</h3><ul class="list-plain stack-2">${txs.map((t) => html`<li class="row-between"><div class="stack-1"><span>${t.title || t.type}</span><span class="t-small t-secondary">${formatDate(t.created_at)}${TX_LABEL[t.status] ? ` · ${TX_LABEL[t.status]}` : ''}</span></div><span class="t-num ${Number(t.amount) > 0 ? 't-positive' : ''}">${Number(t.amount) > 0 ? '+' : '−'}${money(Math.abs(Number(t.amount)))}</span></li>`)}</ul></div>` : ''}`);
  }
  el.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-topup]');
    if (!form) return;
    e.preventDefault();
    const amount = Math.round(Number(new FormData(form).get('amount')) * 100) / 100;
    if (!Number.isFinite(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX) { toast(`Enter an amount from R${TOPUP_MIN} to R${TOPUP_MAX}.`, 'negative'); $('#tuAmount', el)?.focus(); return; }
    const restore = busy(form.querySelector('[type=submit]'), 'Opening Ozow');
    try { location.href = await startTopUp(amount); } catch (err) { restore(); toast(err.message || 'We couldn’t start the payment. Try again.', 'negative'); }
  });
  draw();
  load().catch(() => {});
  // A just-finished top-up is credited by Ozow's webhook a few seconds later; check again.
  if (payment === 'success') { setTimeout(() => load().catch(() => {}), 5000); setTimeout(() => load().catch(() => {}), 20000); }
  return el;
}
