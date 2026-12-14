import type { GameMedia } from "./game-media";

export type ChannelRole = {
  id?: string;
  title: string; text: string; answer?: string; media?: GameMedia & { name?: string };
};
type Base = { intro: string; ending: string; answer: string };
export type ChannelScript = Base & {
  required: boolean; mode: "shared" | "individual"; roles: ChannelRole[];
};
export type SavedChannel = ChannelScript | (Base & { first: string; second: string });

export function channelScript(data: SavedChannel): ChannelScript {
  if ("roles" in data) return data;
  return { intro: data.intro, ending: data.ending, answer: data.answer, required: false, mode: "shared",
    roles: [data.first, data.second].map((text, i) => ({ id: String(i+1), title: `Оператор ${i+1}`, text })) };
}

export function validChannel(data: SavedChannel) {
  const script = channelScript(data);
  const valid = (s?: string, max = 1200) => typeof s === "string" && s.trim() && s.length <= max;
  return valid(script.intro) && valid(script.ending) && (script.mode === "individual" || valid(script.answer, 80))
    && Array.isArray(script.roles) && script.roles.length > 0 && script.roles.length <= 20
    && script.roles.every(role => valid(role.title,60) && valid(role.text)
      && (script.mode === "shared" || valid(role.answer,80)));
}

export type ChannelState = Pick<ChannelScript,"intro" | "required" | "mode"> & {
  version: number; ending?: string; combine: boolean; canJoin: boolean;
  roles: { title: string; text?: string; media?: GameMedia; taken: boolean; mine: boolean; solved: boolean }[];
};
export type ChannelOperation = `${"join" | "leave" | "answer"}:${number}`;

export const sampleChannel = channelScript({
  intro: "В эфир вклинилась чужая передача. Сверьте записи и назовите позывной подменённой станции.",
  first: "Журнал дежурного\nСевер — 88,4 МГц. Маяк — 96,2 МГц.\n\n23:04   Север\n23:07   Маяк\n23:11   Маяк\n23:16   Север\n23:18   Маяк",
  second: "Лента приёмника\nЧасы спешили на две минуты. Частота в МГц.\n\n23:04   96,2\n23:06   88,4\n23:09   96,2\n23:13   88,4\n23:18   88,4\n23:20   96,2",
  answer: "Маяк",
  ending: "Есть совпадение! В 23:11 кто-то вышел под позывным «Маяк» на частоте «Севера». Нашёл запись дежурного.\n\n«ШУМ, я услышал свой голос, хотя даже не касался микрофона. Эфир заглушил я сам».",
});
