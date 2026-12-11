import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024 || port >= 65535) throw new Error("Provide a local HTTPS port.");
const upstreamPort = port + 1;
const directory = mkdtempSync(join(tmpdir(), "madzone-playwright-"));
const keyPath = join(directory, "key.pem");
const certPath = join(directory, "cert.pem");
const configPath = join(directory, "openssl.cnf");
let tls;
try {
  writeFileSync(configPath, "[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes", "-days", "1",
    "-config", configPath, "-subj", "/CN=localhost",
    "-keyout", keyPath, "-out", certPath,
  ], { stdio: "pipe" });
  tls = { key: readFileSync(keyPath), cert: readFileSync(certPath) };
} finally {
  for (const file of [keyPath, certPath, configPath]) rmSync(file, { force: true });
  rmdirSync(directory);
}

const require = createRequire(import.meta.url);
const next = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(upstreamPort),
], { stdio: "inherit", env: { ...process.env, AUTOQUEST_URL: `https://127.0.0.1:${port}` } });

const proxy = createServer(tls, (browser, response) => {
  const upstream = request({
    hostname: "127.0.0.1",
    port: upstreamPort,
    method: browser.method,
    path: browser.url,
    headers: { ...browser.headers, "x-forwarded-proto": "https" },
  }, result => {
    response.writeHead(result.statusCode, result.headers);
    result.pipe(response);
  });
  upstream.on("error", () => { if (!response.headersSent) response.writeHead(502); response.end(); });
  response.on("close", () => upstream.destroy());
  browser.pipe(upstream);
});
proxy.listen(port, "127.0.0.1");

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  next.kill();
  proxy.closeAllConnections();
  proxy.close(() => process.exit(code));
}
proxy.on("error", error => { console.error(error.message); stop(1); });
next.on("exit", code => stop(code ?? 1));
process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
