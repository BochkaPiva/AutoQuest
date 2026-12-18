import type { FeatureCollection, Polygon, MultiPolygon, Position } from "geojson";

export type Regions = FeatureCollection<Polygon | MultiPolygon, { name: string }>;
export type Point = { lat: number; lng: number };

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
