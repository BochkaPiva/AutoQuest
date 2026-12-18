type Coordinates = { lat: number; lng: number; precision: "point" | "center" };

function coordinates(lat: number, lng: number, precision: Coordinates["precision"]): Coordinates | null {
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng, precision } : null;
}

// GPS and search text are latitude first. Never infer the order from the numbers.
function gps(text: string) {
  const pair = /^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/.exec(text)
    ?? /^([+-]?\d+(?:[.,]\d+)?)(?:\s*;\s*|\s+)([+-]?\d+(?:[.,]\d+)?)$/.exec(text);
  return pair ? coordinates(Number(pair[1].replace(",", ".")), Number(pair[2].replace(",", ".")), "point") : null;
}

// Both map providers encode markers and viewports longitude first.
function mapPair(value: string, precision: Coordinates["precision"]) {
  const pair = /^([+-]?\d+(?:\.\d+)?),\s*([+-]?\d+(?:\.\d+)?)$/.exec(value);
  return pair ? coordinates(Number(pair[2]), Number(pair[1]), precision) : null;
}

function twoGis(url: URL) {
  const path = decodeURIComponent(url.pathname);
  if (path.includes("/directions/")) return null;
  const markers = [...path.matchAll(/\/(?:geo|firm)\/(?:\d+\/)?([^/]*,[^/]*)/g)];
  if (markers.length > 1) return null;
  if (markers.length) return mapPair(markers[0][1], "point");

  // An object ID alone doesn't locate a marker. m can be offset by panning.
  const views = url.searchParams.getAll("m");
  if (views.length !== 1) return null;
  return mapPair(views[0].replace(/\/\d+(?:\.\d+)?(?:\/-?\d+(?:\.\d+)?)*$/, ""), "center");
}

function yandex(url: URL) {
  if (!/^\/(?:maps|navi)(?:\/|$)/.test(url.pathname) || url.pathname.startsWith("/maps/-/")) return null;
  const params = url.searchParams;
  if (params.has("rtext")) return null;
  const markers = [
    ...params.getAll("whatshere[point]"),
    ...params.getAll("pt").map((value) => value.replace(/,[a-z][a-z0-9]*$/i, "")),
  ];
  if (markers.length > 1) return null;
  if (markers.length) return mapPair(markers[0], "point");
  const texts = params.getAll("text");
  if (texts.length > 1) return null;
  const point = texts.length ? gps(texts[0].trim()) : null;
  if (point) return point;
  const views = params.getAll("ll");
  return views.length === 1 ? mapPair(views[0], "center") : null;
}

/** Local parsing only. Short links and ID-only URLs need a manual pin. */
export function parseLocationCoordinates(input: string): Coordinates | null {
  const text = input.trim();
  if (!text || text.length > 2000) return null;
  if (!/^https:\/\//i.test(text)) return gps(text);
  if (/[\s\\]/u.test(text) || !/^https:\/\/[a-z0-9.-]+(?:[/?#]|$)/i.test(text)) return null;
  try {
    const url = new URL(text);
    if (url.host === "2gis.ru" || url.host === "2gis.com") return twoGis(url);
    if (["yandex.ru", "yandex.com", "yandex.kz", "ya.ru"].includes(url.host)) return yandex(url);
  } catch {
    return null;
  }
  return null;
}

export function locationMapUrl(lat: number, lng: number): string {
  // Keep tiny decimal degrees in fixed-point notation, as required by the URL scheme.
  const decimal = (n: number) => n.toFixed(8).replace(/\.?0+$/, "");
  return `https://2gis.ru/geo/${decimal(lng)},${decimal(lat)}`;
}
