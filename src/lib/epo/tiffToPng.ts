import { PNG } from "pngjs";
import UTIF from "utif";

/**
 * Converts the first page of a TIFF (OPS delivers bi-level CCITT G4 pages,
 * usually 300 dpi) to a grayscale PNG browsers can display. Pages wider than
 * `maxWidth` are downscaled by an integer factor with box filtering, which
 * also smooths the bi-level text.
 */
export function tiffToPng(tiff: Buffer, maxWidth = 1700): Buffer {
  const ab = tiff.buffer.slice(tiff.byteOffset, tiff.byteOffset + tiff.byteLength) as ArrayBuffer;
  const ifds = UTIF.decode(ab);
  if (!ifds.length) throw new Error("TIFF contains no image");
  const ifd = ifds[0];
  UTIF.decodeImage(ab, ifd, ifds);
  const rgba = UTIF.toRGBA8(ifd);
  const w = ifd.width;
  const h = ifd.height;
  if (!w || !h || rgba.length < w * h * 4) throw new Error("TIFF could not be decoded");

  const f = Math.max(1, Math.ceil(w / maxWidth));
  const ow = Math.floor(w / f);
  const oh = Math.floor(h / f);
  const png = new PNG({ width: ow, height: oh, colorType: 0 });
  const n = f * f;
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      let sum = 0;
      for (let dy = 0; dy < f; dy++) {
        const row = (y * f + dy) * w;
        for (let dx = 0; dx < f; dx++) {
          const i = (row + x * f + dx) * 4;
          // luminance, composited on white
          const a = rgba[i + 3] / 255;
          sum += (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
        }
      }
      const v = Math.round(sum / n);
      const o = (y * ow + x) * 4;
      png.data[o] = v;
      png.data[o + 1] = v;
      png.data[o + 2] = v;
      png.data[o + 3] = 255;
    }
  }
  return PNG.sync.write(png, { colorType: 0 });
}
