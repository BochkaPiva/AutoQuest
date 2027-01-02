import type { PlayerProgression } from "./player-card";

export const tierNames = {
  graphite: "Графит",
  bronze: "Бронза",
  silver: "Серебро",
  gold: "Золото",
  platinum: "Платина",
  diamond: "Бриллиант",
} as const;

type Tier = keyof typeof tierNames;
type Requirement = [metric: keyof PlayerProgression, goal: number];

function medal(id: string, name: string, tier: Tier, group: string, detail: string,
  ...requirements: Requirement[]) {
  const path = `/images/rewards/medals/${id}`;
  return { id, name, tier, group, detail, requirements, image: `${path}-256.webp`, largeImage: `${path}-512.webp` };
}

// An empty set of requirements means the game does not yet record the event.
// In particular, a regular finish never implies a format or tournament result.
export const playerMedals = [
  medal("hot-trail", "По горячим следам", "bronze", "Коды", "25 лично зачтённых кодов", ["codes", 25]),
  medal("hundred", "Сотня", "silver", "Коды", "100 лично зачтённых кодов", ["codes", 100]),
  medal("code-archive", "Кодовый архив", "gold", "Коды", "250 лично зачтённых кодов", ["codes", 250]),
  medal("city-index", "Картотека города", "platinum", "Коды", "500 лично зачтённых кодов", ["codes", 500]),
  medal("city-decoded", "Город расшифрован", "diamond", "Коды", "1 000 лично зачтённых кодов", ["codes", 1000]),

  medal("second-wind", "Второе дыхание", "bronze", "Игры", "3 подтверждённых участия", ["participations", 3]),
  medal("city-duty", "Дежурный по городу", "silver", "Игры", "10 подтверждённых участий", ["participations", 10]),
  medal("night-shift", "Ночная смена", "gold", "Игры", "25 подтверждённых участий", ["participations", 25]),
  medal("route-log", "Маршрутный журнал", "platinum", "Игры", "50 подтверждённых участий", ["participations", 50]),
  medal("drive-archive", "Архив выездов", "diamond", "Игры", "100 подтверждённых участий", ["participations", 100]),

  medal("noise-cleared", "Снял помехи", "bronze", "Загадки", "5 решённых загадок", ["riddles", 5]),
  medal("signal-caught", "Поймал сигнал", "silver", "Загадки", "15 решённых загадок", ["riddles", 15]),
  medal("between-lines", "Читает между строк", "gold", "Загадки", "40 решённых загадок", ["riddles", 40]),
  medal("frequency-analysis", "Разбор частот", "platinum", "Загадки", "80 решённых загадок", ["riddles", 80]),
  medal("clear-air", "Чистый эфир", "diamond", "Загадки", "150 решённых загадок", ["riddles", 150]),

  medal("rare-find", "Редкая находка", "bronze", "Класс E", "3 кода E минимум в 2 играх", ["eCodes", 3], ["eGames", 2]),
  medal("clicked", "Щёлкнуло", "silver", "Класс E", "10 кодов E минимум в 4 играх", ["eCodes", 10], ["eGames", 4]),
  medal("field-expert", "Полевой эксперт", "gold", "Класс E", "25 кодов E минимум в 8 играх", ["eCodes", 25], ["eGames", 8]),
  medal("precision-work", "Штучная работа", "platinum", "Класс E", "60 кодов E минимум в 15 играх", ["eCodes", 60], ["eGames", 15]),
  medal("class-e-master", "Мастер класса E", "diamond", "Класс E", "120 кодов E минимум в 30 играх", ["eCodes", 120], ["eGames", 30]),

  medal("finish", "До финиша", "bronze", "Финиши", "1 финиш в составе экипажа", ["finishes", 1]),
  medal("ten-routes", "Десять маршрутов", "silver", "Финиши", "10 финишей", ["finishes", 10]),
  medal("distance", "На дистанции", "gold", "Финиши", "Финиши в составе экипажа · 25", ["finishes", 25]),
  medal("last-stop", "До последней точки", "platinum", "Финиши", "Финиши в составе экипажа · 50", ["finishes", 50]),
  medal("century", "Сотня маршрутов", "diamond", "Финиши", "Финиши в составе экипажа · 100", ["finishes", 100]),

  medal("podium", "Подиум", "bronze", "Подиумы", "1 попадание в тройку зачётной игры", ["podiums", 1]),
  medal("prize-run", "В группе лидеров", "silver", "Подиумы", "Попадания в тройку зачётной игры · 5", ["podiums", 5]),
  medal("steady-podium", "Постоянство", "gold", "Подиумы", "Попадания в тройку зачётной игры · 15", ["podiums", 15]),
  medal("pedestal", "На пьедестале", "platinum", "Подиумы", "Попадания в тройку зачётной игры · 30", ["podiums", 30]),
  medal("city-elite", "Элита города", "diamond", "Подиумы", "Попадания в тройку зачётной игры · 60", ["podiums", 60]),

  medal("first-place", "Первое место", "bronze", "Победы", "1 победа в зачётной игре", ["wins", 1]),
  medal("hat-trick", "Триумф", "silver", "Победы", "Победы в зачётных играх · 3", ["wins", 3]),
  medal("pacesetter", "Задаёт темп", "gold", "Победы", "Победы в зачётных играх · 7", ["wins", 7]),
  medal("front-runner", "Лидер пелотона", "platinum", "Победы", "Победы в зачётных играх · 15", ["wins", 15]),
  medal("champion", "Легенда трассы", "diamond", "Победы", "Победы в зачётных играх · 30", ["wins", 30]),

  medal("clean-route", "Чистый маршрут", "bronze", "Чистые финиши",
    "Финиш без платных сливов, сдач по таймеру, персонального снятия и служебного зачёта", ["cleanFinishes", 1]),
  medal("no-shortcuts", "Без срезок", "silver", "Чистые финиши", "Финиши по правилам «Чистого маршрута» · 3", ["cleanFinishes", 3]),
  medal("true-line", "Чистая линия", "gold", "Чистые финиши", "Финиши по правилам «Чистого маршрута» · 7", ["cleanFinishes", 7]),
  medal("clear-run", "Без огрехов", "platinum", "Чистые финиши", "Финиши по правилам «Чистого маршрута» · 15", ["cleanFinishes", 15]),
  medal("clean-master", "Чистая работа", "diamond", "Чистые финиши", "Пройди 25 игр по правилам медали «Чистый маршрут»", ["cleanFinishes", 25]),

  medal("two-frequencies", "Две частоты", "bronze", "Напарники",
    "Финишируй с напарником. Один из вас должен решить загадку, а другой — зачесть код", ["pairedFinishes", 1]),
  medal("in-tune", "В унисон", "silver", "Напарники", "Финиши с напарником по правилам «Двух частот» · 3", ["pairedFinishes", 3]),
  medal("click-team", "С полуслова", "gold", "Напарники", "Финиши с напарником по правилам «Двух частот» · 6", ["pairedFinishes", 6]),
  medal("sync-crew", "На одной волне", "platinum", "Напарники", "10 финишей с напарником, где один решил загадку, а другой зачёл код", ["pairedFinishes", 10]),
  medal("resonance", "Резонанс", "diamond", "Напарники", "Финиши с напарником по правилам «Двух частот» · 20", ["pairedFinishes", 20]),

  medal("guest-air", "В чужом эфире", "bronze", "Гостевые игры", "Первый финиш гостем в другом экипаже", ["guestFinishes", 1]),
  medal("seat-swap", "На подмене", "silver", "Гостевые игры", "Финиши гостем в другом экипаже · 3", ["guestFinishes", 3]),
  medal("friendly", "Свой человек", "gold", "Гостевые игры", "Финиши гостем в другом экипаже · 5", ["guestFinishes", 5]),
  medal("road-friend", "Друг экипажа", "platinum", "Гостевые игры", "Финиши гостем в другом экипаже · 10", ["guestFinishes", 10]),
  medal("welcome", "Желанный гость", "diamond", "Гостевые игры", "Финиши гостем в другом экипаже · 20", ["guestFinishes", 20]),

  medal("on-route", "По маршруту", "bronze", "Классика", "1 финиш", ["classicFinishes", 1]),
  medal("landmark", "Ориентир", "silver", "Классика", "Финиши в классике · 5", ["classicFinishes", 5]),
  medal("know-road", "Знаю дорогу", "gold", "Классика", "10 финишей", ["classicFinishes", 10]),
  medal("old-school", "Старая школа", "platinum", "Классика", "Финиши в классике · 25", ["classicFinishes", 25]),
  medal("classic-legend", "Мастер классики", "diamond", "Классика", "Финиши в классике · 50", ["classicFinishes", 50]),

  medal("short-drive", "Короткий выезд", "bronze", "Спринт", "1 финиш", ["sprintFinishes", 1]),
  medal("dash", "Рывок", "silver", "Спринт", "Финиши в спринте · 5", ["sprintFinishes", 5]),
  medal("short-wave", "На короткой волне", "gold", "Спринт", "10 финишей", ["sprintFinishes", 10]),
  medal("full-throttle", "Полный газ", "platinum", "Спринт", "Финиши в спринте · 25", ["sprintFinishes", 25]),
  medal("lightning", "Молния", "diamond", "Спринт", "Финиши в спринте · 50", ["sprintFinishes", 50]),

  // Standalone awards never use the five progression finishes.
  medal("first-trace", "Первый след", "graphite", "Первые шаги", "1 лично зачтённый код", ["codes", 1]),
  medal("on-air", "На связи", "graphite", "Первые шаги", "1 лично решённая загадка", ["riddles", 1]),
  medal("spectrum", "Спектр", "graphite", "Особые достижения", "Зачти коды 4 разных классов в одной игре", ["maxClasses", 4]),
  medal("three-e", "Ешки в эфире", "graphite", "Особые достижения", "Зачти 3 кода E в одной игре", ["maxECodes", 3]),
  medal("three-cities", "Три города", "graphite", "Особые достижения", "Финиши в трёх городах", ["finishCities", 3]),
  medal("extra-signal", "Дополнительный сигнал", "graphite", "Особые достижения", "Зачти 3 бонусных кода в одной игре", ["maxBonusCodes", 3]),
  medal("shum-signal", "ШУМ поймал сигнал", "graphite", "Особые достижения", "Секретная медаль", ["shumSignals", 1]),
  medal("liaison", "Связной", "graphite", "Агентская", "1 финиш с подтверждением агента"),
  medal("our-contact", "Свои на связи", "graphite", "Агентская", "5 финишей с подтверждением агента"),
  medal("azimuth", "По азимуту", "graphite", "Сафари", "1 зачтённый финиш"),
  medal("own-order", "Свой порядок", "graphite", "Сафари", "5 зачтённых финишей"),
  medal("final-pass", "Финальный допуск", "graphite", "Турниры", "Подтверждённое участие в финале"),
  medal("cup-bronze", "Бронза кубка", "graphite", "Турниры", "3-е место по итогам турнира"),
  medal("cup-silver", "Серебро кубка", "graphite", "Турниры", "2-е место по итогам турнира"),
  medal("cup-gold", "Золото кубка", "graphite", "Турниры", "1-е место по итогам турнира"),
  medal("tempo-change", "Смена темпа", "graphite", "Особые достижения", "Финишируй в классике и спринте", ["classicFinishes", 1], ["sprintFinishes", 1]),
  medal("old-guard", "Старая гвардия", "graphite", "Памятные", "Город спал, а вы уже искали коды. Памятный знак первого состава MADZONE.", ["oldGuard", 1]),
];

