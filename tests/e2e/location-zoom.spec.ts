import { expect, test } from "@playwright/test";
import { login } from "./fixture-session";

test.use({ viewport: { width: 1440, height: 880 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });

test("зум к курсору сохраняет контуры при задержке уличного слоя", async ({ page, context, baseURL }, info) => {
  await login(context, baseURL!, "reviewer", true);
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let requests = 0;
  await page.route("https://tile.openstreetmap.org/**", async route => {
    requests++;
    await delayed;
    await route.fulfill({ contentType:"image/svg+xml", body:
      '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#eee"/><path d="M0 128H256M128 0V256" stroke="white" stroke-width="16"/></svg>' });
  });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/operations/admin?section=locations");
  const map = page.locator(".leaflet-container");
  const label = map.locator('[title="Приблизить · Омск"]');
  await expect(map.locator(".leaflet-overlay-pane path").first()).toBeVisible();
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  // Match the geographic anchor of the 28px label, not its text.
  const x = box.x + 5, y = box.y + 14;
  try {
    await page.mouse.move(x, y);
    const zoom = async () => Number(await map.getAttribute("data-zoom"));
    const start = await zoom();
    // Trackpad-sized events in a single burst should accumulate even during movement.
    const frames = await map.evaluate(async (node, point) => {
      const samples: Array<[number, boolean]> = [];
      for (let frame=0; frame<45; frame++) {
        if (frame<18) node.dispatchEvent(new WheelEvent("wheel", {bubbles:true,cancelable:true,
          deltaY:-10,clientX:point.x,clientY:point.y}));
        await new Promise(requestAnimationFrame);
        const zoom = Number(node.getAttribute("data-zoom"));
        const visible = [...node.querySelectorAll<SVGPathElement>(".leaflet-overlay-pane path")].some(path => {
          const matrix = path.getScreenCTM();
          return matrix && path.isPointInFill(new DOMPoint(point.x,point.y).matrixTransform(matrix.inverse()));
        });
        samples.push([zoom,visible]);
      }
      return samples;
    },{x,y});
    expect(frames.filter(([z])=>z>start && z<start+3.8).length).toBeGreaterThan(5);
    expect(frames.filter(([,visible])=>!visible)).toEqual([]);
    expect(await zoom()).toBeGreaterThan(start+3.7);
    await expect.poll(()=>requests).toBeGreaterThan(0);
    const end = (await label.boundingBox())!;
    expect(Math.hypot(end.x-box.x,end.y-box.y)).toBeLessThan(14);
    await page.screenshot({path:info.outputPath("waiting.png")});
  } finally {release();}
  await expect(map.locator(".leaflet-tile-loaded").first()).toBeVisible();
  await expect(map).toHaveAttribute("data-loaded","true");
  await expect(map.locator(".leaflet-overlay-pane path").first()).toHaveCSS("pointer-events","none");
  await page.mouse.wheel(0,-60);
  await expect.poll(async()=>Number(await map.getAttribute("data-zoom"))).toBeGreaterThan(7.5);
  await page.getByRole("button",{name:"Вся Россия"}).click();
  await expect(label).toBeVisible();
  await expect(map).toHaveAttribute("data-moving","false");
  await page.getByRole("searchbox").fill("Омск");
  await page.getByRole("button",{name:"Омск Омская область"}).click();
  await expect(map).toHaveAttribute("data-zoom","12.00");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.getByRole("button",{name:"Вся Россия"}).click();
  await label.click();
  await expect(map).toHaveAttribute("data-zoom","12.00");
  expect(errors).toEqual([]);
});

test("область приближается по контуру без прямоугольной рамки и подсказки поверх карты", async ({page,context,baseURL}, info) => {
  await login(context,baseURL!,"reviewer",true);
  await page.route("https://tile.openstreetmap.org/**",route=>route.abort());
  await page.goto("/operations/admin?section=locations");
  const map=page.locator(".leaflet-container");
  await expect(map.locator(".leaflet-overlay-pane path").first()).toBeVisible();
  const omsk=map.locator('[title="Приблизить · Омск"]');
  await expect(omsk).toBeVisible();
  const box=(await omsk.boundingBox())!;
  const x=box.x+5, y=box.y-4;
  await page.mouse.move(x,y);
  await expect(page.getByText("Омская область",{exact:true}).filter({visible:true}).first()).toBeVisible();
  await expect(map.locator(".leaflet-tooltip")).toHaveCount(0);
  expect(await page.evaluate(({x,y})=>getComputedStyle(document.elementFromPoint(x,y)!).outlineStyle,{x,y})).toBe("none");
  await page.screenshot({path:info.outputPath("omsk-region.png")});
  await page.mouse.click(x,y);
  await expect(map).toHaveAttribute("data-streets","true");
  await expect(map).toHaveAttribute("data-moving","false");
});
