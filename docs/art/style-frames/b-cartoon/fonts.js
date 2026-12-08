// Manrope is the brand display face, self-hosted by the site (OFL).
const MANROPE = new URL("../../../../apps/site/public/fonts/manrope-latin.woff2", import.meta.url);

/** @returns {Promise<void>} */
export async function loadFonts() {
  const face = new FontFace("Manrope", `url(${MANROPE.href})`, { weight: "200 800" });
  document.fonts.add(await face.load());
}
