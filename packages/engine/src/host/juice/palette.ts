export interface JuicePalette {
  readonly spark: string;
  readonly good: string;
  readonly great: string;
  readonly perfect: string;
  readonly miss: string;
  readonly text: string;
  readonly outline: string;
  readonly ring: string;
  readonly flash: string;
  readonly dust: string;
  readonly bill: string;
  readonly confetti: readonly string[];
  readonly banner: string;
  readonly bannerText: string;
  readonly overlay: string;
  readonly panel: string;
  /** Fill of the entry and exit transitions. */
  readonly curtain: string;
}

// Baton colours from DESIGN.md. Every game can override any of them while the art direction moves.
export const BATON_PALETTE: JuicePalette = {
  spark: "#ffd98a",
  good: "#8af0b4",
  great: "#5aea98",
  perfect: "#e8bc60",
  miss: "#ff6b5e",
  text: "#ffffff",
  outline: "#0a1c15",
  ring: "#edf4eb",
  flash: "#ffffff",
  dust: "#edf4eb",
  bill: "#7fd99a",
  confetti: ["#e8bc60", "#5aea98", "#8af0b4", "#edf4eb", "#ff8a5e"],
  banner: "#5aea98",
  bannerText: "#0a1c15",
  overlay: "#0a1c15",
  panel: "#10271e",
  curtain: "#5aea98",
};

export const DEFAULT_FONT = "Manrope, system-ui, sans-serif";

export const mergePalette = (base: JuicePalette, over: Partial<JuicePalette> = {}): JuicePalette => ({ ...base, ...over });
