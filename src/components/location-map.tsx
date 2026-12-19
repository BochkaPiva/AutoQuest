"use client";

import L from "leaflet";
import Supercluster from "supercluster";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Maximize, Minus, Plus } from "lucide-react";
import { atlasLongitude, type Regions, type Point } from "@/lib/location-regions";
import type { LocationRecord } from "@/lib/locations";
import "leaflet/dist/leaflet.css";
import s from "./location-atlas.module.css";

const cities: [number, number, string, number][] = [
  [55.75,37.61,"Москва",1],[59.94,30.31,"Петербург",3],[54.99,73.37,"Омск",2],
  [55.79,49.12,"Казань",4],[56.83,60.6,"Екатеринбург",4],[55.03,82.92,"Новосибирск",4],
  [42.98,47.51,"Махачкала",3],[43.12,131.89,"Владивосток",1],[62.03,129.73,"Якутск",1],
  [52.29,104.28,"Иркутск",2],[69,33.08,"Мурманск",2],[56,92.87,"Красноярск",4],
  [48.48,135,"Хабаровск",4],[47.23,39.7,"Ростов-на-Дону",4],[64.73,177.51,"Анадырь",2],
];

function latLng(point: Point) {
  return L.latLng(point.lat, atlasLongitude(point.lng));
}

function reset(map: L.Map) {
  map.fitBounds([[41,19],[77,191]], { padding:[10,10], animate:false });
}

function pin(label?: number) {
  return L.divIcon({ className:label ? s.cluster : s.pin, html:label ? String(label) : "<i></i>",
    iconSize:[42,42], iconAnchor:[21,21] });
}

