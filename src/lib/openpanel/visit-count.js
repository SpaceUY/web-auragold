// Cookieless visit count. It sends one event per page load for every visitor,
// with or without cookie consent. It loads no SDK, stores nothing in the
// browser and sends no identifier: only the public path and the visit source.
// Consented analytics (openpanel.js) stays separate, with its own events.
import { publicPath, visitSource } from '../acquisition/context.mjs';
import { API_URL, HOSTS } from './openpanel.js';

export const VISIT_EVENT = 'page_count';

export function visitCountRequest({ pathname = '', search = '', referrer = '' }) {
  const source = visitSource({ search, pathname, referrer }) ?? { source_type: 'direct' };
  const path = publicPath(pathname);
  const properties = { ...source, environment: 'production', __referrer: '' };
  if (path) properties.__path = path;
  return { type: 'track', payload: { name: VISIT_EVENT, properties } };
}

export function sendVisitCount({ clientId, enabled = false, browser = window, documentRef = document }) {
  const { protocol, hostname, pathname, search } = browser.location;
  if (!enabled || !clientId || protocol !== 'https:' || !HOSTS.has(hostname)) return false;
  const body = visitCountRequest({ pathname, search, referrer: documentRef.referrer });
  browser.fetch(`${API_URL}/track`, {
    method: 'POST', keepalive: true, credentials: 'omit',
    headers: {
      'content-type': 'application/json',
      'openpanel-client-id': clientId,
      'openpanel-sdk-name': 'aura-visit-count',
      'openpanel-sdk-version': '1.0.0',
    },
    body: JSON.stringify(body),
  }).catch(() => {
    // A lost count is acceptable. The count must never block the page.
  });
  return true;
}
