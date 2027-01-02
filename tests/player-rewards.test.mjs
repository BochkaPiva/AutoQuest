import { crewLevel, crewAwards, displayAwards, crewSeries } from "../src/lib/crew-rewards.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import {
  competitiveTitles, crewTitle, crewTitles, earnedMedals, playerMedals, playerTitle, playerTitles, seasonTitle,
} from "../src/lib/player-rewards.ts";

test("90 уникальных наград, у каждой два квадратных экспорта WebP с прозрачностью", async () => {
  const titles = [...playerTitles, ...crewTitles, ...competitiveTitles];
  assert.equal(playerMedals.length, 77);
  assert.equal(titles.length, 13);
  assert.equal(new Set([...playerMedals, ...titles].map(item => item.id)).size, 90);
  const designs = new Set();
  for (const [items, kind, size, smallKB, largeKB] of [
    [playerMedals, "medals", 256, 18, 30],
    [titles, "titles", 128, 20, 40],
  ]) {
    for (const item of items) {
      for (const [path, pixels, limitKB] of [[item.image, size, smallKB], [item.largeImage, size * 2, largeKB]]) {
        assert.equal(path, `/images/rewards/${kind}/${item.id}-${pixels}.webp`);
        const bytes = await readFile(new URL(`../public${path}`, import.meta.url));
        assert.ok(bytes.length <= limitKB * 1024, path);
        if (kind === "medals" && pixels === 256) designs.add(bytes.toString("base64"));
        const file = sharp(bytes);
        const { format, width, height, hasAlpha } = await file.metadata();
        assert.deepEqual([format, width, height, hasAlpha], ["webp", pixels, pixels, true], path);
        const { data, info } = await file.raw().toBuffer({ resolveWithObject: true });
        assert.equal(data[info.channels - 1], 0, path);
        assert.ok(data[((pixels / 2) * pixels + pixels / 2) * info.channels + info.channels - 1] > 0, path);
      }
    }
  }
  assert.equal(designs.size, playerMedals.length);
});

const ids = progression => earnedMedals(progression).map(item => item.id);

test("отсутствие прогресса не выдаёт награды, восемь прежних условий сохранены", () => {


  assert.deepEqual(ids(null), []);
  assert.deepEqual(ids({}), []);
  const history = { codes: 100, riddles: 1, finishes: 10, podiums: 1, wins: 1 };
  assert.deepEqual(ids(history), [
    "hot-trail", "hundred", "finish", "ten-routes", "podium", "first-place", "first-trace", "on-air",
  ]);
  assert.deepEqual(ids({ ...history, codes: 99 }), ids(history).filter(id => id !== "hundred"));
  assert.deepEqual(ids({ ...history, codes: 24 }), ids(history).slice(2));
});

test("накопительные серии сохраняют младшие ступени, серия E проверяет оба порога", () => {
  for (const [group, metric, goals] of [
    ["Коды", "codes", [25, 100, 250, 500, 1000]],
    ["Игры", "participations", [3, 10, 25, 50, 100]],
    ["Загадки", "riddles", [5, 15, 40, 80, 150]],
    ["Класс E", "eCodes", [3, 10, 25, 60, 120]],
    ["Финиши", "finishes", [1, 10, 25, 50, 100]],
    ["Подиумы", "podiums", [1, 5, 15, 30, 60]],
    ["Победы", "wins", [1, 3, 7, 15, 30]],
    ["Чистые финиши", "cleanFinishes", [1, 3, 7, 15, 25]],
    ["Напарники", "pairedFinishes", [1, 3, 6, 10, 20]],
    ["Гостевые игры", "guestFinishes", [1, 3, 5, 10, 20]],
    ["Классика", "classicFinishes", [1, 5, 10, 25, 50]],
    ["Спринт", "sprintFinishes", [1, 5, 10, 25, 50]],
  ]) {
    const earned = progress => earnedMedals(progress).filter(item => item.group === group).map(item => item.tier);
    const tiers = ["bronze", "silver", "gold", "platinum", "diamond"];
    goals.forEach((goal, index) => {
      const eGames = [2, 4, 8, 15, 30][index];
      assert.deepEqual(earned({ [metric]: goal - 1, eGames }), tiers.slice(0, index));
      assert.deepEqual(earned({ [metric]: goal, eGames }), tiers.slice(0, index + 1));
      if (metric === "eCodes") assert.deepEqual(earned({ eCodes: goal, eGames: eGames - 1 }), tiers.slice(0, index));
    });
  }
  assert.deepEqual(ids({ eCodes: 120 }), []);
  assert.deepEqual(ids({ participations: 3 }), ["second-wind"]);
});

