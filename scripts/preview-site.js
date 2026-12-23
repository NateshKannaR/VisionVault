"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const root = path.resolve(__dirname, "../dist/site");
const port = Number(process.env.PORT || 8080);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".mp4": "video/mp4",
  ".zip": "application/zip",
};

if (!fs.existsSync(path.join(root, "index.html"))) {
  console.error("Run npm run build before starting the preview.");
  process.exit(1);
}

const server = http.createServer((request, response) => {
  const respond = (status) => { response.writeHead(status).end(); };
  if (request.method !== "GET" && request.method !== "HEAD") return respond(405);
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    return respond(400);
  }
  const requested = path.resolve(root, "." + pathname);
  if (requested !== root && !requested.startsWith(root + path.sep)) return respond(404);
  const isDirectory = fs.statSync(requested, { throwIfNoEntry: false })?.isDirectory();
  const file = isDirectory ? path.join(requested, "index.html") : requested;
  const stats = fs.statSync(file, { throwIfNoEntry: false });
  if (!stats?.isFile()) return respond(404);
  // Match the deployed server's single byte range support for media seeks.
  const range = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0;
  let end = stats.size - 1;
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, stats.size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end || !Number.isSafeInteger(start)) {
      response.writeHead(416, {"Content-Range": `bytes */${stats.size}`}).end();
      return;
    }
  }
  const stream = fs.createReadStream(file, range ? {start, end} : {});
  response.on("close", () => stream.destroy());
  stream.once("error", () => respond(404));
  stream.once("open", () => {
    response.writeHead(range ? 206 : 200, {
      "Accept-Ranges": "bytes",
      ...(range ? {"Content-Range": `bytes ${start}-${end}/${stats.size}`} : {}),
      "Content-Type": mimeTypes[path.extname(file).toLowerCase()] || "text/plain; charset=utf-8",
      "Content-Length": end - start + 1,
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      stream.destroy();
      response.end();
    } else {
      stream.pipe(response);
    }
  });
});
server.listen(port, "127.0.0.1", () => {
  console.log(`VisionVault preview at http://127.0.0.1:${server.address().port}`);
});
