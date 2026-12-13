export const channelFields = {
  intro: "Приглашение ШУМа и вопрос",
  first: "Документ первого оператора",
  second: "Документ второго оператора",
  answer: "Общий ответ",
  ending: "Сообщение ШУМа для экипажа",
};

export type ChannelScript = Record<keyof typeof channelFields, string>;
export type ChannelState = Partial<Omit<ChannelScript, "answer">> & {
  version: number; slot: 0 | 1 | 2; solo: boolean; firstTaken: boolean; secondTaken: boolean;
};
export type ChannelOperation = "first" | "second" | "answer" | "leave";

export const sampleChannel: ChannelScript = {
  intro: "В эфир вклинилась чужая передача. Сверьте записи и назовите позывной подменённой станции.",
  first: "Журнал дежурного\nСевер — 88,4 МГц. Маяк — 96,2 МГц.\n\n23:04   Север\n23:07   Маяк\n23:11   Маяк\n23:16   Север\n23:18   Маяк",
  second: "Лента приёмника\nЧасы спешили на две минуты. Частота в МГц.\n\n23:04   96,2\n23:06   88,4\n23:09   96,2\n23:13   88,4\n23:18   88,4\n23:20   96,2",
  answer: "Маяк",
  ending: "Есть совпадение! В 23:11 кто-то вышел под позывным «Маяк» на частоте «Севера». Нашёл запись дежурного.\n\n«ШУМ, я услышал свой голос, хотя даже не касался микрофона. Эфир заглушил я сам».",
};
