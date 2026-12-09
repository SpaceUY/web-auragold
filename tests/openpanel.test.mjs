// Pruebas de WEB-012A sobre el módulo del Anexo B (src/lib/openpanel/openpanel.js),
// con un navegador y un SDK simulados. Cubren lo que pide el PDF: rechazo, permiso,
// revocación durante la carga y caída de la API. Las pruebas simuladas no alcanzan
// para decir que funciona en producción: eso se verifica en el panel de OpenPanel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAuraAnalytics } from "../src/lib/openpanel/openpanel.js";

const CLIENT_ID = "cliente-de-prueba";

function fakeBrowser({ protocol = "https:", hostname = "auragold.io", pathname = "/", search = "", hash = "" } = {}) {
  return {
    location: {
      protocol, hostname, pathname, search, hash,
      reloads: 0,
      reload() { this.reloads += 1; },
    },
  };
}

// SDK simulado: guarda lo que pasa el filtro del módulo, como haría el SDK real.
function fakeSdk() {
  const instances = [];
  class OpenPanel {
    constructor(options) {
      this.options = options;
      this.queue = [];
      this.sent = [];
      this.global = {};
      instances.push(this);
      if (options.trackScreenViews) this.screenView("/");
    }
    setGlobalProperties(properties) {
      this.global = { ...this.global, ...properties };
    }
    send(request) {
      this.queue.push(request);
      if (this.options.filter(request)) this.sent.push(request);
    }
    screenView(path, properties) {
      this.send({ type: "track", payload: { name: "screen_view", properties: { ...properties, __path: path, __referrer: "https://www.google.com/" } } });
    }
    track(name, properties) {
      this.send({ type: "track", payload: { name, properties } });
    }
  }
  return { instances, loadSdk: async () => ({ OpenPanel }) };
}

function setup({ browser = fakeBrowser(), sdk = fakeSdk(), enabled = true, clientId = CLIENT_ID, getContext, replayReady } = {}) {
  const analytics = createAuraAnalytics({ clientId, enabled, replayReady, loadSdk: sdk.loadSdk, browser, getContext });
  return { analytics, sdk, browser };
}

test("todos los visitantes: sin consentimiento de analítica igual se carga el SDK, una sola vez", async () => {
  const { analytics, sdk } = setup();
  await analytics.setConsent({ analytics: false, replay: false });
  await analytics.setConsent({ analytics: false, replay: false });
  assert.equal(sdk.instances.length, 1);
  const [op] = sdk.instances;
  assert.equal(op.options.apiUrl, "https://openpanel-api.1930.dev");
  assert.equal(op.options.clientId, CLIENT_ID);
  assert.equal(op.options.sessionReplay.enabled, false, "sin consentimiento de grabación");
});

test("recolección completa: vistas, links externos y atributos, con el referente completo", async () => {
  const { analytics, sdk } = setup();
  await analytics.setConsent({ analytics: false, replay: false });
  const [op] = sdk.instances;
  assert.equal(op.options.trackScreenViews, true);
  assert.equal(op.options.trackOutgoingLinks, true);
  assert.equal(op.options.trackAttributes, true);
  assert.equal(op.options.trackHashChanges, true);
  assert.equal(op.sent.length, 1);
  assert.equal(op.sent[0].payload.name, "screen_view");
  assert.equal(op.sent[0].payload.properties.__referrer, "https://www.google.com/", "el referente no se borra");
});

test("contexto: la campaña de WEB-002 va como propiedad global", async () => {
  const { analytics, sdk } = setup({ getContext: () => ({ environment: "production", utm_source: "google", nested: { a: 1 } }) });
  await analytics.setConsent({ analytics: false, replay: false });
  const [op] = sdk.instances;
  assert.deepEqual(op.global, { environment: "production", utm_source: "google" });
});

test("eventos: se manda cualquier evento con sus propiedades escalares", async () => {
  const { analytics, sdk } = setup({ getContext: () => ({ environment: "production" }) });
  await analytics.setConsent({ analytics: false, replay: false });
  const [op] = sdk.instances;
  analytics.track("click_download", { cta_id: "download-header", ok: true, count: 2, nested: { a: 1 }, long: "x".repeat(501), lines: "a\nb" });
  analytics.track("evento_nuevo", { cta_id: "x" });
  const click = op.sent.find((request) => request.payload.name === "click_download").payload.properties;
  assert.deepEqual(click, { environment: "production", cta_id: "download-header", ok: true, count: 2 });
  assert.equal(op.sent.some((request) => request.payload.name === "evento_nuevo"), true);
});

