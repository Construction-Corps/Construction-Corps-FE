// Settings for the public neighbor-mail landing page (/home/<token>).
// Tracking IDs: leave empty to disable. Paste the IDs here to turn them on (no env vars).
export const META_PIXEL_ID = '';
export const GOOGLE_TAG_ID = ''; // e.g. "G-XXXXXXXXXX"

// While any design is rendering, re-fetch the page data this often...
export const POLL_INTERVAL_MS = 3000;
// ...and give up (offer a retry) after this long.
export const POLL_TIMEOUT_MS = 90000;

export const PROMPT_MAX_CHARS = 200;

// Static export ships one HTML file for this route; the real token is read from the URL.
export const PLACEHOLDER_TOKEN = '_';

// No token in the link (someone typed /home): show the demo house, 214 N Highland Ave, Clearwater.
// The backend (CCBE neighbor_mail/demo.py) creates and renders it on first visit.
export const DEMO_TOKEN = 'demo-214-highland';
