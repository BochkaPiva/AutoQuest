"use client";

import L from "leaflet";
import Supercluster from "supercluster";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { zoomCamera } from "./atlas-camera";
import type { AtlasCity } from "@/lib/atlas-cities";
import { Globe2, Minus, Plus, LocateFixed } from "lucide-react";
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

// Keep labels legible without fetching tiles for every scale of the country view.
function cityLabels(map:L.Map, places:AtlasCity[], go:(point:L.LatLng)=>void) {
  const size=map.getSize();
  const taken: L.Bounds[]=[];
  const labels=L.layerGroup();
  const zoom=map.getZoom();
  const direct = cities.filter(c=>c[3] <= zoom).map(([lat,lng,name])=>
    places.find(city=>city.name===name) ?? {name,lat,lng});
  const candidates = [...direct,...places.slice(0,zoom<2 ? 0 : zoom<3 ? 15 : zoom<4 ? 55 : zoom<5 ? 200 : undefined)];
  const bounds = map.getBounds().pad(.1);
  for (const city of candidates) {
    const pos=latLng(city);
    if (!bounds.contains(pos)) continue;
    const {x,y}=map.latLngToContainerPoint(pos);
    const width=city.name.length*7+18;
    const left=x+width>size.x-74;
    const start=left ? x-width : x;
    const box=L.bounds([start-8,y-15],[start+width+8,y+15]);
    if (taken.some(b=>b.intersects(box))) continue;
    taken.push(box);
    const name=document.createElement("span");
    name.textContent=city.name;
    const marker=L.marker(pos,{keyboard:true, title:"Приблизить · "+city.name, zIndexOffset:-500,
      icon:L.divIcon({className:s.label,html:name,iconAnchor:[left?width-5:5,14],iconSize:[width,28]})})
      .on("click",()=>go(pos)).addTo(labels);
    if (left) marker.on("add",()=>{
      const el=marker.getElement();
      if (el) el.dataset.side="left";
    });
  }
  return labels;
}

function latLng(point: Point) {
  return L.latLng(point.lat, atlasLongitude(point.lng));
}


function pin(label?: number) {
  return L.divIcon({ className:label ? s.cluster : s.pin, html:label ? String(label) : "<i></i>",
    iconSize:[42,42], iconAnchor:[21,21] });
}

