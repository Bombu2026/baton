export interface Finding {
  readonly line: number;
  readonly token: string;
}

const APPROXIMATED = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh",
  "acosh", "atanh", "exp", "expm1", "log", "log1p", "log2", "log10", "cbrt", "hypot", "pow",
]);

const MATH_ACCESS = /\bMath\b(\s*\.\s*([A-Za-z_$][\w$]*))?/g;
const BANNED_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bDate\b/, "Date"],
  [/\bperformance\b/, "performance"],
  [/\*\*/, "**"],
];

type Mode = "code" | "line" | "block" | "'" | "\"";

const blank = (c: string): string => (c === "\n" ? "\n" : " ");

// Comments and quoted strings become spaces (line breaks kept). Template literals stay code,
// so an interpolation cannot hide a call.
export function stripCommentsAndStrings(source: string): string {
  let mode: Mode = "code";
  let out = "";
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    const pair = c + (source[i + 1] ?? "");
    if (mode === "code") {
      if (pair === "//" || pair === "/*") {
        mode = pair === "//" ? "line" : "block";
        out += "  ";
        i++;
      } else {
        if (c === "'" || c === "\"") mode = c;
        out += c;
      }
    } else if (mode === "line") {
      if (c === "\n") mode = "code";
      out += blank(c);
    } else if (mode === "block") {
      if (pair === "*/") {
        mode = "code";
        out += "  ";
        i++;
      } else out += blank(c);
    } else if (c === "\\") {
      out += " " + blank(source[i + 1] ?? " ");
      i++;
    } else if (c === mode) {
      mode = "code";
      out += c;
    } else out += blank(c);
  }
  return out;
}

function findingsInLine(text: string, line: number): Finding[] {
  const found: Finding[] = [];
  for (const match of text.matchAll(MATH_ACCESS)) {
    const member = match[2];
    if (member === undefined) found.push({ line, token: "Math (indirect access)" });
    else if (member === "random" || APPROXIMATED.has(member)) found.push({ line, token: `Math.${member}` });
  }
  for (const [pattern, token] of BANNED_WORDS) {
    if (pattern.test(text)) found.push({ line, token });
  }
  return found;
}

export function findForbidden(source: string): readonly Finding[] {
  return stripCommentsAndStrings(source)
    .split("\n")
    .flatMap((text, index) => findingsInLine(text, index + 1));
}