export default function LocationMap({ regions, rows, selected, editing, point, picking, onSelect, onPick, region, focus, children }: {
  regions: Regions | null; rows: LocationRecord[]; selected: LocationRecord | undefined;
  focus: number; region: string; editing: boolean; picking: boolean; point: Point | null;
  onSelect: (id: string, preview?: boolean) => void; onPick: (point:Point) => void; children:ReactNode;
}) {
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<L.Map | null>(null);
  const [tileError, setTileError] = useState(false);
  const [popup] = useState(() => document.createElement("div"));
  const select = useEffectEvent(onSelect);
  const pick = useEffectEvent((latlng:L.LatLng) => {
    if (picking) onPick({lat:+latlng.lat.toFixed(6), lng:+latlng.wrap().lng.toFixed(6)});
    else if (!editing) onSelect("");
  });
  const index = useMemo(() => new Supercluster<{id:string;title:string}>({ radius:48, maxZoom:18 })
    .load(rows.map(({id,title,lat,lng}) => ({type:"Feature", properties:{id,title},
      geometry:{type:"Point",coordinates:[lng,lat]}}))), [rows]);

  useEffect(() => {
    const node = element.current!;
    const map = L.map(node, {zoomControl:false, minZoom:1, maxZoom:19, zoomSnap:0.25,
      maxBounds:[[-85,-140],[85,220]], maxBoundsViscosity:1, attributionControl:false });
    instance.current = map;
    reset(map);
    L.control.attribution({prefix:false}).addTo(map);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      minZoom:6, maxZoom:19, referrerPolicy:"strict-origin-when-cross-origin",
      attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map);
    let failed = false;
    tiles.on("loading", () => { failed = false; });
    tiles.on("tileerror", () => { failed = true; });
    tiles.on("load", () => setTileError(failed));
    const retry = () => tiles.redraw();
    window.addEventListener("online", retry);
    const labels = L.layerGroup().addTo(map);
    function drawLabels() {
      labels.clearLayers();
      const zoom = Math.round(map.getZoom());
      if (zoom >= 6) return;
      setTileError(false);
      for (const [lat,lng,name,min] of cities) if (zoom >= min && (map.getZoom() >= 2 || min===1)) {
        L.marker([lat,lng], {interactive:false, keyboard:false, zIndexOffset:-500,
          icon:L.divIcon({className:s.label,html:name,iconSize:[0,0]})}).addTo(labels);
      }
    }
    drawLabels();
    map.on("zoomend", drawLabels);
    map.on("click", e => pick(e.latlng));
    const observer = new ResizeObserver(() => {map.invalidateSize(); drawLabels();});
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.removeEventListener("online", retry);
      map.remove();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    if (!regions) return;
    const map = instance.current!;
    const layer = L.geoJSON(regions, {
      coordsToLatLng: ([lng,lat]) => latLng({lat,lng}),
      style: feature => ({className:feature?.properties.name === region ? s.highlight : s.area,
        weight:1, fillOpacity:1, interactive:!picking, bubblingMouseEvents:false}),
      onEachFeature: (feature, item:L.Polygon) => {
        if (picking) return;
        const name = feature.properties.name;
        const label = document.createElement("span");
        label.textContent = name;
        item.bindTooltip(label, {sticky:true, className:s.tooltip});
        item.on("click", () => { select(""); map.fitBounds(item.getBounds(),{maxZoom:9}); });
        if (name === region) map.fitBounds(item.getBounds(), {maxZoom:9});
      },
    });
    function update() {
      if (Math.round(map.getZoom()) < 6) layer.addTo(map);
      else layer.remove();
      map.getContainer().dataset.overview = String(map.getZoom() < 3);
    }
    update();
    map.on("zoomend", update);
    return () => { map.off("zoomend", update); layer.remove(); };
  }, [regions, region, picking]);

  useEffect(() => {
    if (editing) return;
    const map = instance.current!;
    const markers = L.layerGroup().addTo(map);
    let timeout: ReturnType<typeof setTimeout>;
    function redraw() {
      clearTimeout(timeout);
      markers.clearLayers();
      const bounds = map.getBounds().pad(.1);
      const zoom = Math.floor(map.getZoom());
      for (const f of index.getClusters([bounds.getWest(),bounds.getSouth(),bounds.getEast(),bounds.getNorth()],zoom)) {
        const [lng, lat] = f.geometry.coordinates;
        const pos = latLng({lat,lng});
        if (!bounds.contains(pos)) continue;
        const p = f.properties;
        if ("cluster" in p) {
          L.marker(pos,{icon:pin(p.point_count), alt:"Приблизить группу",title:"Точек в группе · "+p.point_count})
            .on("click", () => map.setView(pos, index.getClusterExpansionZoom(p.cluster_id))).addTo(markers);
        } else {
          L.marker(pos,{icon:pin(), title:p.title, alt:p.title, riseOnHover:true})
            .on("click", () => { clearTimeout(timeout); select(p.id); })
            .on("mouseover", () => {
              if (matchMedia("(hover:hover)").matches) timeout = setTimeout(() => select(p.id,true),180);
            })
            .on("mouseout", () => clearTimeout(timeout)).addTo(markers);
        }
      }
    }
    redraw();
    map.on("moveend", redraw);
    return () => { map.off("moveend", redraw); clearTimeout(timeout); markers.remove(); };
  }, [index,editing]);

  const lat = point?.lat, lng = point?.lng;
  useEffect(() => {
    if (!editing || lat === undefined || lng === undefined) return;
    const map = instance.current!;
    const pos = latLng({lat,lng});
    const marker = L.marker(pos,{icon:pin(),interactive:false}).addTo(map);
    map.setView(pos, Math.max(map.getZoom(),16),{animate:false});
    return () => { marker.remove(); };
  }, [editing,lat,lng]);

  const focused = useRef(0);
  useEffect(() => {
    if (!selected || editing) return;
    const map = instance.current!;
    const pos = latLng(selected);
    if (focused.current !== focus || !map.getBounds().contains(pos)) {
      focused.current = focus;
      map.setView(pos, 16, {animate:false});
    }
    const card = L.popup({className:s.card, closeButton:false, closeOnClick:false, autoClose:false,
      closeOnEscapeKey:false, autoPanPadding:[12,12], minWidth:180, maxWidth:330, offset:[0,-10]})
      .setLatLng(pos).setContent(popup).addTo(map);
    const observer = new ResizeObserver(() => card.update());
    observer.observe(popup);
    return () => {
      observer.disconnect();
      // Leaflet keeps a fading shell for 200 ms. The portal has already moved.
      card.remove();
      card.getElement()?.remove();
    };
  }, [selected, editing, popup, focus]);

  return <>
    <div className={s.canvas} ref={element} aria-label="Интерактивная карта России" data-picking={picking}/>
    {selected && !editing && createPortal(children,popup)}
    <div className={s.zoom}>
      <button aria-label="Вся Россия" onClick={selectReset}><Maximize/></button>
      <button aria-label="Приблизить" onClick={() => instance.current?.zoomIn()}><Plus/></button>
      <button aria-label="Отдалить" onClick={() => instance.current?.zoomOut()}><Minus/></button>
    </div>
    {tileError && <small className={s.tiles}>Часть карты не загрузилась. Проверьте сеть.</small>}
  </>;

  function selectReset() {
    onSelect("");
    reset(instance.current!);
  }
}
