import L from "leaflet";

// Leaflet 1.9's public setZoomAround restarts a CSS transition for every wheel burst.
// Use the same frame hooks as flyTo so tiles and markers retain their geographic anchor.
type FrameMap = L.Map & {
  _moveStart(zoom: boolean): void;
  _move(center: L.LatLng, zoom: number, data?: {flyTo: boolean}): void;
  _moveEnd(zoom: boolean): void;
  _stop(): void;
};

export function reducedMotion() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function panelWidth(map:L.Map) {
  const panel = map.getContainer().parentElement?.previousElementSibling;
  const width=panel?.getBoundingClientRect().width ?? 0;
  return width && !matchMedia("(max-width:740px)").matches ? width + 36 : 0;
}

export function zoomCamera(map:L.Map) {
  const node = map.getContainer();
  const camera = map as FrameMap;
  let inset = panelWidth(map);
  const resize = new ResizeObserver(()=>{ inset = panelWidth(map); });
  resize.observe(node);
  const side=node.parentElement?.previousElementSibling;
  if (side) resize.observe(side);
  let frame = 0, target = 0, last = 0;
  let focus = L.point(0,0);
  let anchor:L.LatLng;

  function cancel() {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    camera._moveEnd(true);
  }

  function tick(time:number) {
    const current = map.getZoom();
    const ease = 1 - Math.exp(-Math.max(4, time-last)/48);
    const done = reducedMotion() || Math.abs(target-current) < .008;
    const zoom = done ? target : current+(target-current)*ease;
    const world = map.project(anchor, zoom);
    const center = map.unproject(world.subtract(focus).add(map.getSize().divideBy(2)), zoom);
    last = time;
    camera._move(center, zoom, done ? undefined : {flyTo:true});
    if (done) {
      frame = 0;
      camera._moveEnd(true);
    } else frame = requestAnimationFrame(tick);
  }

  function step(delta:number, point?:L.Point) {
    if (!frame) {
      camera._stop();
      target = map.getZoom();
      last = performance.now()-12;
    } else if (delta*(target-map.getZoom()) < 0) {
      target = map.getZoom();
    }
    const next = point ?? map.getSize().divideBy(2).add([inset/2,0]);
    if (!frame || !next.equals(focus)) anchor = map.containerPointToLatLng(next);
    focus = next;
    target = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), target+delta));
    if (!frame && target !== map.getZoom()) {
      camera._moveStart(true);
      frame = requestAnimationFrame(tick);
    }
  }

  function wheel(e:WheelEvent) {
    if (e.target instanceof Element && e.target.closest(".leaflet-popup, .leaflet-control")) return;
    if (!e.deltaY || e.altKey || e.metaKey) return;
    e.preventDefault();
    const pixels = e.deltaY * (e.deltaMode===1 ? 18 : e.deltaMode===2 ? 96 : 1);
    const amount = Math.max(-1.6,Math.min(1.6,-pixels/(e.ctrlKey ? 20 : 46)));
    step(amount,map.mouseEventToContainerPoint(e));
  }

  function go(center:L.LatLng, zoom:number, animate=true) {
    cancel();
    camera._stop();
    const rise = !inset && zoom<3 && map.getSize().y>650 ? 65 : 0;
    const shifted = map.unproject(map.project(center,zoom).subtract([inset/2,-rise]),zoom);
    if (!animate || reducedMotion()) map.setView(shifted,zoom,{animate:false});
    else map.flyTo(shifted,zoom,{duration:.46});
  }

  function fit(bounds:L.LatLngBounds, maxZoom=10, animate=true) {
    const padding = L.point(inset+(inset ? 122 : 40),100);
    const zoom = Math.min(maxZoom,map.getBoundsZoom(bounds,false,padding));
    const a=map.project(bounds.getNorthWest(),zoom), b=map.project(bounds.getSouthEast(),zoom);
    go(map.unproject(a.add(b).divideBy(2),zoom),zoom,animate);
  }
  function home(animate=true) {
    fit(L.latLngBounds([40,18],[78,191]),5,animate);
  }

  node.addEventListener("wheel",wheel,{passive:false});
  node.addEventListener("pointerdown",cancel,true);
  node.addEventListener("keydown",cancel,true);
  return {step,go,fit,home, inset:()=>inset,destroy(){
    resize.disconnect();
    if (frame) cancelAnimationFrame(frame);
    node.removeEventListener("wheel",wheel);
    node.removeEventListener("pointerdown",cancel,true);
    node.removeEventListener("keydown",cancel,true);
  }};
}
