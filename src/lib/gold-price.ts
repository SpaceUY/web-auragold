// Precio del gramo de oro para el HTML estático de /precio-del-oro-hoy.
//
// El widget de la página consulta CoinGecko desde el navegador, pero eso solo corre con JavaScript:
// ni los LLM ni la primera pasada de indexación lo ven. Para que la respuesta de la FAQ ("¿cuánto
// vale un gramo de oro hoy?") esté en el HTML, el precio se consulta una vez al construir el sitio,
// con la misma fuente que el widget (Tether Gold, XAUT, que equivale a una onza troy).
//
// El valor queda fijo hasta el próximo deploy, por eso la respuesta lleva fecha y hora de la
// cotización (la que da CoinGecko, no la del build) y habla en pasado. Si la consulta falla, la
// página no se cae: devuelve null y la FAQ usa una respuesta sin cifra.
export const GRAMS_PER_TROY_OUNCE = 31.1034768;

const COINGECKO_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=tether-gold&vs_currencies=mxn&include_last_updated_at=true";

export interface GoldGramPrice {
  mxnPerGram: number;
  quotedAt: Date;
}

let cached: Promise<GoldGramPrice | null> | undefined;

export function getGoldGramPrice(): Promise<GoldGramPrice | null> {
  cached ??= fetchGoldGramPrice();
  return cached;
}

async function fetchGoldGramPrice(): Promise<GoldGramPrice | null> {
  try {
    const response = await fetch(COINGECKO_URL, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const entry = (body as { "tether-gold"?: { mxn?: unknown; last_updated_at?: unknown } })["tether-gold"];
    const mxnPerOunce = entry?.mxn;
    const lastUpdatedAt = entry?.last_updated_at;
    if (typeof mxnPerOunce !== "number" || !Number.isFinite(mxnPerOunce) || mxnPerOunce <= 0) return null;
    if (typeof lastUpdatedAt !== "number" || !Number.isFinite(lastUpdatedAt)) return null;
    return { mxnPerGram: mxnPerOunce / GRAMS_PER_TROY_OUNCE, quotedAt: new Date(lastUpdatedAt * 1000) };
  } catch {
    return null;
  }
}
