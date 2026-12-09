// Pruebas del conteo anónimo de visitas (src/lib/openpanel/visit-count.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sendVisitCount, visitCountRequest, VISIT_EVENT } from "../src/lib/openpanel/visit-count.js";

function fakeBrowser({ protocol = "https:", hostname = "auragold.io", pathname = "/", search = "", fail = false } = {}) {
  const calls = [];
  return {
    calls,
    location: { protocol, hostname, pathname, search },
    fetch(url, init) {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return fail ? Promise.reject(new Error("offline")) : Promise.resolve({ ok: true });
    },
  };
}

const send = (browser, { referrer = "", enabled = true, clientId = "cliente-de-prueba" } = {}) =>
  sendVisitCount({ clientId, enabled, browser, documentRef: { referrer } });

test("cuenta la visita sin consentimiento y sin identificadores", () => {
  const browser = fakeBrowser({ pathname: "/invertir-en-oro-mexico" });
  assert.equal(send(browser), true);
  assert.equal(browser.calls.length, 1);
  const { url, init, body } = browser.calls[0];
  assert.equal(url, "https://openpanel-api.1930.dev/track");
  assert.equal(init.credentials, "omit");
  assert.equal(body.payload.name, VISIT_EVENT);
  assert.equal(body.payload.profileId, undefined);
  assert.deepEqual(body.payload.properties, {
    source_type: "direct", environment: "production", __referrer: "", __path: "/invertir-en-oro-mexico",
  });
});

test("guarda la campaña validada y nunca el gclid", () => {
  const { payload } = visitCountRequest({
    pathname: "/", search: "?utm_source=meta&utm_medium=paid_social&utm_campaign=compradores&gclid=abc123",
  });
  assert.equal(payload.properties.utm_source, "meta");
  assert.equal(payload.properties.utm_campaign, "compradores");
  assert.equal(payload.properties.source_type, "tagged");
  assert.equal(payload.properties.gclid, undefined);
});

test("del sitio de origen guarda solo el dominio", () => {
  const { payload } = visitCountRequest({ pathname: "/", referrer: "https://l.instagram.com/?u=https%3A%2F%2Fauragold.io&e=xyz" });
  assert.equal(payload.properties.referrer_host, "l.instagram.com");
  assert.equal(payload.properties.utm_medium, "referral");
  assert.ok(!JSON.stringify(payload).includes("e=xyz"));
});

test("una ruta que no es pública no se envía", () => {
  const { payload } = visitCountRequest({ pathname: "/usuario/1234567890" });
  assert.equal(payload.properties.__path, undefined);
});

test("no cuenta fuera de producción ni fuera de auragold.io", () => {
  for (const browser of [fakeBrowser({ protocol: "http:" }), fakeBrowser({ hostname: "web-auragold.vercel.app" })]) {
    assert.equal(send(browser), false);
    assert.equal(browser.calls.length, 0);
  }
  const browser = fakeBrowser();
  assert.equal(send(browser, { enabled: false }), false);
  assert.equal(send(browser, { clientId: "" }), false);
  assert.equal(browser.calls.length, 0);
});

test("una caída de la API no rompe la página", async () => {
  const browser = fakeBrowser({ fail: true });
  assert.equal(send(browser), true);
  await new Promise((resolve) => setImmediate(resolve));
});
