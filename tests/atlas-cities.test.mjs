import test from "node:test";
import assert from "node:assert/strict";
import { fetchAtlasCities, findAtlasCities } from "../src/lib/atlas-cities.ts";
import atlas from "../public/atlas-cities.json" with { type: "json" };
import regions from "../public/regions.json" with { type: "json" };

async function loadCities(t) {
  t.mock.method(globalThis, "fetch", async () => Response.json(atlas));
  return fetchAtlasCities(new AbortController().signal);
}

test("справочник охватывает все регионы карты, включая города из разных полей CSV", async t => {
  const cities = await loadCities(t);
  assert.equal(cities.length, 1117);
  assert.equal(new Set(cities.map(c => c.name + "/" + c.region)).size, cities.length);
  assert.deepEqual(new Set(cities.map(c => c.region)), new Set(regions.features.map(f => f.properties.name)));
  assert.deepEqual(cities.slice(0, 3).map(c => c.name), ["Москва", "Санкт-Петербург", "Новосибирск"]);
  for (const name of ["Алупка", "Ялта", "Одинцово", "Урус-Мартан"]) {
    assert.equal(findAtlasCities(cities, name)[0].name, name);
  }
});

test("поиск по названию и его части даёт координаты центра в порядке широта, долгота", async t => {
  const cities = await loadCities(t);
  for (const [query, name, region, lat, lng] of [
    ["Москва", "Москва", "Москва", 55.754, 37.6204],
    ["омск", "Омск", "Омская область", 54.9849, 73.3675],
    ["Махач", "Махачкала", "Дагестан", 42.9849, 47.5047],
    ["Сахалин", "Южно-Сахалинск", "Сахалинская область", 46.9592, 142.738],
  ]) {
    assert.deepEqual(findAtlasCities(cities, query)[0], { name, region, lat, lng });
  }
});

test("поиск учитывает сокращения, дефисы, пробелы, ё и е", async t => {
  const cities = await loadCities(t);
  for (const query of ["СПб", "с.п.б.", "С-Петербург", "Санкт‑Петербург", " Санкт ПЕТЕРБУРГ ", "Питер"]) {
    assert.equal(findAtlasCities(cities, query)[0].name, "Санкт-Петербург", query);
  }
  assert.equal(findAtlasCities(cities, "мск")[0].name, "Москва");
  assert.equal(findAtlasCities(cities, "г. Королев")[0].name, "Королёв");
  assert.equal(findAtlasCities(cities, "Берёзовский")[0].name, "Березовский");
  assert.deepEqual(findAtlasCities(cities, "  - "), []);
  assert.deepEqual(findAtlasCities(cities, "Омск", 0), []);
  assert.equal(findAtlasCities(cities, "Нов").length, 5);
});

test("точные совпадения идут первыми, одноимённые города сохраняют порядок по населению", async t => {
  const cities = await loadCities(t);
  assert.deepEqual(findAtlasCities(cities, "Советск", 3).map(c => [c.name, c.region]), [
    ["Советск", "Калининградская область"],
    ["Советск", "Кировская область"],
    ["Советск", "Тульская область"],
  ]);
});

test("при неверных координатах резервный адрес получает только запрос справочника", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.redirect, "error");
    assert.equal(options.body, undefined);
    return Response.json(calls.length === 1 ? { ...atlas, cities: [["Москва", 0, 181, 0]] } : atlas);
  });
  const cities = await fetchAtlasCities(new AbortController().signal, "https://backup.example");
  assert.equal(cities.length, 1117);
  assert.deepEqual(calls, ["/atlas-cities.json", "https://backup.example/atlas-cities.json"]);
});

test("после отмены загрузки карта не запрашивает резервный файл", async t => {
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, "fetch", async () => {
    controller.abort();
    throw controller.signal.reason;
  });
  await assert.rejects(fetchAtlasCities(controller.signal, "https://backup.example"), { name: "AbortError" });
  assert.equal(mock.mock.callCount(), 1);
});
