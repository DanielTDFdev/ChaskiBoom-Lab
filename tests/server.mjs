import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/ChaskiBoom-Lab/"))
    return res.writeHead(404).end();
  const file = "dist/" + (url.pathname.slice(16) || "index.html");
  try {
    const content = await readFile(file);
    res
      .writeHead(200, { "Content-Type": types[extname(file)] ?? "text/plain" })
      .end(content);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4180, "127.0.0.1");
