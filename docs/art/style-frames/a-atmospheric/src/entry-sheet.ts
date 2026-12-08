import { renderSheet } from "./sheet";
import { whenFontsReady } from "./fonts";

const canvas = document.querySelector<HTMLCanvasElement>("#sheet");
if (canvas) void whenFontsReady().then(() => renderSheet(canvas));
