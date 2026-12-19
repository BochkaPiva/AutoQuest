"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { findAtlasCities, fetchAtlasCities, type AtlasCity } from "@/lib/atlas-cities";
import { productionOrigin, recoveryHosts } from "@/lib/config";
import { ArrowUpRight, Building2, ChevronDown, Layers, PanelLeftClose, PanelLeftOpen, Archive, Check, ChevronRight, ExternalLink, List, Map as MapIcon, MapPin, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { locationMapUrl, parseLocationCoordinates } from "@/lib/location-coordinates";
import { fetchRegions, suggestRegion, type Point, type Regions } from "@/lib/location-regions";
import type { LocationCatalog, LocationInput, LocationRecord } from "@/lib/locations";
import s from "./location-atlas.module.css";

function MapUnavailable({children}:{children:ReactNode}) {
  return <div className={s.fallback}>{children || <p>Карта не загрузилась. Выберите локацию в списке или вставьте координаты в форму.</p>}</div>;
}
const LocationMap = lazy(() => import("./location-map").catch(()=>({default:MapUnavailable})));
const api = "/api/operations/locations";
const sizes = {small:"Малая",medium:"Средняя",large:"Большая"};
const options = Object.entries(sizes).map(([v,t]) => <option key={v} value={v}>{t}</option>);
type Props = {onClose:()=>void; city?:string; onAdd?:(location:LocationRecord)=>void; addedIds?:string[]; addDisabledReason?:string};
type Edit = {id:string; original?:LocationRecord; point:Point|null; source:string; center:boolean; region?:string; dirty:boolean};
const emptyFilters = {city:"", region:"",size:"",bunker:false,query:""};
const pageSize = 40;
function summary(row:LocationRecord) {
  return [sizes[row.size],row.floors && row.floors+" эт.",row.bunker && "Бункер"].filter(Boolean).join(" · ");
}

export function LocationAtlas({onClose,city,onAdd,addedIds=[],addDisabledReason}:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [catalog,setCatalog] = useState<LocationCatalog|null>(null);
  const [places,setPlaces] = useState<AtlasCity[]>([]);
  const [destination,setDestination] = useState<AtlasCity|null>(null);
  const [collapsed,setCollapsed] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const [regions,setRegions] = useState<Regions|null>(null);
  const [regionError,setRegionError] = useState(false);
  const regionRequest = useRef<AbortController|null>(null);
  const [status,setStatus] = useState("");
  const [filters,setFilters] = useState({...emptyFilters,city:city ?? ""});
  const [more,setMore] = useState(false);
  const [list,setList] = useState(false);
  const [offset,setOffset] = useState(0);
  const sidebar = useRef<HTMLElement>(null);
  const [selectedId,setSelected] = useState("");
  const [focus,setFocus] = useState(0);
  const [edit,setEdit] = useState<Edit|null>(null);
  const [picking,setPicking] = useState(false);
  const [busy,setBusy] = useState(false);
  const [issue,setIssue] = useState("");
  const request = useRef<AbortController|null>(null);
  const version = useRef("");
  const pinned = useRef(false);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await fetch(api,{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]),
        headers:version.current ? {"If-None-Match":version.current} : {}});
      const data = result.ok ? await result.json() : null;
      if (controller.signal.aborted) return;
      if (result.status === 401 || result.status === 403) {
        setCatalog(null); setEdit(null); setPicking(false); version.current="";
        setStatus("Нет доступа к каталогу. Проверьте вход и назначение в городе.");
        return;
      }
      if (result.status !== 304) {
        if (!data?.cities || !data.locations) throw Error();
        setCatalog(data);
        version.current = result.headers.get("etag") ?? "";
      }
      setStatus("");
    } catch {
      if (!controller.signal.aborted) setStatus("Нет связи с каталогом. Данные могут устареть.");
    }
  },[]);

  const loadRegions = useCallback(() => {
    regionRequest.current?.abort();
    const controller = new AbortController();
    regionRequest.current = controller;
    const backup = [productionOrigin,"https://play.madzonegame.ru"].includes(window.location.origin)
      ? "https://"+recoveryHosts[0] : undefined;
    void fetchAtlasCities(controller.signal,backup).then(data=>{
      if (!controller.signal.aborted) setPlaces(data);
    }).catch(()=>{ /* The location index and region picker work independently. */ });
    void fetchRegions(controller.signal,backup).then(data => {
      if (!controller.signal.aborted) {setRegions(data);setRegionError(false);}
    }).catch(() => {
      if (!controller.signal.aborted) setRegionError(true);
    });
  },[]);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    loadRegions();
    const update = () => { if (!document.hidden) void refresh(); };
    const online = () => { update(); loadRegions(); };
    const timer = setInterval(update, 20000);
    update();
    document.addEventListener("visibilitychange",update);
    window.addEventListener("online",online);
    return () => {
      clearInterval(timer); regionRequest.current?.abort(); request.current?.abort(); node.close();
      document.removeEventListener("visibilitychange",update);
      window.removeEventListener("online",online);
    };
  },[refresh,loadRegions]);

  const rows = useMemo(() => {
    const q = filters.query.trim().toLocaleLowerCase("ru");
    return (catalog?.locations ?? []).filter(l => (!filters.city || l.city===filters.city)
      && (!filters.region || l.region===filters.region) && (!filters.size || l.size===filters.size)
      && (!filters.bunker || l.bunker) && (!q || [l.title,l.address,l.region,l.description].join(" ").toLocaleLowerCase("ru").includes(q)));
  },[catalog,filters]);
  const matchingCities = useMemo(()=>findAtlasCities(places,filters.query,4),[places,filters.query]);
  const nearby = useMemo(()=>{
    const names = new Set(catalog?.cities.filter(c=>!filters.city || filters.city===c.slug).map(c=>c.name));
    return places.filter(p=>names.has(p.name)).slice(0,4);
  },[catalog,places,filters.city]);
  const selected = rows.find(r => r.id===selectedId);
  const start = offset < rows.length ? offset : 0;
  function turnPage(next:number) {
    setOffset(next);
    sidebar.current?.scrollTo({top:0});
  }
  const managers = catalog?.cities.filter(c => c.canManage && (!city || c.slug===city)) ?? [];
  const canEdit = managers.some(c => c.slug===selected?.city);
  const added = selected && addedIds.includes(selected.id);
  const regionNames = Array.from(new Set([...(regions?.features.map(f => f.properties.name) ?? []),
    ...(catalog?.locations.map(l => l.region) ?? [])])).sort((a,b)=>a.localeCompare(b,"ru"));
  const current = catalog?.locations.find(r => r.id===edit?.id);
  const stale = edit?.original && edit.original.revision!==current?.revision;
  function show(id:string, preview=false, zoom=false) {
    if (preview && pinned.current) return;
    pinned.current = !!id && !preview;
    setSelected(id);
    if (zoom) setFocus(f=>f+1);
    setList(false);
  }
  function change(patch:Partial<typeof filters>) {
    setFilters({...filters,...patch});
    setOffset(0);
    setSelected(""); pinned.current=false;
  }
  function visit(place:AtlasCity) {
    change({query:"",region:""});
    setDestination({...place});
    setList(false);
    search.current?.blur();
  }
  function browse() {
    setList(true);
    requestAnimationFrame(()=>search.current?.focus());
  }
  function open(original?:LocationRecord) {
    setIssue(""); setPicking(false); setCollapsed(false);
    setEdit({id:original?.id ?? crypto.randomUUID(),original,source:original?.url ?? "",region:original?.region,
      point:original ? {lat:original.lat,lng:original.lng}:null,center:false,dirty:false});
  }
  function leave(close=false) {
    if (busy) return;
    if (picking) {setPicking(false);return;}
    if (edit?.dirty && !confirm("Закрыть без сохранения изменений?")) return;
    setEdit(null);
    if (close || !edit) onClose();
  }
  function pick(point:Point) {
    if (!edit) return;
    const keep = /^https:\/\//i.test(edit.source) && !parseLocationCoordinates(edit.source);
    setEdit({...edit,point,source:keep ? edit.source : locationMapUrl(point.lat,point.lng),region:undefined,center:false,dirty:true});
    setPicking(false);setIssue("");
  }
  async function save(location?:LocationInput) {
    if (!edit || busy) return;
    if (!location && !confirm("Убрать точку из каталога? Этапы в играх сохранятся.")) return;
    setBusy(true);setIssue("");
    try {
      const result = await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},
        signal:AbortSignal.timeout(20000),body:JSON.stringify({action:location?"save":"archive",id:edit.id,revision:edit.original?.revision ?? 0,location})});
      const reply = await result.json();
      if (!result.ok) {
        setIssue(reply.error==="conflict" ? "Карточка изменилась. Сверьте данные с актуальной версией."
          : reply.error==="format" ? "Проверьте поля и ссылку на карту."
          : result.status===403 || result.status===401 ? "Проверьте вход и права в городе." : "Нет подтверждения. Повторите сохранение.");
        void refresh();
        return;
      }
      setCatalog(old => old && ({...old,locations:[...(reply.location ? [reply.location] : []),...old.locations.filter(l=>l.id!==edit.id)]}));
      setEdit(null);
      if (location) {change({...emptyFilters,city:city ?? location.city});show(edit.id,false,true);}
      else show("");
      version.current="";
      void refresh();
    } catch {setIssue("Нет подтверждения. Данные остались в форме. Повторите попытку.");}
    finally {setBusy(false);}
  }
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit?.point || edit.center) {setIssue("Сначала укажите точку на карте.");return;}
    const data = new FormData(e.currentTarget);
    const get = (name:string)=> String(data.get(name) ?? "").trim();
    const {lat,lng} = edit.point;
    const url = /^https:\/\//i.test(edit.source.trim()) ? edit.source.trim() : locationMapUrl(lat,lng);
    if (!get("title") || !get("region")) {setIssue("Укажите название и регион.");return;}
    void save({city:edit.original?.city ?? get("city"),title:get("title"),address:get("address"),region:get("region"),
      lat,lng,url,size:get("size") as LocationInput["size"],floors:Number(get("floors")) || null,
      description:get("description"),bunker:data.has("bunker")});
  }

  const card = !edit && selected && <article className={s.info}>
    <div className={s.row}><small>{selected.region}</small><button aria-label="Закрыть карточку" onClick={()=>show("")}><X/></button></div>
    <h3>{selected.title}</h3>
    <small>{summary(selected)}</small>
    <div className={s.details}>{selected.address && <strong>{selected.address}</strong>}{selected.description}</div>
    <div className={s.row}><a href={selected.url} target="_blank" rel="noopener noreferrer">Открыть на карте<ExternalLink/></a>
      {canEdit && <button onClick={()=>open(selected)} aria-label="Редактировать локацию"><Pencil/></button>}</div>
    {onAdd && <button className={s.primary} disabled={added || !!addDisabledReason || !!status}
      onClick={()=>onAdd(selected)}>{added?<><Check/>В маршруте</>:<><Plus/>Добавить в игру</>}</button>}
    {onAdd && addDisabledReason && <small>{addDisabledReason}</small>}
  </article>;

  return <dialog ref={dialog} aria-label="Карта локаций" className={s.atlas}
    onCancel={e=>{e.preventDefault();leave();}} onKeyDown={e=>e.stopPropagation()}>
    <header className={s.bar}>
      {collapsed && <button className={s.expand} aria-label="Открыть каталог" onClick={()=>setCollapsed(false)}><PanelLeftOpen/>Локации</button>}
      {!edit && !list && !selected && <button className={s.quick} aria-label="Поиск города или локации" onClick={browse}><Search/><span>Найти город</span></button>}
      {!edit && managers.length>0 && <button className={s.primary} onClick={()=>open()}><Plus/>Добавить точку</button>}
      <button onClick={()=>leave(true)} aria-label="Закрыть карту"><X/></button>
    </header>
    {status && <div role="alert" className={s.warning}>{status}<button onClick={refresh}><RefreshCw/>Обновить</button></div>}
    {!catalog ? !status && <p role="status">Загружаем каталог…</p> :
    <div className={s.workspace} data-collapsed={collapsed} data-panel={edit ? !picking:list}>
      <aside className={s.side} ref={sidebar}>
        {!edit && <div className={s.identity}>
          <Image src="/brand/monogram.webp" alt="MADZONE" width={42} height={28} unoptimized/>
          <h2>Локации</h2>
          <button className={s.collapse} title="Свернуть каталог" aria-label="Свернуть каталог" onClick={()=>setCollapsed(true)}><PanelLeftClose/></button>
          <button className={s.mobile} onClick={()=>setList(false)}><MapIcon/>Карта</button>
        </div>}
        {edit ? <form key={edit.id+"-"+edit.original?.revision} onSubmit={submit} onChange={()=>{setEdit(old=>old && {...old,dirty:true});setIssue("");}}>
          <fieldset disabled={busy}>
            <div className={s.row}><h3>{edit.original?"Редактирование":"Новая локация"}</h3>
              <button type="button" onClick={()=>leave()}>Отмена</button></div>
            <label>Город организатора<select name="city" disabled={!!edit.original}
              defaultValue={edit.original?.city ?? filters.city}>{managers.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
            <label>Название<input name="title" required maxLength={100} defaultValue={edit.original?.title}/></label>
            <label>Ссылка на карту или координаты<input placeholder="Широта, долгота" maxLength={2000}
              value={edit.source} onChange={e=>{
                const source=e.target.value, parsed=parseLocationCoordinates(source);
                setEdit({...edit,source,point:parsed,region:undefined,center:parsed?.precision==="center",dirty:true});
              }}/></label>
            <small>{edit.point ? edit.point.lat+", "+edit.point.lng : edit.source
              ? "Координаты не найдены. Укажите точку вручную." : "Вставьте GPS или ссылку с меткой из 2ГИС или Яндекс Карт."}</small>
            {edit.center && <><small>В ссылке только центр карты. Проверьте положение.</small>
              <button type="button" onClick={()=>setPicking(true)}>Проверить центр на карте</button></>}
            {!edit.center && <button type="button" onClick={()=>setPicking(true)}><MapPin/>Указать на карте</button>}
            <label>Регион<input list="atlas-regions" name="region" maxLength={120} required
              value={edit.region ?? (edit.point ? suggestRegion(regions,edit.point) : "")}
              onChange={e=>setEdit({...edit,region:e.target.value})}/></label>
            <datalist id="atlas-regions">{regionNames.map(n=><option key={n}>{n}</option>)}</datalist>
            <label>Адрес<input name="address" maxLength={220} defaultValue={edit.original?.address}/></label>
            <div className={s.split}>
              <label>Размер<select name="size" defaultValue={edit.original?.size ?? "medium"}>{options}</select></label>
              <label>Этажей<input type="number" inputMode="numeric" name="floors" min="1" max="200" defaultValue={edit.original?.floors ?? ""}/></label>
            </div>
            <label className={s.check}><input name="bunker" type="checkbox" defaultChecked={edit.original?.bunker}/>Есть бункер</label>
            <label>Описание<textarea rows={4} name="description" maxLength={4000} defaultValue={edit.original?.description}
              placeholder="Подъезд, разрешение на вход, опасные участки и дата проверки"/></label>
            <small>Описание увидят только организаторы и администрация города.</small>
            {stale && <div role="alert">Запись изменена или убрана из каталога.
              {current && <button type="button" onClick={()=>{if(confirm("Заменить введённые данные актуальными?")) open(current);}}>Загрузить актуальную версию</button>}</div>}
            {issue && <div role="alert">{issue}</div>}
            <div className={s.save}>
              {edit.original && <button type="button" disabled={!!stale} onClick={()=>save()} aria-label="В архив"><Archive/></button>}
              <button className={s.primary} disabled={!!stale || edit.center || !edit.point}>{busy?"Сохраняем…":"Сохранить"}</button>
            </div>
          </fieldset>
        </form> : <>
          <div className={s.filters}>
            <div className={s.row}>
              <label className={s.search}><Search/><input ref={search} type="search" placeholder="Город или локация" onKeyDown={e=>{
                if(e.key==="Enter" && matchingCities[0]) { e.preventDefault();visit(matchingCities[0]); }
              }} aria-label="Поиск локаций"
                value={filters.query} onChange={e=>change({query:e.target.value})}/></label>
              <button aria-label="Фильтры" aria-expanded={more} onClick={()=>setMore(!more)}><SlidersHorizontal/></button>
            </div>
            {matchingCities.length>0 && <div className={s.places}>
              {matchingCities.map((place,i)=><button key={i} onClick={()=>visit(place)}>
                <Building2/><span>{place.name}<small>{place.region===place.name ? "Перейти к городу" : place.region}</small></span><ArrowUpRight/>
              </button>)}
            </div>}
            <div className={s.region}>
              <Layers/>
              <select aria-label="Регион" value={filters.region} onChange={e=>{change({region:e.target.value});setList(false);}}>
                <option value="">Все регионы</option>{regionNames.map(n=><option key={n}>{n}</option>)}
              </select>
              <ChevronDown/>
            </div>
            {more && <>
              {!city && <select aria-label="Город организатора" value={filters.city} onChange={e=>change({city:e.target.value})}>
                <option value="">Все города</option>{catalog.cities.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select>}
              <select aria-label="Размер" value={filters.size} onChange={e=>change({size:e.target.value})}>
                <option value="">Любой размер</option>{options}</select>
              <label className={s.check}><input type="checkbox" checked={filters.bunker} onChange={e=>change({bunker:e.target.checked})}/>Есть бункер</label>
            </>}
            {(filters.query || filters.bunker || filters.region || filters.size || (!city && filters.city)) &&
              <button onClick={()=>change({...emptyFilters,city:city??""})}>Сбросить фильтры</button>}
          </div>
          <h3 className={s.count} aria-label={"Каталог · "+rows.length}>Каталог <span>{rows.length}</span></h3>
          <div className={s.results}>
            {rows.slice(start,start+pageSize).map(l=><button key={l.id} aria-pressed={selectedId===l.id} onClick={()=>show(l.id,false,true)}>
              <div><small>{l.region}</small><strong>{l.title}</strong><small>{summary(l)}</small></div>
              {addedIds.includes(l.id)?<Check aria-label="В маршруте"/>:<ChevronRight/>}
            </button>)}
            {!rows.length && <div className={s.empty}>
              <div className={s.emptyIcon}><MapPin/></div>
              <strong>{catalog.locations.length ? "Нет совпадений" : "Пока нет локаций"}</strong>
              <small>{catalog.locations.length ? "Попробуйте другой запрос или сбросьте фильтры." :
                managers.length ? "Добавьте первую точку по координатам или ссылке на карту." : "Здесь появятся точки, которые добавит администрация города."}</small>
            </div>}
          </div>
          {!filters.query && !filters.region && nearby.length>0 && <div className={s.shortcuts}>
            {nearby.map((p,i)=><button key={i} onClick={()=>visit(p)}><Building2/>{p.name}<ArrowUpRight/></button>)}
          </div>}
          {rows.length>pageSize && <nav className={s.pages} aria-label="Страницы каталога">
            <button disabled={!start} onClick={()=>turnPage(start-pageSize)}>Назад</button>
            <small>{start+1}–{Math.min(start+pageSize,rows.length)} из {rows.length}</small>
            <button disabled={start+pageSize>=rows.length} onClick={()=>turnPage(start+pageSize)}>Далее</button>
          </nav>}
        </>}
      </aside>
      <section className={s.map}>
        <Suspense fallback={<div className={s.fallback}>{card || <p>Открываем карту…</p>}</div>}>
          <LocationMap places={places} destination={destination} rows={rows} regions={regions} selected={selected} focus={focus} region={edit?"":filters.region}
            point={edit?.point ?? null} editing={!!edit} picking={picking} onPick={pick} onSelect={show}>
            {card}
          </LocationMap>
        </Suspense>
        {regionError && !regions && !selected && <button className={s.retry} onClick={loadRegions}><RefreshCw/>Загрузить границы заново</button>}
        {picking && <div className={s.hint}>
          {edit?.center && edit.point ? <button className={s.primary} onClick={()=>pick(edit.point!)}>Подтвердить центр</button> : "Нажмите на место входа"}
          <button onClick={()=>setPicking(false)}>Отмена</button></div>}
        {!edit && !selected && <div className={s.drawer}>
          <button onClick={()=>setList(true)}><List/>Список · {rows.length}<ChevronRight/></button>
          <div className={s.results}>
            {rows.slice(0,2).map(l=><button key={l.id} onClick={()=>show(l.id,false,true)}>
              <div><small>{l.region}</small><strong>{l.title}</strong></div>
              {addedIds.includes(l.id)?<Check aria-label="В маршруте"/>:<MapPin/>}
            </button>)}
            {!rows.length && <p>{catalog.locations.length ? "Измените фильтры в списке." : "В каталоге пока нет локаций."}</p>}
          </div>
        </div>}
      </section>
    </div>}
  </dialog>;
}
