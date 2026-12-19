import type { FeatureCollection, Polygon, MultiPolygon, Position } from "geojson";

export type Regions = FeatureCollection<Polygon | MultiPolygon, { name: string }>;
export type Point = { lat: number; lng: number };

// Only public outlines and city names/centres can use the backup. The catalogue stays on the session host.
export async function fetchRegions(signal: AbortSignal, backup?: string): Promise<Regions> {
  const load = async (path: string, timeout: number) => {
    const response = await fetch(path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    });
    if (!response.ok) throw new Error("regions unavailable");
    const data: Regions = await response.json();
    if (data.type !== "FeatureCollection" || !Array.isArray(data.features) || !data.features.length ||
      data.features.some(f => typeof f.properties?.name !== "string" ||
        !["Polygon", "MultiPolygon"].includes(f.geometry?.type) || !Array.isArray(f.geometry?.coordinates))) {
      throw new Error("invalid regions");
    }
    return data;
  };
  try {
    return await load("/regions.json", backup ? 4500 : 12000);
  } catch (error) {
    if (!backup || signal.aborted) throw error;
    return load(backup + "/regions.json", 12000);
  }
}

// Show both shores of the antimeridian in the same world copy.
export function atlasLongitude(lng: number) {
  return lng < -140 ? lng + 360 : lng;
}

function inside(ring: Position[], point: Point) {
  const x = atlasLongitude(point.lng);
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a,b] = ring[i], [c,d] = ring[j];
    if ((b > point.lat) !== (d > point.lat) &&
        x < (atlasLongitude(c) - atlasLongitude(a)) * (point.lat - b) / (d - b) + atlasLongitude(a)) hit = !hit;
  }
  return hit;
}

export function suggestRegion(regions: Regions | null, point: Point) {
  return regions?.features.find(({ geometry }) => {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(([outer, ...holes]) => inside(outer, point) && !holes.some(h => inside(h, point)));
  })?.properties.name ?? "";
}
