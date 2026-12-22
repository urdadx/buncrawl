// Writes the brand files from the nav's mark (a green square with a dark one inside):
//   public/favicon.svg, favicon.ico, apple-touch-icon.png and og.png (the share card, from scripts/og.html)
//   and the docs' favicon.svg, apple-icon.png and logo.svg (apps/docs/public).
// Run from apps/landing: node scripts/brand.mjs  (needs Google Chrome for the share card)
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const GREEN = "#7cd941";
const INK = "#1d1d1d";
// the nav draws a 20px square with an 8px one in the middle
const mark = (pad = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${20 + 2 * pad} ${20 + 2 * pad}">` +
  (pad ? `<rect x="${-pad}" y="${-pad}" width="${20 + 2 * pad}" height="${20 + 2 * pad}" fill="${GREEN}"/>` : "") +
  `<rect width="20" height="20" fill="${GREEN}"/><rect x="6" y="6" width="8" height="8" fill="${INK}"/></svg>\n`;

const png = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();

// an .ico holding PNGs (Vista and later read these)
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

const pub = (p) => fileURLToPath(new URL(`../public/${p}`, import.meta.url));
const docs = (p) => fileURLToPath(new URL(`../../docs/public/${p}`, import.meta.url));
await mkdir(docs(""), { recursive: true });

const icon = mark();
// iOS rounds the corners itself and wants no transparency, so the home-screen icon gets a green margin
const touch = await png(mark(4), 180);
const sizes = [16, 32, 48];
const icoFile = ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(icon, size) }))));

await Promise.all([
  writeFile(pub("favicon.svg"), icon),
  writeFile(pub("favicon.ico"), icoFile),
  writeFile(pub("apple-touch-icon.png"), touch),
  writeFile(docs("favicon.svg"), icon),
  writeFile(docs("apple-icon.png"), touch),
  writeFile(docs("logo.svg"), icon),
]);

const chrome = process.env.CHROME ?? "google-chrome";
execFileSync(chrome, [
  "--headless=new",
  "--hide-scrollbars",
  "--force-device-scale-factor=1",
  "--window-size=1200,630",
  "--virtual-time-budget=3000",
  "--allow-file-access-from-files",
  `--screenshot=${pub("og.png")}`,
  new URL("./og.html", import.meta.url).href,
], { stdio: "ignore" });
await writeFile(pub("og.png"), await sharp(pub("og.png")).png({ compressionLevel: 9, palette: false }).toBuffer());
console.log("wrote favicons, og.png and the docs' icons");
