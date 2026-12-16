// Optional Google Maps (address autocomplete when booking, driver map when tracking).
// Everything degrades to plain inputs/text when GOOGLE_MAPS_API_KEY is not configured.
const key = window.__MM_CONFIG__?.googleMapsApiKey || '';
let loading = null;

export const mapsEnabled = Boolean(key);

export function loadMaps() {
  if (!key) return Promise.resolve(null);
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!loading) {
    loading = new Promise((resolve) => {
      window.__mmMapsReady = () => resolve(window.google?.maps || null);
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&loading=async&v=weekly&region=ZA&callback=__mmMapsReady`;
      s.async = true;
      s.onerror = () => { console.warn('Google Maps could not load'); resolve(null); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/**
 * Attaches South African address suggestions to an input; onPlace({address, lat, lng}) fires on a pick.
 * Uses Places (New) autocomplete (the API enabled for this site) with our own list, and the older
 * Autocomplete widget only if that is unavailable. Without Maps the input stays a plain text field.
 */
export async function attachAutocomplete(input, onPlace) {
  const maps = await loadMaps();
  if (!maps || input.dataset.autocomplete) return;
  let places = null;
  try { places = await maps.importLibrary('places'); } catch { places = maps.places || null; }
  if (places?.AutocompleteSuggestion) return attachSuggestions(input, places, onPlace);
  if (!places?.Autocomplete) return;
  try {
    const ac = new places.Autocomplete(input, { componentRestrictions: { country: 'za' }, fields: ['formatted_address', 'geometry'] });
    input.dataset.autocomplete = '1';
    ac.addListener('place_changed', () => {
      const p = ac.getPlace();
      if (!p?.geometry?.location) return;
      onPlace({ address: p.formatted_address || input.value, lat: p.geometry.location.lat(), lng: p.geometry.location.lng() });
    });
  } catch (err) {
    console.warn('Address autocomplete unavailable', err?.message);
  }
}

function attachSuggestions(input, places, onPlace) {
  input.dataset.autocomplete = '1';
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  const host = input.parentElement;
  host.classList.add('has-menu');
  const list = document.createElement('div');
  list.className = 'menu';
  list.id = `${input.id || 'addr'}-suggestions`;
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  list.style.right = '0';
  input.setAttribute('aria-controls', list.id);
  host.appendChild(list);

  let token = new places.AutocompleteSessionToken();
  let seq = 0;
  let timer = null;
  const close = () => { list.hidden = true; list.textContent = ''; input.setAttribute('aria-expanded', 'false'); };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 3) return close();
    timer = setTimeout(async () => {
      const n = ++seq;
      let items = [];
      try {
        const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q, includedRegionCodes: ['za'], region: 'za', language: 'en', sessionToken: token,
        });
        items = suggestions.map((s) => s.placePrediction).filter(Boolean).slice(0, 5);
      } catch { items = []; }
      if (n !== seq) return;
      list.textContent = '';
      for (const p of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'menu-item';
        b.setAttribute('role', 'option');
        b.textContent = p.mainText?.text || p.text.text;
        if (p.secondaryText?.text) {
          const small = document.createElement('small');
          small.textContent = p.secondaryText.text;
          b.appendChild(small);
        }
        b.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus on the input
        b.addEventListener('click', async () => {
          close();
          const place = p.toPlace();
          let address = p.text.text; let lat = null; let lng = null;
          try {
            await place.fetchFields({ fields: ['formattedAddress', 'location'] });
            address = place.formattedAddress || address;
            lat = place.location?.lat() ?? null;
            lng = place.location?.lng() ?? null;
          } catch { /* keep the suggestion text */ }
          token = new places.AutocompleteSessionToken(); // a pick ends the billing session
          onPlace({ address, lat, lng });
        });
        list.appendChild(b);
      }
      list.hidden = !items.length;
      input.setAttribute('aria-expanded', String(Boolean(items.length)));
    }, 250);
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

/**
 * Renders a small map with optional driver and destination markers.
 * Returns a handle { setDriver(pos|null) } that moves the driver marker without redrawing, or null.
 */
export async function showMap(el, { driver, destination }) {
  const maps = await loadMaps();
  if (!maps || !el) return null;
  const center = driver || destination;
  if (!center) return null;
  const map = new maps.Map(el, { center, zoom: 13, disableDefaultUI: true, zoomControl: true, clickableIcons: false });
  let driverMarker = driver ? new maps.Marker({ position: driver, map, title: 'Driver' }) : null;
  if (destination) new maps.Marker({ position: destination, map, title: 'Your address' });
  const fit = (pos) => {
    if (pos && destination) {
      const bounds = new maps.LatLngBounds();
      bounds.extend(pos); bounds.extend(destination);
      map.fitBounds(bounds, 48);
    } else if (pos) map.panTo(pos);
  };
  fit(driver);
  let fitted = Boolean(driver);
  return {
    setDriver(pos) {
      if (!pos) { driverMarker?.setMap(null); driverMarker = null; return; }
      const p = { lat: pos.lat, lng: pos.lng };
      if (!driverMarker) driverMarker = new maps.Marker({ position: p, map, title: 'Driver' });
      else driverMarker.setPosition(p);
      // Keep the driver in view without fighting the customer's own panning/zooming.
      if (!fitted) { fit(p); fitted = true; } else if (!map.getBounds()?.contains(p)) map.panTo(p);
    },
  };
}