export function medalProgress(item: typeof playerMedals[number], progression?: PlayerProgression | null) {
  const counts = item.requirements.map(([metric, goal]) => ({
    metric, goal, value: progression?.[metric],
  }));
  const earned = counts.length > 0 && counts.every(({ value, goal }) => value !== undefined && value >= goal);
  return { earned, counts };
}

export function earnedMedals(progression?: PlayerProgression | null) {
  return playerMedals.filter(item => medalProgress(item, progression).earned)
    .sort((a, b) => Number(b.id === "old-guard") - Number(a.id === "old-guard"));
}

function title(id: string, name: string, tier: Tier, group: string, detail: string) {
  const path = `/images/rewards/titles/${id}`;
  return { id, name, tier, group, detail, image: `${path}-128.webp`, largeImage: `${path}-256.webp` };
}

function levelTitle(id: string, name: string, tier: Tier, level: number, xp: number) {
  const detail = `Уровень ${level} · ${xp.toLocaleString("ru")} XP`;
  return { ...title(id, name, tier, "Титулы игроков", detail), level, xp };
}

export const playerTitles = [
  levelTitle("player-rookie", "Новичок", "graphite", 1, 0),
  levelTitle("player-scout", "Разведчик", "bronze", 5, 660),
  levelTitle("player-tracker", "Следопыт", "silver", 10, 1710),
  levelTitle("player-guide", "Проводник", "gold", 20, 4560),
  levelTitle("player-legend", "Легенда MADZONE", "diamond", 30, 8410),
];

