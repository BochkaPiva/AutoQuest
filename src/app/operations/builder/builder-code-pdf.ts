import fontkit from "@pdf-lib/fontkit";
import { PageSizes, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { codeGroupLabel, type CodeSheetStage } from "@/lib/builder-code-plan";

export async function makeCodePdf(title: string, stages: CodeSheetStage[]) {
  const response = await fetch("/fonts/golos/GolosText.ttf");
  if (!response.ok) throw new Error("Font unavailable");
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const textFont = await document.embedFont(await response.arrayBuffer(), { subset: true });
  const codeFont = await document.embedFont(StandardFonts.CourierBold);
  document.setTitle(`Коды · ${title}`);
  document.setCreator("MADZONE");
  const supported = new Set(textFont.getCharacterSet());
  const [width, height] = PageSizes.A4;
  const edge = 38;
  const bodyWidth = width - edge * 2;
  const bottom = 53;
  const ink = rgb(.075, .085, .1);
  const muted = rgb(.33, .36, .41);
  const line = rgb(.77, .79, .82);

  function wrap(text: string, size: number) {
    const characters = Array.from(text.replace(/\s+/gu, " ").trim(), character =>
      supported.has(character.codePointAt(0)!) ? character : "?");
    const rows: string[] = [];
    let row = "";
    for (const character of characters) {
      if (textFont.widthOfTextAtSize(row + character, size) <= bodyWidth) {
        row += character;
        continue;
      }
      const gap = row.lastIndexOf(" ");
      rows.push(gap > 0 ? row.slice(0, gap) : row);
      row = (gap > 0 ? row.slice(gap + 1) : "") + character;
    }
    if (row.trim()) rows.push(row.trim());
    return rows;
  }

  let page = document.addPage(PageSizes.A4);
  let y = height - edge;

  function write(text: string, size: number, color = ink) {
    page.drawText(text, { x: edge, y, font: textFont, size, color });
    y -= size + 5;
  }

  function rule() {
    page.drawLine({ start: { x: edge, y }, end: { x: width - edge, y }, color: line, thickness: .6 });
    y -= 18;
  }

  function header() {
    write("MADZONE  /  Ведомость кодов", 12, muted);
    y -= 5;
    for (const row of wrap(title, 21)) write(row, 21);
    write("+ — бонусный код", 10, muted);
    y -= 4;
    rule();
  }

  function nextPage() {
    page = document.addPage(PageSizes.A4);
    y = height - edge;
    header();
  }

  function locationHeading(stage: CodeSheetStage, continuation = false) {
    const title = `${stage.position}. ${stage.title}${continuation ? " · продолжение" : ""}`;
    for (const row of wrap(title, 15)) write(row, 15);
  }

  header();
  for (const stage of stages) {
    const headline = wrap(`${stage.position}. ${stage.title}`, 15);
    if (y - headline.length * 20 - 64 < bottom) nextPage();
    locationHeading(stage);
    if (stage.missing) write(`Осталось выпустить: ${stage.missing}`, 10, muted);
    if (stage.invalid) write(`Есть пустые или повторяющиеся коды: ${stage.invalid}`, 10, muted);
    if (!stage.groups.length) write("Готовых кодов пока нет", 11, muted);
    for (const group of stage.groups) {
      const columns = 7;
      const rowHeight = 24;
      if (y - rowHeight - 20 < bottom) {
        nextPage();
        locationHeading(stage, true);
      }
      write(`${codeGroupLabel(group.category)} · ${group.codes.length}`, 11, muted);
      for (let offset = 0; offset < group.codes.length; offset += columns) {
        if (y - rowHeight < bottom) {
          nextPage();
          locationHeading(stage, true);
          write(`${codeGroupLabel(group.category)} · продолжение`, 11, muted);
        }
        group.codes.slice(offset, offset + columns).forEach(({ value, isBonus }, column) => {
          const x = edge + column * bodyWidth / columns;
          page.drawRectangle({ x, y: y - 1, width: 9, height: 9, borderWidth: .7, borderColor: muted });
          page.drawText(value, { x: x + 14, y, size: 10, font: codeFont, color: ink });
          if (isBonus) page.drawText("+", { x: x + 17 + codeFont.widthOfTextAtSize(value, 10), y, size: 10, font: codeFont, color: muted });
        });
        y -= rowHeight;
      }
    }
    y -= 2;
    rule();
  }
  const pages = document.getPages();
  pages.forEach((page, index) => {
    page.drawText(`${index + 1} / ${pages.length}`, { x: width - edge - 40, y: 29, font: textFont, size: 10, color: muted });
  });
  return document.save();
}
