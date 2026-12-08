const FACES = ["800 20px Manrope", "700 20px Manrope", "400 20px 'DM Sans'", "700 20px 'DM Sans'"] as const;

export async function whenFontsReady(): Promise<void> {
  await Promise.all(FACES.map((face) => document.fonts.load(face)));
}