test("caída de la API: si el import falla, no rompe y queda inactivo", async () => {
  const brokenSdk = { instances: [], loadSdk: async () => { throw new Error("API caída"); } };
  const { analytics } = setup({ sdk: brokenSdk });
  await assert.doesNotReject(analytics.setConsent({ analytics: true, replay: false }));
  assert.equal(analytics.track("click_download", { cta_id: "x" }), undefined);
});

test("grabación: aceptarla o revocarla en una página grabable recarga la página", async () => {
  const { analytics, sdk, browser } = setup({ replayReady: true });
  await analytics.setConsent({ analytics: false, replay: false });
  await analytics.setConsent({ analytics: true, replay: true });
  assert.equal(browser.location.reloads, 1);
  assert.equal(sdk.instances[0].queue.length, 0);
});

test("grabación: cambiarla fuera de una página grabable no recarga", async () => {
  const { analytics, browser } = setup({ replayReady: true, browser: fakeBrowser({ pathname: "/blog/oro-vs-cetes" }) });
  await analytics.setConsent({ analytics: false, replay: false });
  await analytics.setConsent({ analytics: true, replay: true });
  assert.equal(browser.location.reloads, 0);
});

test("entorno: no se activa fuera de https, fuera de los dominios de Aura, sin Client ID o fuera de producción", async () => {
  for (const options of [
    { browser: fakeBrowser({ protocol: "http:" }) },
    { browser: fakeBrowser({ hostname: "localhost" }) },
    { browser: fakeBrowser({ hostname: "auragold-preview.vercel.app" }) },
    { clientId: "" },
    { enabled: false },
  ]) {
    const { analytics, sdk } = setup(options);
    await analytics.setConsent({ analytics: true, replay: false });
    assert.equal(sdk.instances.length, 0, JSON.stringify(options));
  }
});

// WEB-012B: el replay sigue apagado en producción (replayReady=false). Estas pruebas
// lo encienden en el módulo para comprobar qué visitas graba y qué URLs manda.
async function replaySession(location) {
  const { analytics, sdk } = setup({ browser: fakeBrowser(location), replayReady: true });
  await analytics.setConsent({ analytics: true, replay: true });
  return sdk.instances[0];
}

function sendReplayChunk(op, events) {
  op.send({ type: "replay", payload: { chunk_index: 0, payload: typeof events === "string" ? events : JSON.stringify(events) } });
  return op.sent.filter((request) => request.type === "replay");
}

test("replay: graba visitas con UTM válidos y gclid en las páginas permitidas", async () => {
  for (const search of ["", "?utm_source=google&utm_medium=cpc&utm_campaign=qa", "?utm_campaign=qa&gclid=QA_LOCAL_ONLY",
    "?utm_source=google&utm_medium=cpc&utm_campaign=qa&utm_term=oro%20fraccionado&gad_source=1&gad_campaignid=24359411270&gclid=QA_LOCAL_ONLY",
    "?gad_source=1&gbraid=0AAAAA_QA-local"]) {
    const op = await replaySession({ pathname: "/invertir-en-oro-mexico", search });
    assert.equal(op.options.sessionReplay.enabled, true, search);
  }
});

test("replay: graba /cochinitos y sus bases, con un código de invitación válido en ?ref", async () => {
  for (const location of [
    { pathname: "/cochinitos", search: "" },
    { pathname: "/cochinitos", search: "?ref=T4DWH58N&utm_source=x&utm_medium=social&utm_campaign=lanzamiento&utm_content=lanzamiento" },
    { pathname: "/cochinitos/", search: "?ref=QA_CODE-1" },
    { pathname: "/cochinitos/bases", search: "" },
  ]) {
    const op = await replaySession(location);
    assert.equal(op.options.sessionReplay.enabled, true, JSON.stringify(location));
  }
});

test("replay: no graba /cochinitos con un ?ref mal formado", async () => {
  for (const search of ["?ref=", "?ref=ab", "?ref=persona%40example.org", "?ref=codigo%20con%20espacios"]) {
    const op = await replaySession({ pathname: "/cochinitos", search });
    assert.equal(op.options.sessionReplay.enabled, false, search);
  }
});

