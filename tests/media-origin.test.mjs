import test from "node:test";
import assert from "node:assert/strict";
import { isMediaOrigin, productionOrigin } from "../src/lib/config.ts";

test("Вложения доступны только с собственной страницы на доверенном домене", () => {
  const valid = (host, origin = "https://" + host, site = "same-origin", configured = productionOrigin) =>
    isMediaOrigin(new Headers({ host, origin, "sec-fetch-site": site }), configured);
  for (const host of ["madzonegame.ru", "play.madzonegame.ru", "madzone-live.vercel.app", "autoquest-beta.vercel.app"]) {
    assert.equal(valid(host), true);
    assert.equal(valid(host, undefined, ""), true);
    assert.equal(valid(host, undefined, "cross-site"), false);
    assert.equal(valid(host, "null"), false);
    assert.equal(valid(host, "https://unrelated.example"), false);
  }
  assert.equal(valid("madzone-live.vercel.app", productionOrigin), false);
  assert.equal(valid("madzonegame.ru", "https://madzone-live.vercel.app"), false);
  assert.equal(valid("madzone-live.vercel.app.evil.test"), false);
  assert.equal(valid("other.vercel.app"), false);
  assert.equal(valid("madzone-live.vercel.app:8000"), false);
  assert.equal(valid("madzone-live.vercel.app", "http://madzone-live.vercel.app"), false);
  assert.equal(valid("madzone-live.vercel.app", undefined, "", "https://localhost:3464"), false);
  assert.equal(valid("localhost:3464", undefined, "", "https://localhost:3464"), true);
  assert.equal(isMediaOrigin(new Headers({host:"madzonegame.ru"}), productionOrigin), false);
});