export function playerTitle(level: number) {
  return playerTitles.findLast(item => level >= item.level);
}

function finishTitle(key: string, id: string, name: string, tier: Tier, finishes: number) {
  const detail = finishes === 1 ? "1 финиш" : `${finishes} финишей`;
  return { ...title(id, name, tier, "Титулы экипажей", detail), key, finishes };
}

export const crewTitles = [
  finishTitle("signal", "crew-on-air", "Экипаж на связи", "graphite", 1),
  finishTitle("beam", "crew-high-beam", "Дальний свет", "bronze", 5),
  finishTitle("route", "crew-route-experts", "Знатоки маршрута", "silver", 15),
  finishTitle("landmark", "crew-city-marker", "Городской ориентир", "gold", 35),
  finishTitle("legend", "crew-legend", "Легендарный экипаж", "diamond", 75),
];

export function crewTitle(finishes: number, key?: string | null) {
  return crewTitles.findLast(item => finishes >= item.finishes && (key === undefined || item.key === key));
}

export const competitiveTitles = [
  title("crew-city-champion", "Чемпион города", "gold", "Соревновательные титулы",
    "1-е место по итогам сезона и минимум 3 зачётных финиша в городе за сезон"),
  title("crew-city-prize", "Призёр города", "silver", "Соревновательные титулы",
    "2-е или 3-е место по итогам сезона и минимум 3 зачётных финиша в городе за сезон"),
  title("crew-tournament-champion", "Чемпион турнира", "gold", "Соревновательные титулы",
    "1-е место по итогам официального турнира"),
];

// The server supplies only qualifying results of closed city seasons.
export function seasonTitle(place: number) {
  if (place === 1) return competitiveTitles[0];
  if (place === 2 || place === 3) return competitiveTitles[1];
}
