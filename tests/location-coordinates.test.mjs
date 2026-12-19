import test from "node:test";
import assert from "node:assert/strict";
import { locationMapUrl, parseLocationCoordinates as parse } from "../src/lib/location-coordinates.ts";
import { fetchRegions, suggestRegion } from "../src/lib/location-regions.ts";
import regions from "../public/regions.json" with { type: "json" };

test("неполный файл границ повторно загружается без куки, адреса страницы и данных каталога", async t => {
  const calls = [];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    calls.push(url);
    assert.equal(options.credentials,"omit");
    assert.equal(options.referrerPolicy,"no-referrer");
    assert.equal(options.redirect,"error");
    assert.equal(options.body,undefined);
    return calls.length === 1 ? new Response('{"type":') : Response.json(regions);
  });
  const data = await fetchRegions(new AbortController().signal,"https://backup.example");
  assert.equal(data.features.length,85);
  assert.deepEqual(calls,["/regions.json","https://backup.example/regions.json"]);
});

test("при закрытии карты повторный запрос не начинается",async t=>{
  const controller = new AbortController();
  const mock = t.mock.method(globalThis,"fetch",async ()=>{
    controller.abort();
    throw new Error("cancelled");
  });
  await assert.rejects(fetchRegions(controller.signal,"https://backup.example"),/cancelled/);
  assert.equal(mock.mock.callCount(),1);
});

test("подсказка региона работает от Дагестана до восточной Чукотки", () => {
  for (const [lat,lng,name] of [[42.98,47.51,"Дагестан"],[54.99,73.37,"Омская область"],[55.75,37.61,"Москва"],
    [66.08,-169.8,"Чукотский автономный округ"],[43.13,131.9,"Приморский край"],[0,0,""]]) {
    assert.equal(suggestRegion(regions,{lat,lng}),name);
  }
});

test("GPS вводят в порядке широта, долгота, включая десятичную запятую", () => {
  for (const text of [" 42.98, 47.51 ", "42.98 47.51", "42,98; 47,51", "42,98 47,51"]) {
    assert.deepEqual(parse(text), { lat: 42.98, lng: 47.51, precision: "point" }, text);
  }
  assert.deepEqual(parse("-90, +180"), { lat: -90, lng: 180, precision: "point" });
  for (const text of ["", "42.98", "42,98,47,51", "47,51,2", "91,47", "-91 55", "140,55", "0,180.1", "0,-181", "0,1e2", "10abc,20"]) {
    assert.equal(parse(text), null, text);
  }
});

test("Метка 2ГИС важнее центра карты, даже после перемещения карты", () => {
  for (const url of [
    "https://2gis.ru/geo/82.683276,55.001485",
    "https://2gis.com/novosibirsk/geo/82.683276%2C55.001485?m=37,55/13",
    "https://2gis.ru/novosibirsk/geo/141476222740947/82.683276,55.001485",
    "https://2gis.ru/novosibirsk/firm/70000001063199639/82.683276,55.001485?m=37,55/14.3",
  ]) {
    assert.deepEqual(parse(url), { lat: 55.001485, lng: 82.683276, precision: "point" }, url);
  }
});

test("Центр карты не становится точной меткой у карточки с ID", () => {
  for (const url of [
    "https://2gis.ru/firm/123456?m=47.51%2C42.98%2F15.6",
    "https://2gis.com/geo/789?m=47.51,42.98",
    "https://yandex.ru/maps/org/example/123/?ll=47.51%2C42.98&z=16",
  ]) {
    assert.deepEqual(parse(url), { lat: 42.98, lng: 47.51, precision: "center" }, url);
  }
});

test("Яндекс Карты используют разный порядок в метке и строке поиска", () => {
  for (const url of [
    "https://yandex.ru/maps/213/moscow/?ll=37,55&whatshere%5Bpoint%5D=47.51%2C42.98",
    "https://yandex.com/maps/?pt=47.51,42.98,pm2rdm&ll=37,55",
    "https://ya.ru/maps/?text=42.98%2C+47.51&ll=37,55",
  ]) {
    assert.deepEqual(parse(url), { lat: 42.98, lng: 47.51, precision: "point" }, url);
  }
});

test("Короткие ссылки, карточки без координат, подмены домена и неоднозначные точки отклоняются", () => {
  for (const url of [
    "https://go.2gis.com/abc?m=47,42", "https://yandex.ru/maps/-/abc?ll=47,42",
    "https://2gis.ru/geo/123", "https://2gis.com/firm/123",
    "https://2gis.ru.evil.test/geo/47,42", "https://evil.test@2gis.ru/geo/47,42",
    "https://2gis.ru@evil.test/geo/47,42", "https://2gis.ru:444/geo/47,42",
    "https://2gis.ru\\evil.test/geo/47,42", "https://2gis.ru/geo/%ZZ",
    "https://yandex.ru/search?ll=47,42", "https://evil.yandex.ru/maps/?ll=47,42",
    "http://2gis.ru/geo/47,42", "javascript:https://2gis.ru/geo/47,42",
    "https://2gis.ru/geo/47,91?m=47,42", "https://2gis.ru/?m=47,42&m=48,43",
    "https://2gis.ru/directions/points/47,42|48,43?m=47,42",
    "https://yandex.ru/maps/?pt=47,42~48,43&ll=47,42", "https://yandex.ru/maps/?pt=47,42&pt=48,43",
    "https://yandex.ru/maps/?rtext=42,47~43,48&ll=47,42",
  ]) {
    assert.equal(parse(url), null, url);
  }
});

test("Ссылка с меткой 2ГИС сохраняет обе стороны 180-го меридиана", () => {
  assert.equal(locationMapUrl(55.001485, 82.683276), "https://2gis.ru/geo/82.683276,55.001485");
  for (const [lat, lng] of [[66, 180], [66, -180], [65.5, -179.99999], [0, 0], [1e-7, -1e-7]]) {
    assert.deepEqual(parse(locationMapUrl(lat, lng)), { lat, lng, precision: "point" });
  }
});