test("особые достижения не выводятся из общих результатов, форматы и кубки ждут отдельных событий", () => {
  const special = { maxClasses: 4, maxECodes: 3, cleanFinishes: 1, pairedFinishes: 1, guestFinishes: 1,
    finishCities: 3, maxBonusCodes: 3 };
  assert.deepEqual(ids(special), ["clean-route", "two-frequencies", "guest-air", "spectrum", "three-e", "three-cities", "extra-signal"]);
  const maximum = { ...special, codes: 1000, finishes: 100, participations: 100, riddles: 150,
    wins: 50, podiums: 75, eCodes: 120, eGames: 30 };
  assert.deepEqual(ids(maximum), [...playerMedals.slice(0, 35).map(item => item.id), ...ids(special).slice(0,3),
    "first-trace", "on-air", ...ids(special).slice(3)]);
});

test("бронза встречается только в полной серии, одиночные знаки нейтральны", () => {
  const groups = Object.values(Object.groupBy(playerMedals, medal => medal.group));
  const series = groups.filter(group => group.some(item => item.tier !== "graphite"));
  assert.equal(series.length, 12);
  for (const group of series) {
    assert.deepEqual(group.map(item => item.tier), ["bronze", "silver", "gold", "platinum", "diamond"]);
    assert.ok(group.every(item => item.requirements.length));
  }
  assert.equal(playerMedals.filter(item => item.tier === "graphite").length, 17);
});

test("форматы и сигнал требуют отдельного подтверждения в протоколе", () => {
  assert.deepEqual(ids({ sprintFinishes: 9 }), ["short-drive", "dash"]);
  assert.deepEqual(ids({ classicFinishes: 1 }), ["on-route"]);
  assert.deepEqual(ids({ classicFinishes: 10, sprintFinishes: 10, shumSignals: 2 }),
    ["on-route", "landmark", "know-road", "short-drive", "dash", "short-wave", "shum-signal", "tempo-change"]);
  assert.equal(playerMedals.filter(item => item.requirements.length).length, 69);
});

test("текущий титул игрока и экипажа выбирается на границе каждой ступени", () => {
  for (const [index, item] of playerTitles.entries()) {
    assert.equal(item.xp, 150 * (item.level - 1) + 5 * (item.level - 1) * (item.level - 2));
    assert.equal(playerTitle(item.level), item);
    assert.equal(playerTitle(item.level - 1), playerTitles[index - 1]);
  }
  assert.deepEqual(crewTitles.map(item => item.finishes), [1, 5, 15, 35, 75]);
  for (const [index, item] of crewTitles.entries()) {
    assert.equal(crewTitle(item.finishes), item);
    assert.equal(crewTitle(item.finishes - 1), crewTitles[index - 1]);
  }
  assert.equal(crewTitle(75, "beam")?.id, "crew-high-beam");
  assert.equal(crewTitle(4, "beam"), undefined);
  assert.equal(crewTitle(75, null), undefined);
  assert.equal(seasonTitle(1)?.id, "crew-city-champion");
  assert.equal(seasonTitle(2)?.id, "crew-city-prize");
  assert.equal(seasonTitle(3)?.id, "crew-city-prize");
  assert.equal(seasonTitle(4), undefined);
});

test("Старая гвардия выдаётся по членству в первом составе, независимо от XP или роли", () => {
  assert.deepEqual(ids({ oldGuard: 1, codes: 1 }), ["old-guard", "first-trace"]);
  assert.deepEqual(ids({ oldGuard: 0, adminThemes: 1 }), []);
});

test("Экипаж · опыт, рост ступени, порядок витрины и снятие результата", async () => {
  const zero = { wins: 0, games: 0, podiums: 0, points: 0, pins: null };
  assert.deepEqual(crewLevel(zero), { xp: 0, level: 1, remaining: 500 });
  const result = { ...zero, wins: 1, games: 3, podiums: 3, points: 10 };
  assert.deepEqual(crewLevel(result), { xp: 500, level: 2, remaining: 500 });
  assert.equal(displayAwards(result).length, 3);
  assert.deepEqual(displayAwards({ ...result, pins: [] }), []);
  assert.deepEqual(displayAwards({ ...result, wins: 0, pins: ["games", "wins", "points"] }).map(m => m.key), ["games", "points"]);
  const images = new Set();
  for (const { key, goals } of crewSeries) {
    for (const [i, goal] of goals.entries()) {
      const current = { ...zero, [key]: goal, pins: [key] };
      const [medal] = displayAwards(current);
      assert.equal(medal.rank, i + 1);
      assert.equal(crewAwards({ ...current, [key]: goal - 1 }).find(m => m.key === key).rank, i);
      for (const [path, size] of [[medal.image, 128], [medal.largeImage, 512]]) {
        const bytes = await readFile("public" + path);
        const info = await sharp(bytes).metadata();
        assert.equal(info.width, size);
        assert.equal(info.height, size);
        assert.ok(info.hasAlpha);
        images.add(bytes.toString("base64"));
      }
    }
  }
  assert.equal(images.size, 40);
});
