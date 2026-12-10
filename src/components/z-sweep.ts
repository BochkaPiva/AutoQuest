type Point = readonly [number, number];
type Sweep = { width: number; height: number; button: DOMRect; radius: number; reverse: boolean };
export const shiftTiming = { press: 72, cover: 315, brand: 170, reveal: 275, wait: 350 };

export function shiftProgress(time: number, duration: number) {
  return Math.min(1, Math.max(0, time / duration));
}

function ease(value: number) { return value * value * (3 - 2 * value); }

export function coverSweep(context: CanvasRenderingContext2D, { width, height, button, radius }: Sweep, progress: number) {
  if (progress === 1) {
    context.fillRect(0, 0, width, height);
    return;
  }
  const x = button.left + button.width / 2;
  const y = button.top + button.height / 2;
  const fromRight = x >= width * .5;
  const fromBottom = y >= height * .57;
  const point = (a: number, b: number): Point => [width * (fromRight ? 1 - a : a), height * (fromBottom ? 1 - b : b)];
  const vertices: Point[] = [[x, y], point(-.04, .105), point(1.06, .105), point(-.06, .895), point(1.06, .895)];
  const end = [.145, .405, .755, 1];
  const leading = shiftProgress(progress, .22);
  const spread = leading * 7;
  context.beginPath();
  context.roundRect(button.left - spread, button.top - spread, button.width + 2 * spread,
    button.height + 2 * spread, radius + leading * 5);
  context.fill();
  const thickness = button.height * .7 + (height * .84 - button.height * .7) * progress ** 1.36;
  context.beginPath();
  context.moveTo(x, y);
  for (let index = 0; index < end.length; index++) {
    const start = end[index - 1] ?? 0;
    const position = shiftProgress(progress - start, end[index] - start);
    const [x0, y0] = vertices[index];
    const [x1, y1] = vertices[index + 1];
    context.lineTo(x0 + (x1 - x0) * position, y0 + (y1 - y0) * position);
    if (position < 1) break;
  }
  context.lineJoin = "round";
  context.lineCap = "round";
  context.lineWidth = thickness;
  context.stroke();
}

export function revealSweep(context: CanvasRenderingContext2D, { width, height, reverse }: Sweep, progress: number) {
  context.fillRect(0, 0, width, height);
  const incline = height * .36;
  const leading = -incline + (width + incline + 2) * ease(progress);
  context.save();
  context.globalCompositeOperation = "destination-out";
  if (reverse) { context.translate(width, 0); context.scale(-1, 1); }
  context.beginPath();
  context.moveTo(-2, 0);
  context.lineTo(leading + incline, 0);
  context.lineTo(leading, height);
  context.lineTo(-2, height);
  context.closePath();
  context.fill();
  context.restore();
}
