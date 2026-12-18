// Entry point: client-side router, header state and lazy loading.
//  - marketing.js (light, no SDK): live prices, partner list, forms. Loaded on every page.
//  - pages.js (Firebase + Supabase SDKs, ~420 KB): only on pages that need an account, or when
//    this browser was signed in last time (to show the account menu), or on idle otherwise never.
// Marketing pages work even if neither can load.
import { $, $$ } from './ui.js';
import { initNav, onRouteChange } from './nav.js';
import { renderAppCtas } from './site.js';

// Routes that need sign-in or the SDKs. Keep in sync with data-auth-required / pages.js.
const ACCOUNT_ROUTES = new Set(['/book', '/orders', '/orders/:id', '/account', '/login', '/signup', '/forgot-password']);

const pages = $$('[data-route]');
const hooks = new Map();
let currentSession = { user: null, profile: null, ready: false };
let pagesModule = null;
let firstRender = true;
let previousRoute = null;
let previousPath = null;
let accountLoading = null;

// Show/hide on every password field (buttons marked data-pw-toggle next to the input)
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-pw-toggle]');
  if (!btn) return;
  const input = btn.parentElement?.querySelector('input');
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(show));
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});
// Hide it again when the form is sent, so it is never left on screen
document.addEventListener('submit', (e) => {
  for (const btn of e.target.querySelectorAll?.('[data-pw-toggle][aria-pressed="true"]') ?? []) btn.click();
}, true);

export function registerPage(route, fn) { hooks.set(route, fn); }
export function getSession() { return currentSession; }

function match(path) {
  for (const el of pages) {
    const route = el.dataset.route;
    if (route === path) return { el, route, params: {} };
    if (route.includes(':')) {
      const re = new RegExp('^' + route.replace(/:[a-z]+/g, '([^/]+)') + '$');
      const m = path.match(re);
      if (m) {
        const names = [...route.matchAll(/:([a-z]+)/g)].map((x) => x[1]);
        return { el, route, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
      }
    }
  }
  return { el: pages.find((p) => p.dataset.route === '404'), route: '404', params: {} };
}

export function navigate(to, { replace = false } = {}) {
  const url = new URL(to, location.origin);
  if (url.origin !== location.origin) { location.assign(url.href); return; }
  const target = url.pathname + url.search + url.hash;
  if (replace) history.replaceState({}, '', target); else history.pushState({}, '', target);
  route({ focus: true });
}

function scrollToHash(hash) {
  if (!hash) return false;
  const el = document.getElementById(decodeURIComponent(hash.slice(1)));
  if (!el) return false;
  el.scrollIntoView({ block: 'start' });
  return true;
}

// Keep the head tags in step with the visible page (the server renders the same values for
// each URL, so crawlers and link previews see them without JavaScript).
const DEFAULT_DESCRIPTION = pages.find((p) => p.dataset.route === '/')?.dataset.description || '';
const headTag = (sel) => document.head.querySelector(sel);
function syncHead(m) {
  const title = m.el.dataset.title || 'M&M Laundromats';
  const description = m.el.dataset.description || DEFAULT_DESCRIPTION;
  document.title = title;
  const canonical = headTag('link[rel="canonical"]');
  const origin = canonical ? new URL(canonical.href, location.href).origin : location.origin;
  const url = origin + (m.route.includes(':') || m.route === '404' ? '/' : m.route);
  const set = (sel, attr, value) => headTag(sel)?.setAttribute(attr, value);
  set('meta[name="description"]', 'content', description);
  set('meta[property="og:description"]', 'content', description);
  set('meta[name="twitter:description"]', 'content', description);
  set('meta[property="og:title"]', 'content', title);
  set('meta[name="twitter:title"]', 'content', title);
  set('meta[property="og:url"]', 'content', url);
  set('link[rel="canonical"]', 'href', url);
  for (const el of document.head.querySelectorAll('link[rel="alternate"][hreflang]')) el.setAttribute('href', url);
}

export function route({ focus = false } = {}) {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const m = match(path);

  if (m.el.hasAttribute('data-auth-required') && currentSession.ready && !currentSession.user) {
    navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    return;
  }
  if ((path === '/login' || path === '/signup') && currentSession.user) {
    navigate(safeNext() || '/orders', { replace: true });
    return;
  }

  for (const p of pages) p.hidden = p !== m.el;
  syncHead(m);
  onRouteChange(path);

  renderAppCtas(m.el);
  document.dispatchEvent(new CustomEvent('mm:route', { detail: location.pathname }));
  if (ACCOUNT_ROUTES.has(m.route)) loadAccount();

  const hook = hooks.get(m.route);
  if (hook) {
    try { hook({ params: m.params, query: new URLSearchParams(location.search), session: currentSession }); } catch (err) { console.error(err); }
  }

  const samePage = previousRoute === m.route && previousPath === location.pathname;
  previousRoute = m.route; previousPath = location.pathname;
  if (!samePage && !scrollToHash(location.hash)) window.scrollTo(0, 0);
  else if (samePage && location.hash) scrollToHash(location.hash);
  if (focus && !firstRender && !samePage) {
    const h1 = $('h1', m.el);
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  }
  firstRender = false;
}

export function safeNext() {
  const next = new URLSearchParams(location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

function applySession(s) {
  const changed = s.user?.uid !== currentSession.user?.uid || s.ready !== currentSession.ready;
  currentSession = s;
  const signedIn = Boolean(s.user);
  for (const el of $$('[data-auth="guest"]')) el.hidden = signedIn;
  for (const el of $$('[data-auth="user"]')) el.hidden = !signedIn;
  const name = s.profile?.full_name || s.user?.displayName || s.user?.email || 'Account';
  for (const el of $$('[data-user-name]')) el.textContent = name.split(' ')[0];
  for (const el of $$('[data-user-email]')) el.textContent = s.user?.email || '';
  for (const el of $$('[data-user-initials]')) el.textContent = (name.trim()[0] || 'M').toUpperCase();
  if (changed) route();
}

function initLinks() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.origin);
    if (url.origin !== location.origin || /\.[a-z0-9]+$/i.test(url.pathname)) return;
    e.preventDefault();
    if (url.pathname === location.pathname && url.search === location.search && url.hash) {
      history.pushState({}, '', url.hash);
      scrollToHash(url.hash);
      return;
    }
    navigate(url.pathname + url.search + url.hash);
  });
  window.addEventListener('popstate', () => route({ focus: true }));

  // Home quick-book form: keep it a plain GET form for no-JS, route client-side otherwise.
  $('#quickBook')?.addEventListener('submit', (e) => {
    e.preventDefault();
    navigate(`/book?service=${encodeURIComponent($('#qbService').value)}`);
  });
}

function initServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

initNav();
initLinks();
for (const el of $$('[data-year]')) el.textContent = String(new Date().getFullYear());
route();
initServiceWorker();

function loadAccount() {
  if (!accountLoading) {
    accountLoading = import('./pages.js')
      .then((mod) => { pagesModule = mod; mod.init({ registerPage, onSession: applySession, navigate, route, getSession, safeNext }); })
      .catch((err) => {
        console.error('M&M: the booking and account features could not load.', err);
        currentSession = { user: null, profile: null, ready: true };
        for (const id of ['bookApp', 'ordersApp', 'trackApp', 'accountApp']) {
          const el = document.getElementById(id);
          if (el) el.innerHTML = '<div class="notice notice-negative">This part of the site could not load. Refresh the page or try again later.</div>';
        }
      });
  }
  return accountLoading;
}

const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));

import('./marketing.js')
  .then((mod) => { mod.initMarketing({ registerPage }); if ((location.pathname.replace(/\/+$/, '') || '/') === '/partners') mod.showPartners(); })
  .catch((err) => console.warn('M&M: prices and forms could not load.', err));

// Signed in last time: load the account UI soon so the header shows the account menu.
let wasSignedIn = false;
try { wasSignedIn = localStorage.getItem('mm.auth') === '1'; } catch { /* storage unavailable */ }
if (wasSignedIn) idle(loadAccount);
// Warm the SDKs when the visitor heads for an account page.
document.addEventListener('pointerover', (e) => {
  const a = e.target.closest?.('a[href^="/book"], a[href^="/login"], a[href^="/signup"], a[href^="/orders"], a[href^="/account"]');
  if (a) loadAccount();
}, { passive: true });

// ---- Live support chat: the module loads on first open (or when a chat from an earlier visit exists)
let chatModule = null;
const loadChat = () => (chatModule ||= import('./support-chat.js'));

// Shared tracking links (/t/<token>) work without an account, so they load on their own
const showShared = (a) => { import('./shared-tracking.js').then((m) => m.showSharedTracking(a)).catch((err) => console.error(err)); };
registerPage('/t/:token', showShared);
{
  // Registered after the first render, so a link opened directly needs this first call
  const m = /^\/t\/([^/]+)\/?$/.exec(location.pathname);
  if (m) showShared({ params: { token: decodeURIComponent(m[1]) } });
}
document.addEventListener('click', (e) => {
  const trigger = e.target.closest?.('#chatLauncher, [data-open-chat]');
  if (!trigger) return;
  e.preventDefault();
  loadChat().then((m) => (trigger.id === 'chatLauncher' ? m.toggle() : m.open())).catch((err) => {
    console.error('M&M: chat could not load', err);
    navigate('/contact');
  });
});
let hasGuestChat = false;
try { hasGuestChat = Boolean(localStorage.getItem('mm.support.guest')); } catch { /* storage unavailable */ }
// The "Continue the chat" button in support reply emails links to /?chat=open
const chatParam = new URLSearchParams(location.search).get('chat');
if (chatParam === 'open') {
  history.replaceState(history.state, '', location.pathname + location.hash);
  loadChat().then((m) => m.open()).catch(() => navigate('/contact'));
} else if (hasGuestChat) idle(() => loadChat().then((m) => m.resume()).catch(() => {}));
// Warm the chat module when the pointer heads for the button
document.getElementById('chatLauncher')?.addEventListener('pointerenter', () => { loadChat().catch(() => {}); }, { once: true });

export const _debug = () => ({ pagesModule, currentSession });
