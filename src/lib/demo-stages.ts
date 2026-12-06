export const demoGameTitle = "Завод №7";
export const demoDuration = 90 * 60 * 1000;

export const demoTasks = [
  {
    title: "Старая афиша",
    task: "На старой афише обведена строка «Signal / Tunnel / Relay / 7 / 3». Соберите из неё код.",
    hint: "Возьмите первые буквы слов, затем допишите обе цифры.",
  },
  {
    title: "Записка на стекле",
    task: "На стекле осталась надпись «7 K 9 M A». Тот, кто её оставил, читал с другой стороны.",
    hint: "Попробуйте читать справа налево.",
  },
] as const;
