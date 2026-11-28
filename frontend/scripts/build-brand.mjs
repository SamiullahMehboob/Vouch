import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const brandDir = path.resolve(process.cwd(), "public/brand");
const markSvg = fs.readFileSync(path.join(brandDir, "vouch-mark.svg"));
const darkLogoSvg = fs.readFileSync(path.join(brandDir, "vouch-logo-dark.svg"));

async function makeSquareIcon(size, filename, paddingRatio = 0.16) {
  const innerSize = Math.round(size * (1 - paddingRatio * 2));
  const markPng = await sharp(markSvg, { density: 300 })
    .resize(innerSize, innerSize, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: "#0A0A0A",
    },
  })
    .composite([{ input: markPng, gravity: "center" }])
    .png()
    .toFile(path.join(brandDir, filename));
}

async function makeOgImage() {
  const width = 1200;
  const height = 630;
  const logoPng = await sharp(darkLogoSvg, { density: 300 })
    .resize(840, 220, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: "#0A0A0A",
    },
  })
    .composite([{ input: logoPng, gravity: "center" }])
    .png()
    .toFile(path.join(brandDir, "og-image.png"));
}

async function makeFaviconIco() {
  const sizes = [16, 32, 48];
  const tempFiles = [];
  for (const s of sizes) {
    const out = path.join(brandDir, `.tmp-fav-${s}.png`);
    const inner = Math.round(s * 0.8);
    const markPng = await sharp(markSvg, { density: 300 })
      .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

    await sharp({
      create: {
        width: s,
        height: s,
        channels: 4,
        background: "#0A0A0A",
      },
    })
      .composite([{ input: markPng, gravity: "center" }])
      .png()
      .toFile(out);
    tempFiles.push(out);
  }

  execFileSync("convert", [...tempFiles, path.join(brandDir, "favicon.ico")]);
  for (const f of tempFiles) fs.unlinkSync(f);
}

async function main() {
  await makeSquareIcon(180, "apple-touch-icon.png");
  await makeSquareIcon(192, "icon-192.png");
  await makeSquareIcon(512, "icon-512.png");
  await makeOgImage();
  await makeFaviconIco();
  console.log("Generated Vouch brand PNGs and favicon.ico in public/brand/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
