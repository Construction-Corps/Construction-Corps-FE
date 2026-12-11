// Meta Pixel + Google tag for the neighbor-mail page only.
// Privacy rule: only event names, style_key and addon_key ever go to Meta/Google — never the
// token, address, name, phone, email or free-text prompt.
import { META_PIXEL_ID, GOOGLE_TAG_ID } from './neighborMailConfig';

let initialized = false;

export const trackingEnabled = () => Boolean(META_PIXEL_ID || GOOGLE_TAG_ID);

// The page URL contains the private token. Meta's pixel always reports the page URL,
// so the token is moved out of the address bar before the pixel loads (the page keeps
// it in sessionStorage so a refresh still works). Google gets an explicit token-free
// page_location instead.
const scrubbedLocation = () => `${window.location.origin}/home/`;

function loadScript(src) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function initMeta() {
  /* eslint-disable */
  !(function (f, b, e, v, n, t, s) {
    if (f.fbq) return;
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!f._fbq) f._fbq = n;
    n.push = n;
    n.loaded = !0;
    n.version = '2.0';
    n.queue = [];
    t = b.createElement(e);
    t.async = !0;
    t.src = v;
    s = b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t, s);
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  // No automatic button/form scraping by the pixel.
  window.fbq('set', 'autoConfig', false, META_PIXEL_ID);
  window.fbq('init', META_PIXEL_ID);
}

function initGoogle() {
  loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GOOGLE_TAG_ID)}`);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments); // eslint-disable-line prefer-rest-params
  };
  window.gtag('js', new Date());
  window.gtag('config', GOOGLE_TAG_ID, {
    page_location: scrubbedLocation(),
    page_path: '/home/',
    page_referrer: '',
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

// Call once after the token has been removed from the address bar. Sends PageView.
export function initTracking() {
  if (initialized || typeof window === 'undefined' || !trackingEnabled()) return;
  initialized = true;
  try {
    if (META_PIXEL_ID) {
      initMeta();
      window.fbq('track', 'PageView');
    }
    if (GOOGLE_TAG_ID) initGoogle(); // config sends page_view
  } catch (e) {
    // Tracking must never break the page.
  }
}

export function trackStyleView(styleKey) {
  if (!initialized) return;
  const key = String(styleKey || 'unknown').slice(0, 50);
  try {
    if (META_PIXEL_ID && window.fbq) window.fbq('track', 'ViewContent', { content_name: key });
    if (GOOGLE_TAG_ID && window.gtag) window.gtag('event', 'view_content', { style_key: key });
  } catch (e) {
    /* ignore */
  }
}

// Add-on taps ("Paver driveway", "New roof"...) are reported as ViewContent too,
// carrying only the add-on key.
export function trackAddonView(addonKey) {
  if (!initialized) return;
  const key = String(addonKey || 'unknown').slice(0, 50);
  try {
    if (META_PIXEL_ID && window.fbq) {
      window.fbq('track', 'ViewContent', { content_name: key, content_category: 'addon' });
    }
    if (GOOGLE_TAG_ID && window.gtag) window.gtag('event', 'view_content', { addon_key: key });
  } catch (e) {
    /* ignore */
  }
}

export function trackLead() {
  if (!initialized) return;
  try {
    if (META_PIXEL_ID && window.fbq) window.fbq('track', 'Lead');
    if (GOOGLE_TAG_ID && window.gtag) window.gtag('event', 'generate_lead');
  } catch (e) {
    /* ignore */
  }
}
