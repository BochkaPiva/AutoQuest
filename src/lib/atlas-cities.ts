export type AtlasCity = { name: string; region: string; lat: number; lng: number };

export async function fetchAtlasCities(signal: AbortSignal, backup?: string): Promise<AtlasCity[]> {
  const load = async (origin: string, timeout: number) => {
    const response = await fetch(origin + "/atlas-cities.json", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    });
    if (!response.ok) throw new Error("atlas cities unavailable");
    const { regions, cities } = await response.json();
    if (!Array.isArray(regions) || !Array.isArray(cities) || !cities.length) {
      throw new Error("invalid atlas cities");
    }
    return cities.map(row => {
      if (!Array.isArray(row)) throw new Error("invalid atlas city");
      const [name, index, lat, lng] = row;
      const region = regions[index];
      if (typeof name !== "string" || !name.trim() || !Number.isInteger(index) ||
          typeof region !== "string" || !region.trim() ||
          !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
        throw new Error("invalid atlas city");
      }
      return { name, region, lat, lng };
    });
  };
  try {
    return await load("", backup ? 4500 : 12000);
  } catch (error) {
    if (!backup || signal.aborted) throw error;
    return load(backup, 12000);
  }
}

function normalize(value: string) {
  return value.toLowerCase().replace(/ё/g, "е").replace(/[\s.‐‑–—-]+/g, "");
}

const aliases = new Map([
  ["мск", "москва"],
  ["спб", "санктпетербург"],
  ["спетербург", "санктпетербург"],
  ["питер", "санктпетербург"],
]);

export function findAtlasCities(cities: AtlasCity[], query: string, limit = 5): AtlasCity[] {
  const key = normalize(query.trim().replace(/^(?:г\.|город\s+)/i, ""));
  if (!key || limit <= 0) return [];
  const term = aliases.get(key) ?? key;
  // Keep the catalogue's population order within each group, including namesakes.
  const exact: AtlasCity[] = [], prefix: AtlasCity[] = [], part: AtlasCity[] = [];
  for (const city of cities) {
    const name = normalize(city.name);
    if (name === term) exact.push(city);
    else if (name.startsWith(term)) prefix.push(city);
    else if (name.includes(term)) part.push(city);
  }
  return [...exact, ...prefix, ...part].slice(0, limit);
}
