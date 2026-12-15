// Destinos de /reto: la web app de Aura Gold y el tablero del Reto en Zealy.
// Las UTM de la visita viajan en los dos links. Sin UTM, el origen queda como auragold.io/reto.
import { UTM_FIELDS, isSafeValue } from '../acquisition/context.mjs';

const WEB_APP_URL = 'https://app.auragold.io/';
const ZEALY_URL = 'https://zealy.io/cw/auragold/questboard';
export const RETO_END_LABEL = '28 de diciembre';

function withUtm(base, params) {
  const url = new URL(base);
  for (const field of UTM_FIELDS) {
    const value = params.get(field);
    if (isSafeValue(field, value)) url.searchParams.set(field, value);
  }
  if (!url.searchParams.has('utm_source')) {
    url.searchParams.set('utm_source', 'auragold.io');
    url.searchParams.set('utm_medium', 'reto');
  }
  if (!url.searchParams.has('utm_campaign')) url.searchParams.set('utm_campaign', 'reto-aura-gold');
  return url.toString();
}

export function retoLinks(search) {
  const params = new URLSearchParams(search);
  return { webApp: withUtm(WEB_APP_URL, params), zealy: withUtm(ZEALY_URL, params) };
}
