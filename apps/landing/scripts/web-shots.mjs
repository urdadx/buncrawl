// Turns screenshots into the thumbnails of the landing's "Any page" orbit (Coverage.tsx).
//
// Capture first, with buncrawl itself, one PNG per page named <kind>--<anything>.png:
//   buncrawl scrape <url> --render --screenshot <dir>/docs--example-com.png
//
// Then: node scripts/web-shots.mjs <dir>
// It writes src/assets/web-shots/<kind>/NN.webp (320x180, the top of the page) and src/assets/web-shots/index.json.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const kinds = ["docs", "article", "store", "brand"];
const aliases = { news: "article" };
const PER_KIND = 18;

const [dir] = process.argv.slice(2);
if (!dir) throw new Error("usage: node scripts/web-shots.mjs <dir>");

const byKind = Object.fromEntries(kinds.map((k) => [k, []]));
for (const f of (await readdir(dir)).sort()) {
  const m = f.match(/^([a-z]+)--(.+)\.png$/);
  if (!m) continue;
  const kind = aliases[m[1]] ?? m[1];
  if (!byKind[kind]) continue;
  byKind[kind].push({ file: join(dir, f), host: m[2] });
}

const out = {};
for (const kind of kinds) {
  const target = join("src/assets/web-shots", kind);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  // one kind's thumbnails at a time, written in parallel
  out[kind] = await Promise.all(
    byKind[kind].slice(0, PER_KIND).map(async (s, i) => {
      const name = `${String(i + 1).padStart(2, "0")}.webp`;
      await sharp(await readFile(s.file)).resize(1280, 720, { fit: "cover", position: "top" }).resize(320, 180).webp({ quality: 72 }).toFile(join(target, name));
      return { file: `${kind}/${name}`, host: s.host };
    }),
  );
  console.log(kind, out[kind].length);
}
await writeFile("src/assets/web-shots/index.json", `${JSON.stringify(out, null, 2)}\n`);
