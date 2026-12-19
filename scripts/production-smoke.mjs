const origin = new URL(process.argv[2] ?? "https://madzonegame.ru");
const assets = process.env.AUTOQUEST_ASSET_ORIGIN ? new URL(process.env.AUTOQUEST_ASSET_ORIGIN) : origin;
if (origin.protocol !== "https:" || origin.username || origin.password) throw new Error("Provide an HTTPS origin.");

async function get(path) {
  const url = new URL(path, origin);
  if (url.origin !== origin.origin && !(url.origin === assets.origin && url.protocol === "https:"
    && url.pathname.startsWith("/_next/static/"))) throw new Error("Unexpected public asset host.");
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(12_000), cache: "no-store",
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  if (url.origin !== origin.origin && !["*", origin.origin].includes(response.headers.get("access-control-allow-origin")))
    throw new Error("Static file missing cross-origin access.");
  return response;
}

const checks = {
  async dependencies() {
    const data = await (await get("/api/ready")).json();
    if (!data.ok || !data.database || !data.auth || !data.storage) throw new Error("A dependency is unavailable.");
  },
  async signIn() {
    const html = await (await get("/sign-in")).text();
    for (const [, path] of html.matchAll(/(?:src|href)="([^"]*\/_next\/static\/[^"]+)"/g)) {
      if (new URL(path, origin).origin !== assets.origin) throw new Error("Page depends on another domain for static files.");
    }
    const script = html.match(/src="([^"]*\/_next\/static\/[^"]+\.js(?:\?[^"]*)?)"/)?.[1];
    if (!html.includes("MADZONE") || !script) throw new Error("Missing sign-in page content or app script.");
    const style = html.match(/href="([^"]*\/_next\/static\/[^"]+\.css(?:\?[^"]*)?)"/)?.[1];
    if (!style) throw new Error("Missing sign-in stylesheet.");
    await Promise.all([script, style].map(async path => {
      const bytes = await (await get(path)).arrayBuffer();
      if (bytes.byteLength < 32) throw new Error("Incomplete static file.");
    }));
  },
  async mediaOrigin() {
    // An invalid draft checks the origin gate without creating a reservation or using a session.
    const response = await fetch(new URL("/api/operations/builder/invalid/media", origin), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12_000),
      headers: { Origin: origin.origin, "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" },
      body: "{}",
    });
    if (response.status !== 400 || (await response.json()).error !== "format") throw new Error("Media origin check failed.");
  },
  async regions() {
    const response = await get("/regions.json");
    const data = await response.json();
    if (data.type !== "FeatureCollection" || data.features?.length !== 85)
      throw new Error("The region map is incomplete.");
    if (origin.hostname === "madzone-live.vercel.app" && response.headers.get("access-control-allow-origin") !== "*")
      throw new Error("The public map cannot load on the primary domain.");
  },
  async cities() {
    const response = await get("/atlas-cities.json");
    const data = await response.json();
    if (data.cities?.length < 1117 || !Array.isArray(data.cities) || data.regions?.length !== 85)
      throw new Error("The city index is incomplete.");
    if (origin.hostname === "madzone-live.vercel.app" && response.headers.get("access-control-allow-origin") !== "*")
      throw new Error("The public city index cannot load on the primary domain.");
  },
  async staticImage() {
    const response = await get("/images/shum-telegram-club.jpg");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 100_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) throw new Error("The static image is incomplete.");
  },
};

const names = Object.keys(checks);
const results = await Promise.allSettled(Object.values(checks).map(check => check()));
for (const [index, result] of results.entries()) {
  if (result.status === "fulfilled") console.log(`${names[index]}: OK`);
  else {
    console.error(`${names[index]}: ${result.reason.message}`);
    process.exitCode = 1;
  }
}
