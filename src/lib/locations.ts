export type LocationInput = {
  city: string;
  region: string;
  title: string;
  address: string;
  lat: number;
  lng: number;
  url: string;
  size: "small" | "medium" | "large";
  floors: number | null;
  bunker: boolean;
  description: string;
};

export type LocationRecord = LocationInput & {
  id: string;
  revision: number;
  updatedAt: string;
};

export type LocationCity = { slug: string; name: string; canManage: boolean };
export type LocationCatalog = { cities: LocationCity[]; locations: LocationRecord[] };
