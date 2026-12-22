/**
 * Serie histórica real para el simulador de inflación vs. oro (/calculadora-inflacion-oro).
 *
 * Inflación anual de México: INPC general del INEGI, variación de diciembre contra
 * diciembre del año anterior (la cifra de cierre que publica el INEGI cada enero).
 * - 2011-2025: boletines de prensa del INEGI de enero de cada año.
 * - 2009-2010: informes del Banco de México, que publicaba el INPC hasta 2011.
 * - Las 17 cifras coinciden con las que salen del índice mensual (Banxico, serie SP1).
 * No mezclar con el promedio anual del Banco Mundial: es otra medida y da otros
 * números (2022: 7.9% promedio, 7.82% al cierre; 2023: 5.5% y 4.66%).
 *
 * Cada enero, al publicarse el cierre: agregar el año a las tres series de abajo y
 * subir LAST_CLOSED_YEAR.
 *
 * Precio promedio anual del oro por onza troy, 2009-2025 (también alimenta la tabla y
 * las tarjetas de /precio-del-oro-hoy):
 * - Dólares: promedio de los 12 precios mensuales del Banco Mundial (Pink Sheet).
 * - Pesos: promedio de los 12 meses de ese precio × el tipo de cambio FIX promedio del
 *   mes (Banxico, serie SF43718).
 *
 * Último año oficial cerrado: 2025. El valor "hoy" se alimenta con el precio del
 * oro en vivo (CoinGecko), no con estos datos históricos.
 */

export const LAST_CLOSED_YEAR = 2025;

export const INFLATION_RATE_BY_YEAR: Record<number, number> = {
  2009: 3.57,
  2010: 4.4,
  2011: 3.82,
  2012: 3.57,
  2013: 3.97,
  2014: 4.08,
  2015: 2.13,
  2016: 3.36,
  2017: 6.77,
  2018: 4.83,
  2019: 2.83,
  2020: 3.15,
  2021: 7.36,
  2022: 7.82,
  2023: 4.66,
  2024: 4.21,
  2025: 3.69,
};

export const GOLD_PRICE_MXN_PER_OZ_BY_YEAR: Record<number, number> = {
  2009: 13120,
  2010: 15457,
  2011: 19582,
  2012: 21958,
  2013: 18008,
  2014: 16826,
  2015: 18380,
  2016: 23340,
  2017: 23769,
  2018: 24412,
  2019: 26829,
  2020: 38087,
  2021: 36488,
  2022: 36240,
  2023: 34446,
  2024: 44035,
  2025: 65765,
};

export const GOLD_PRICE_USD_PER_OZ_BY_YEAR: Record<number, number> = {
  2009: 973,
  2010: 1225,
  2011: 1569,
  2012: 1670,
  2013: 1412,
  2014: 1266,
  2015: 1161,
  2016: 1249,
  2017: 1258,
  2018: 1269,
  2019: 1393,
  2020: 1770,
  2021: 1800,
  2022: 1801,
  2023: 1943,
  2024: 2388,
  2025: 3442,
};

export const START_YEARS = Object.keys(GOLD_PRICE_MXN_PER_OZ_BY_YEAR)
  .map(Number)
  .sort((a, b) => a - b);

/** Variación porcentual del precio promedio anual del oro en pesos entre dos años, sin decimales. */
export function goldChangePct(from: number, to: number): number {
  return Math.round((GOLD_PRICE_MXN_PER_OZ_BY_YEAR[to] / GOLD_PRICE_MXN_PER_OZ_BY_YEAR[from] - 1) * 100);
}

/** Factor acumulado de inflación desde el 1/ene del año `from` hasta el cierre de LAST_CLOSED_YEAR. */
export function cumulativeInflationFactor(from: number): number {
  let factor = 1;
  for (let year = from; year <= LAST_CLOSED_YEAR; year++) {
    const rate = INFLATION_RATE_BY_YEAR[year];
    if (rate === undefined) continue;
    factor *= 1 + rate / 100;
  }
  return factor;
}

/** Serie año por año del factor acumulado de inflación desde `from` (para graficar). */
export function inflationFactorSeries(from: number): { year: number; factor: number }[] {
  const series: { year: number; factor: number }[] = [{ year: from, factor: 1 }];
  let factor = 1;
  for (let year = from; year <= LAST_CLOSED_YEAR; year++) {
    const rate = INFLATION_RATE_BY_YEAR[year];
    if (rate === undefined) continue;
    factor *= 1 + rate / 100;
    series.push({ year: year + 1, factor });
  }
  return series;
}
