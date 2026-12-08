// Manrope for titles and numbers, DM Sans for running text. Both are self-hosted by the
// site (OFL) in apps/site/public/fonts/, which Vite serves at "./fonts/".

export const FONT_DISPLAY = 'Manrope, "DM Sans", system-ui, sans-serif';
export const FONT_TEXT = '"DM Sans", Manrope, system-ui, sans-serif';

const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT = "U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF";

export interface FontSpec {
  readonly family: string;
  readonly file: string;
  readonly weight: string;
  readonly unicodeRange: string;
}

export const FONT_FILES: readonly FontSpec[] = Object.freeze([
  { family: "Manrope", file: "manrope-latin.woff2", weight: "200 800", unicodeRange: LATIN },
  { family: "Manrope", file: "manrope-latin-ext.woff2", weight: "200 800", unicodeRange: LATIN_EXT },
  { family: "DM Sans", file: "dm-sans-latin.woff2", weight: "100 1000", unicodeRange: LATIN },
  { family: "DM Sans", file: "dm-sans-latin-ext.woff2", weight: "100 1000", unicodeRange: LATIN_EXT },
]);

/** Joins a base URL ("./fonts/", "/fonts", "https://…/fonts/") and a file name. */
export function fontUrl(base: string, file: string): string {
  return base.endsWith("/") ? `${base}${file}` : `${base}/${file}`;
}

/**
 * Registers both families on `document.fonts` and waits for them. Canvas text only
 * uses a web font once it is loaded, so call this before the first frame.
 */
export async function loadArtFonts(base = "./fonts/"): Promise<void> {
  const faces = FONT_FILES.map(
    (f) => new FontFace(f.family, `url(${fontUrl(base, f.file)})`, { weight: f.weight, unicodeRange: f.unicodeRange }),
  );
  const loaded = await Promise.all(faces.map((face) => face.load()));
  for (const face of loaded) document.fonts.add(face);
}