export default function LocationMap({ regions, rows, selected, editing, point, picking, onSelect, onPick, region, focus, destination, places, children }: {
  places:AtlasCity[]; destination:AtlasCity|null; regions: Regions | null; rows: LocationRecord[]; selected: LocationRecord | undefined;
  focus: number; region: string; editing: boolean; picking: boolean; point: Point | null;
  onSelect: (id: string, preview?: boolean) => void; onPick: (point:Point) => void; children:ReactNode;
}) {
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<L.Map | null>(null);
  const camera = useRef<ReturnType<typeof zoomCamera>|null>(null);
  const position = useRef<HTMLOutputElement>(null);
  const areaName = useRef<HTMLElement>(null);
  const [pending,setPending] = useState(false);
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
    const map = L.map(node, {zoomControl:false, minZoom:1, maxZoom:19, zoomSnap:0, scrollWheelZoom:false,
      zoomAnimation:false, bounceAtZoomLimits:false, attributionControl:false});
    instance.current = map;
    const nav = zoomCamera(map);
    camera.current = nav;
    nav.home(false);
    L.control.attribution({prefix:false}).addTo(map);
    L.control.scale({imperial:false,maxWidth:92}).addTo(map);
    let delay: ReturnType<typeof setTimeout>;
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      minZoom:5, maxZoom:19, updateWhenIdle:true, updateWhenZooming:false,
      referrerPolicy:"strict-origin-when-cross-origin",
      attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map);
    let failed = false;
    tiles.on("loading", () => {
      failed = false;
      clearTimeout(delay);
      delay=setTimeout(()=>{
        if (map.getZoom()>=5 && tiles.isLoading()) {
          node.dataset.loaded = "false";
          setPending(true);
        }
      },420);
    });
    tiles.on("tileerror", () => { failed = true; });
    tiles.on("load", () => {
      clearTimeout(delay);
      setPending(false);
      setTileError(failed && map.getZoom() >= 5);
      node.dataset.loaded = String(!failed && map.getZoom() >= 5);
    });
    function updateView() {
      const zoom = map.getZoom();
      node.dataset.zoom = zoom.toFixed(2);
      node.dataset.overview = String(zoom<3);
      node.dataset.streets = String(zoom>=5.6);
      if (zoom<4.5) node.dataset.loaded = "false";
      const pane = map.getPane("tilePane")!;
      pane.style.opacity = String(Math.max(0, Math.min(1,(zoom-4.5)/1.2)));
      if (position.current) {
        const pos = map.containerPointToLatLng(map.getSize().divideBy(2).add([nav.inset()/2,0])).wrap();
        position.current.value = pos.lat.toFixed(4)+"°   "+pos.lng.toFixed(4)+"°";
      }
    }
    function clearHover() {
      if (areaName.current) areaName.current.textContent = "";
      node.dataset.moving = "true";
    }
    map.on("movestart", clearHover);
    map.on("moveend", () => {
      node.dataset.moving="false";
      const {lat,lng}=map.getCenter();
      if (lng < -140.5 || lng > 220.5 || Math.abs(lat)>85.1) {
        map.panTo([Math.max(-85,Math.min(85,lat)),Math.max(-140,Math.min(220,lng))],{animate:false});
      }
      if (map.getZoom()<4.5) {setTileError(false);setPending(false);}
    });
    map.on("move", updateView);
    updateView();
    const retry = () => tiles.redraw();
    window.addEventListener("online", retry);
    map.on("click", e => pick(e.latlng));
    const observer = new ResizeObserver(() => {map.invalidateSize(); updateView();});
    observer.observe(node);
    return () => {
      clearTimeout(delay);
      nav.destroy();
      observer.disconnect();
      window.removeEventListener("online", retry);
      map.remove();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    const map=instance.current!;
    let labels:L.LayerGroup|undefined;
    function drawLabels() {
      labels?.remove();
      labels=cityLabels(map,places,pos=>{select("");camera.current?.go(pos,12);}).addTo(map);
    }
    drawLabels();
    map.on("moveend",drawLabels);
    return ()=>{map.off("moveend",drawLabels);labels?.remove();};
  },[places]);

  useEffect(() => {
    if (!regions) return;
    const map = instance.current!;
    // The local land layer remains under individual street tiles, including while requests are in flight.
    const layer = L.geoJSON(regions, {
      coordsToLatLng: ([lng,lat]) => latLng({lat,lng}),
      style: feature => ({className:feature?.properties.name === region ? s.highlight : s.area,
        weight:.85, fillOpacity:1, interactive:!picking, bubblingMouseEvents:false}),
      onEachFeature: (feature, item:L.Polygon) => {
        const name = feature.properties.name;
        item.options.noClip = true;
        item.options.smoothFactor = .45;
        if (picking) return;
        item.on("mouseover", () => { if (areaName.current) areaName.current.textContent=name; });
        item.on("mouseout", () => { if (areaName.current) areaName.current.textContent=""; });
        item.on("click", () => { select(""); camera.current?.fit(item.getBounds()); });
      },
    }).addTo(map);
    return () => { layer.remove(); };
  }, [regions, region, picking]);

  const lastRegion = useRef("");
  useEffect(() => {
    if (!regions || lastRegion.current===region) return;
    lastRegion.current=region;
    const feature=regions.features.find(f=>f.properties.name===region);
    if (feature) camera.current?.fit(L.geoJSON(feature,{coordsToLatLng:([lng,lat])=>latLng({lat,lng})}).getBounds());
  },[region,regions]);

  useEffect(()=>{
    if (destination) camera.current?.go(latLng(destination),12);
  },[destination]);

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
            .on("click", () => camera.current?.go(pos, index.getClusterExpansionZoom(p.cluster_id))).addTo(markers);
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
    camera.current?.go(pos,Math.max(map.getZoom(),16),false);
    return () => { marker.remove(); };
  }, [editing,lat,lng]);

  const focused = useRef(0);
  useEffect(() => {
    if (!selected || editing) return;
    const map = instance.current!;
    const pos = latLng(selected);
    if (focused.current !== focus || !map.getBounds().contains(pos)) {
      focused.current = focus;
      camera.current?.go(pos,16,false);
    }
    const card = L.popup({className:s.card, closeButton:false, closeOnClick:false, autoClose:false,
      closeOnEscapeKey:false, autoPanPaddingTopLeft:[(camera.current?.inset()??0)+12,74], autoPanPaddingBottomRight:[12,20], minWidth:180, maxWidth:330, offset:[0,-10]})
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
      <button title="Вся Россия" aria-label="Вся Россия" onClick={selectReset}><Globe2/></button>
      <button title="Приблизить" aria-label="Приблизить" onClick={() => camera.current?.step(1.5)}><Plus/></button>
      <button title="Отдалить" aria-label="Отдалить" onClick={() => camera.current?.step(-1.5)}><Minus/></button>
    </div>
    <div className={s.readout} aria-hidden="true"><LocateFixed/><strong ref={areaName}/><output ref={position}/></div>
    {pending && !tileError && <small className={s.progress} role="status">Загружаем улицы…</small>}
    {tileError && <small className={s.tiles}>Часть карты не загрузилась. Проверьте сеть.</small>}
  </>;

  function selectReset() {
    onSelect("");
    camera.current?.home();
  }
}
