// Anexo B del PDF de pedidos de ingeniería (WEB-012A, págs. 19-21). WEB-012B
// admite visitas con UTM en el replay y quita query y hash de sus URLs.
// WEB-012C graba el texto de la página y enmascara solo los inputs.
// WEB-025 suma /cochinitos al replay (con ?ref=<código>) y los eventos de su funnel.
// Desde 2026-12-09 la analítica corre para todos los visitantes, sin cookies y con
// todos los datos del SDK. Solo el replay pide consentimiento.
// Bundle with @openpanel/web@1.4.1. Instantiate once in the browser.
import { isSafeValue, UTM_FIELDS, CLICK_ID_FIELD } from '../acquisition/context.mjs';
import { REFERRAL_CODE } from '../cochinitos/destination.mjs';
export const API_URL = 'https://openpanel-api.1930.dev';
export const HOSTS = new Set(['auragold.io', 'www.auragold.io', 'app.auragold.io']);
const REPLAY_PATHS = new Set(['/', '/invertir-en-oro-mexico', '/cochinitos', '/cochinitos/bases', '/reto']);
const REPLAY_QUERY_FIELDS = new Set([...UTM_FIELDS, CLICK_ID_FIELD]);
// Google Ads adds these to auto-tagged clicks. Replay drops the query anyway.
const GOOGLE_ADS_PARAMS = new Map([
  ['gad_source', /^\d{1,3}$/], ['gad_campaignid', /^\d{1,20}$/],
  ['gbraid', /^[\w-]{1,200}$/], ['wbraid', /^[\w-]{1,200}$/],
]);
const ABSOLUTE_URL_WITH_QUERY = /^https?:\/\/[^?#\s]*[?#]/i;
// Event properties: any scalar value. Objects and long or multi-line strings are dropped.
function scalarFields(input = {}) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) =>
    typeof value === 'number' || typeof value === 'boolean' ||
      (typeof value === 'string' && value.length <= 500 && !/[\r\n]/.test(value))));
}
// Only validated campaign labels, Google Ads click parameters and a well-formed
// referral code may appear in a replayed visit's query.
function isReplaySafeQuery(search) {
  return [...new URLSearchParams(search)].every(([key, value]) =>
    GOOGLE_ADS_PARAMS.has(key) ? GOOGLE_ADS_PARAMS.get(key).test(value)
      : key === 'ref' ? REFERRAL_CODE.test(value)
        : REPLAY_QUERY_FIELDS.has(key) && isSafeValue(key, value));
}
// rrweb stores the page href and link attributes, such as the Play referrer
// that carries gclid. Keep origin and path only.
function withoutUrlQuery(key, value) {
  return typeof value === 'string' && ABSOLUTE_URL_WITH_QUERY.test(value)
    ? value.replace(/[?#][\s\S]*$/, '') : value;
}
function sanitizeReplayChunk(chunk) {
  try {
    chunk.payload = JSON.stringify(JSON.parse(chunk.payload, withoutUrlQuery));
    return true;
  } catch {
    return false; // An unreadable chunk is dropped, never sent unsanitized.
  }
}
export function createAuraAnalytics({
  clientId, enabled = false, replayReady = false, getContext = () => ({}),
  loadSdk = () => import('@openpanel/web'), browser = window,
}) {
  let op = null, active = false, loading = null;
  let consent = { analytics: false, replay: false };
  let replayStarted = false;
  const eligible = () => enabled && Boolean(clientId) &&
    browser.location.protocol === 'https:' && HOSTS.has(browser.location.hostname);
  const canReplay = () => replayReady && consent.replay &&
    browser.location.hostname !== 'app.auragold.io' &&
    REPLAY_PATHS.has(browser.location.pathname.replace(/\/$/, '') || '/') &&
    isReplaySafeQuery(browser.location.search) && !browser.location.hash;
  function allowPayload(request) {
    if (!active) return false;
    if (request.type === 'replay') {
      return replayStarted && consent.replay && sanitizeReplayChunk(request.payload);
    }
    return true;
  }
  async function start() {
    if (op || loading || !eligible()) return;
    loading = (async () => {
      try {
        const { OpenPanel } = await loadSdk();
        if (op || !eligible()) return;
        replayStarted = canReplay();
        active = true;
        op = new OpenPanel({
          apiUrl: API_URL, clientId, trackScreenViews: true, trackHashChanges: true,
          trackOutgoingLinks: true, trackAttributes: true, filter: allowPayload,
          sessionReplay: {
            enabled: replayStarted, sampleRate: 1,
            // Page text is public landing copy. Inputs stay masked.
            maskAllInputs: true, maskAllText: false,
            blockSelector: '[data-openpanel-replay-block], form, [data-sensitive]',
            ignoreSelector: '[data-openpanel-replay-block], form, [data-sensitive]',
            flushIntervalMs: 10000,
          },
        });
        op.setGlobalProperties(scalarFields(getContext()));
      } catch {
        active = false; op = null;
        // Analytics must never prevent navigation or purchase.
      }
    })();
    await loading;
    loading = null;
  }
  // Analytics runs for every visitor. The consent choice controls replay only.
  async function setConsent(next) {
    const previous = consent;
    consent = { analytics: next.analytics === true, replay: next.replay === true };
    if (op && previous.replay !== consent.replay && (replayStarted || canReplay())) {
      // This SDK has no public recorder-destroy method. CMP must persist first.
      active = false; op.queue.length = 0; browser.location.reload();
      return;
    }
    await start();
  }
  function track(name, properties = {}) {
    if (!active || typeof name !== 'string' || !name) return;
    return op.track(name, scalarFields({ ...getContext(), ...properties }));
  }
  function pageView() {
    if (!active) return;
    // Hard navigation is required before leaving the replay-safe landing.
    if (replayStarted && !canReplay()) {
      active = false; op.queue.length = 0; browser.location.reload();
    }
    // The SDK sends screen views by itself (trackScreenViews).
  }
  return { setConsent, track, pageView };
}
