import { blinkAt, ceoPose, drawCeo, drawDizzyStars, groundShadow, lerpCeoPose, type CeoExpression, type CeoPose, type CeoPoseName, type Ctx } from "@baton/art";
import { CEO_FEET, CEO_X } from "./render-layout";

// The CEO stands beside the cabinet and reacts: points at the first baton, cheers a filing,
// sweats when the stack climbs, and goes dizzy when the cabinet comes down.
const SCALE = 0.98;
const BLEND_MS = 180;
const CHEER_MS = 950;
const HIP = 112;

export type Mood = "invite" | "idle" | "focused" | "worried" | "cheer" | "big" | "crash" | "proud" | "sad";

interface Look {
  readonly pose: CeoPoseName;
  readonly expression: CeoExpression;
}

const LOOKS: Readonly<Record<Mood, Look>> = {
  invite: { pose: "point", expression: "delighted" },
  idle: { pose: "idle", expression: "neutral" },
  focused: { pose: "wait", expression: "focused" },
  worried: { pose: "wait", expression: "surprised" },
  cheer: { pose: "cheer", expression: "delighted" },
  big: { pose: "cheer", expression: "delighted" },
  crash: { pose: "crash", expression: "dizzy" },
  proud: { pose: "cheer", expression: "delighted" },
  sad: { pose: "sad", expression: "vexed" },
};

export interface MoodInput {
  readonly now: number;
  readonly inviting: boolean;
  readonly height: number;
  readonly secondsLeft: number;
  readonly cheerAt: number;
  readonly cheerCount: number;
  readonly end: "full" | "time" | null;
  readonly rows: number;
}

export function moodOf(m: MoodInput): Mood {
  if (m.end === "full") return "crash";
  if (m.end === "time") return m.rows > 0 ? "proud" : "sad";
  if (m.now - m.cheerAt < CHEER_MS) return m.cheerCount >= 2 ? "big" : "cheer";
  if (m.inviting) return "invite";
  if (m.height >= 10) return "worried";
  if (m.secondsLeft <= 10) return "focused";
  return "idle";
}

export class CeoActor {
  private mood: Mood = "invite";
  private from: CeoPose | null = null;
  private since = -1e9;
  private last: CeoPose | null = null;

  draw(ctx: Ctx, mood: Mood, now: number, sinceMood: number): void {
    if (mood !== this.mood) {
      this.from = this.last;
      this.since = now;
      this.mood = mood;
    }
    const look = LOOKS[mood];
    const t = now / 1000;
    let pose = ceoPose(look.pose, look.pose === "crash" ? 0.3 + t * 0.2 : t);
    const k = Math.min(1, (now - this.since) / BLEND_MS);
    if (this.from !== null && k < 1) pose = lerpCeoPose(this.from, pose, k);
    this.last = pose;
    const hop = mood === "big" || mood === "proud" ? Math.abs(Math.sin(((now - sinceMood) / 1000) * 9)) * 46 * Math.max(0, 1 - (now - sinceMood) / 900) : 0;
    groundShadow(ctx, CEO_X, CEO_FEET, 96 - hop * 0.4, 16, 0.2);
    drawCeo(ctx, {
      x: CEO_X,
      y: CEO_FEET - HIP * SCALE - hop,
      scale: SCALE,
      pose,
      expression: look.expression,
      blink: mood === "crash" ? 0 : blinkAt(t, 3),
      facing: -1,
    });
    if (mood === "crash") drawDizzyStars(ctx, CEO_X - 10, CEO_FEET - 300, t * 1.4, 0.8);
  }
}