test("funnel de /cochinitos: toques, explosión y salida a la webapp con sus campos", async () => {
  const { analytics, sdk } = setup({ browser: fakeBrowser({ pathname: "/cochinitos" }) });
  await analytics.setConsent({ analytics: true, replay: false });
  const [op] = sdk.instances;
  analytics.track("cochinito_tap", { tap_count: 1, invite_type: "launch", landing_path: "/cochinitos" });
  analytics.track("cochinito_break", { tap_count: 3, invite_type: "referral", landing_path: "/cochinitos", ref: "T4DWH58N" });
  analytics.track("click_open_web", { cta_id: "cochinito-explosion", cta_position: "hero", destination: "web_app", invite_type: "launch" });
  const byName = (name) => op.sent.find((request) => request.payload.name === name)?.payload.properties;
  assert.equal(byName("cochinito_tap").tap_count, 1);
  assert.equal(byName("cochinito_tap").invite_type, "launch");
  assert.equal(byName("cochinito_break").invite_type, "referral");
  assert.equal(byName("cochinito_break").ref, "T4DWH58N", "el código de invitación se manda");
  assert.equal(byName("click_open_web").cta_id, "cochinito-explosion");
});

test("replay: enmascara los inputs y graba el texto de la página", async () => {
  const op = await replaySession({});
  assert.equal(op.options.sessionReplay.maskAllInputs, true);
  assert.equal(op.options.sessionReplay.maskAllText, false);
  assert.match(op.options.sessionReplay.blockSelector, /form/);
});

test("replay: no graba con otros parámetros, valores rechazados, hash o páginas fuera de la lista", async () => {
  for (const location of [
    { search: "?utm_campaign=qa&token=secreto" },
    { search: "?utm_campaign=persona%40example.org" },
    { search: "?utm_term=5512345678" },
    { search: "?utm_campaign=" },
    { search: "?utm_campaign=qa&gad_source=persona%40example.org" },
    { search: "?utm_campaign=qa&gad_campaignid=abc" },
    { search: "?utm_campaign=qa", hash: "#faq" },
    { pathname: "/blog/oro-vs-cetes", search: "?utm_campaign=qa" },
    { pathname: "/", search: "?ref=T4DWH58N&token=secreto" },
  ]) {
    const op = await replaySession(location);
    assert.equal(op.options.sessionReplay.enabled, false, JSON.stringify(location));
  }
});

test("replay: los fragmentos no llevan query ni hash de ninguna URL", async () => {
  const op = await replaySession({ search: "?utm_campaign=qa&gclid=QA_LOCAL_ONLY" });
  const [sent] = sendReplayChunk(op, [
    { type: 4, data: { href: "https://auragold.io/?utm_campaign=qa&gclid=QA_LOCAL_ONLY", width: 390, height: 844 } },
    { type: 3, data: { source: 0, attributes: [{ id: 7, attributes: {
      href: "https://play.google.com/store/apps/details?id=com.space.aura&referrer=gclid%3DQA_LOCAL_ONLY",
      class: "cta",
    } }] } },
  ]);
  const events = JSON.parse(sent.payload.payload);
  assert.equal(events[0].data.href, "https://auragold.io/");
  assert.equal(events[0].data.width, 390);
  assert.equal(events[1].data.attributes[0].attributes.href, "https://play.google.com/store/apps/details");
  assert.equal(events[1].data.attributes[0].attributes.class, "cta");
  assert.equal(sent.payload.payload.includes("QA_LOCAL_ONLY"), false);
});

test("replay: un fragmento ilegible se descarta y no se envía", async () => {
  const op = await replaySession({});
  assert.equal(sendReplayChunk(op, "{no es json").length, 0);
});

test("replay: sin consentimiento de grabación no se envían fragmentos", async () => {
  const { analytics, sdk } = setup({ replayReady: true });
  await analytics.setConsent({ analytics: true, replay: false });
  const [op] = sdk.instances;
  assert.equal(op.options.sessionReplay.enabled, false);
  assert.equal(sendReplayChunk(op, [{ type: 4, data: { href: "https://auragold.io/" } }]).length, 0);
});
