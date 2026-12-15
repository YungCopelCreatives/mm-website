// Public order tracking from a link the customer shared (/t/<token>). No sign-in, no map (so no
// Google Maps charges): status, laundromat and the driver's first name and car, nothing private.
// The database decides what the link may show (rpc shared_tracking) and stops it working once the
// order is delivered or cancelled, or the customer turns the link off.
import { $, html, render } from './ui.js';

const cfg = window.__MM_CONFIG__ || {};
const STEPS = ['Pending', 'Picked Up', 'In Progress', 'Ready for Delivery', 'Delivered'];
const STEP_OF = { Accepted: 'Pending', 'Out for Delivery': 'Ready for Delivery' };
const LABELS = {
  Pending: 'Order placed',
  'Picked Up': 'Picked up',
  'In Progress': 'Being cleaned',
  'Ready for Delivery': 'On its way back',
  Delivered: 'Delivered',
};
const HEADLINES = {
  Pending: 'Finding a driver',
  Accepted: 'Driver on the way to collect',
  'Picked Up': 'On the way to the laundromat',
  'In Progress': 'Being cleaned',
  'Ready for Delivery': 'Clean and ready to come back',
  'Out for Delivery': 'On its way back',
  Delivered: 'Delivered',
  Cancelled: 'Order cancelled',
};
const NOTES = {
  Pending: 'We are matching this order with a driver.',
  Accepted: 'The driver is on the way to collect the laundry.',
  'Picked Up': 'The laundry is with the driver, on the way to the laundromat.',
  'In Progress': 'The laundromat is cleaning the laundry.',
  'Ready for Delivery': 'The laundry is clean. A driver collects it from the laundromat next.',
  'Out for Delivery': 'The driver is bringing the laundry back. The customer gives the driver a PIN at the door.',
};
const POLL_MS = 30000;

let stopCurrent = null;

async function fetchShared(token) {
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) throw Object.assign(new Error('offline'), { kind: 'setup' });
  const h = { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' };
  if (String(cfg.supabaseAnonKey).startsWith('eyJ')) h.Authorization = `Bearer ${cfg.supabaseAnonKey}`;
  let res;
  try {
    res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/shared_tracking`, { method: 'POST', headers: h, body: JSON.stringify({ p_token: token }) });
  } catch {
    throw Object.assign(new Error('network'), { kind: 'network' });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw Object.assign(new Error('server'), { kind: 'server' });
  return data;
}

function timeAgo(iso) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(t).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}

function problem(root, title, body) {
  render(root, html`
    <div class="card stack-3">
      <h1 class="t-h2">${title}</h1>
      <p class="t-secondary">${body}</p>
      <div class="row"><a class="btn btn-secondary" href="/" data-link>Go to M&amp;M</a></div>
    </div>`);
}

function draw(root, d) {
  const step = STEPS.indexOf(STEP_OF[d.status] || d.status);
  const cancelled = d.status === 'Cancelled';
  const driver = d.driver;
  render(root, html`
    <div class="stack-6">
      <div class="stack-1">
        <p class="t-small t-secondary">Order #${d.order_ref}${d.laundromat ? html` · ${d.laundromat}` : ''}</p>
        <h1 class="t-h1">${HEADLINES[d.status] || d.status}</h1>
        ${d.live && NOTES[d.status] ? html`<p class="t-secondary">${NOTES[d.status]}</p>` : ''}
        ${!d.live && !cancelled ? html`<p class="t-secondary">This order is complete. Live updates have stopped.</p>` : ''}
        ${cancelled ? html`<p class="t-secondary">This order was cancelled.</p>` : ''}
      </div>
      ${cancelled ? '' : html`
      <div class="card">
        <ol class="timeline">${STEPS.map((s, i) => html`<li class="${i < step ? 'is-done' : i === step ? 'is-current' : ''}"><span class="dot" aria-hidden="true"></span><div><div class="tl-title">${LABELS[s]}</div>${i === step && d.live ? html`<div class="t-small t-secondary">Now</div>` : ''}</div></li>`)}</ol>
      </div>`}
      ${driver && driver.first_name ? html`
      <div class="card stack-2">
        <h2 class="t-h4">Driver</h2>
        <div class="row"><span class="avatar">${driver.first_name[0]}</span><div class="stack-1"><span class="t-medium">${driver.first_name}</span><span class="t-small t-secondary">${[driver.vehicle, driver.plate].filter(Boolean).join(' · ')}</span></div></div>
      </div>` : ''}
      <p class="t-small t-secondary" aria-live="polite">${d.live ? `Updated ${timeAgo(d.updated_at)}. This page refreshes by itself.` : ''}</p>
      <p class="t-small t-secondary">Someone shared this page with you from the M&amp;M app. It shows no address or contact details, and it stops working when the order is delivered.</p>
    </div>`);
}

export function showSharedTracking({ params }) {
  stopCurrent?.();
  const root = $('#sharedTrackApp');
  if (!root) return;
  const token = String(params.token || '').toLowerCase();
  let timer = null;
  let stopped = false;
  const stop = () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); document.removeEventListener('mm:route', onRoute); };
  const onVisible = () => { if (document.visibilityState === 'visible') load(); };
  const onRoute = (e) => { if (e.detail !== `/t/${params.token}`) stop(); };
  stopCurrent = stop;

  async function load() {
    clearTimeout(timer);
    try {
      const d = await fetchShared(token);
      if (stopped) return;
      if (d.success === false) {
        problem(root, 'This link has stopped working', 'The order may be finished, or the person who shared it turned the link off. Ask them for a new link.');
        return stop();
      }
      draw(root, d);
      if (d.live && document.visibilityState === 'visible') timer = setTimeout(load, POLL_MS);
    } catch (err) {
      if (stopped) return;
      if (err.kind === 'network') {
        problem(root, 'You seem to be offline', 'Check your connection. We will try again in a moment.');
        timer = setTimeout(load, POLL_MS);
      } else {
        problem(root, 'We could not load this order', 'Something went wrong on our side. Try again in a few minutes.');
      }
    }
  }

  document.addEventListener('visibilitychange', onVisible);
  document.addEventListener('mm:route', onRoute);
  render(root, html`<p class="t-secondary">Loading order…</p>`);
  load();
}
