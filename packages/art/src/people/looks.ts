// The Baton Corporation staff: four original characters, each readable by silhouette alone.

import { CLOTH, GOLD, HAIR, SKIN, CORAL, SHIRT, SUIT, type Ramp } from "../palette";

export type HairStyle = "curls" | "spikes" | "puff" | "fringe";
export type TopStyle = "hoodie" | "vest" | "blazer" | "shirt";
export type Accessory = "lanyard" | "glasses" | "earrings" | "visor" | "mustache" | "freckles" | "pens" | "headset";

export interface Build {
  /** Thigh and shin lengths. */
  readonly thigh: number;
  readonly shin: number;
  readonly legR: number;
  readonly torsoH: number;
  /** Half widths. */
  readonly shoulder: number;
  readonly waist: number;
  /** Forward bulge of the belly. */
  readonly belly: number;
  readonly upperArm: number;
  readonly forearm: number;
  readonly armR: number;
  readonly neck: number;
  readonly head: number;
}

export interface EmployeeLook {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly build: Build;
  readonly skin: Ramp;
  readonly hair: Ramp;
  readonly hairStyle: HairStyle;
  readonly top: TopStyle;
  readonly topRamp: Ramp;
  /** Shirt, inner top or lining. */
  readonly inner: Ramp;
  readonly trousers: Ramp;
  readonly shoes: Ramp;
  readonly accent: Ramp;
  readonly shortSleeves: boolean;
  readonly accessories: readonly Accessory[];
}

/** Lanky intern: copper curls, freckles, mint hoodie, lanyard, sneakers. */
const intern: EmployeeLook = {
  id: "intern",
  name: "Juno",
  role: "Intern",
  build: { thigh: 50, shin: 50, legR: 13.5, torsoH: 72, shoulder: 30, waist: 26, belly: 0, upperArm: 42, forearm: 40, armR: 13, neck: 7, head: 1.06 },
  skin: SKIN.porcelain,
  hair: HAIR.copper,
  hairStyle: "curls",
  top: "hoodie",
  topRamp: CLOTH.mintHoodie,
  inner: CLOTH.cream,
  trousers: CLOTH.denim,
  shoes: CLOTH.sneaker,
  accent: CORAL,
  shortSleeves: false,
  accessories: ["freckles", "lanyard"],
};

/** Stocky analyst: black spikes, round glasses, mustard vest, navy tie. */
const analyst: EmployeeLook = {
  id: "analyst",
  name: "Dev",
  role: "Analyst",
  build: { thigh: 34, shin: 33, legR: 16.5, torsoH: 70, shoulder: 40, waist: 38, belly: 6, upperArm: 35, forearm: 33, armR: 15.5, neck: 6, head: 1.1 },
  skin: SKIN.olive,
  hair: HAIR.black,
  hairStyle: "spikes",
  top: "vest",
  topRamp: CLOTH.mustard,
  inner: SHIRT,
  trousers: CLOTH.charcoal,
  shoes: CLOTH.shoeDark,
  accent: SUIT,
  shortSleeves: false,
  accessories: ["glasses"],
};

/** HR recruiter: tall afro puff with a coral band, coral blazer, gold hoops, headset. */
const recruiter: EmployeeLook = {
  id: "recruiter",
  name: "Ama",
  role: "Recruiter",
  build: { thigh: 44, shin: 44, legR: 14, torsoH: 70, shoulder: 32, waist: 25, belly: 0, upperArm: 39, forearm: 37, armR: 13.5, neck: 7, head: 1.04 },
  skin: SKIN.ebony,
  hair: HAIR.ink,
  hairStyle: "puff",
  top: "blazer",
  topRamp: CLOTH.coral,
  inner: CLOTH.cream,
  trousers: CLOTH.teal,
  shoes: CLOTH.plum,
  accent: GOLD,
  shortSleeves: false,
  accessories: ["earrings", "headset"],
};

/** Round accountant: bald crown, silver fringe and moustache, green eyeshade, suspenders. */
const accountant: EmployeeLook = {
  id: "accountant",
  name: "Gus",
  role: "Accountant",
  build: { thigh: 36, shin: 34, legR: 17, torsoH: 82, shoulder: 40, waist: 46, belly: 20, upperArm: 37, forearm: 35, armR: 16, neck: 4, head: 1.08 },
  skin: SKIN.umber,
  hair: HAIR.silver,
  hairStyle: "fringe",
  top: "shirt",
  topRamp: SHIRT,
  inner: SHIRT,
  trousers: CLOTH.khaki,
  shoes: CLOTH.shoeDark,
  accent: CORAL,
  shortSleeves: true,
  accessories: ["visor", "mustache", "pens"],
};

export const EMPLOYEES: readonly EmployeeLook[] = Object.freeze([intern, analyst, recruiter, accountant]);

export function employee(id: string): EmployeeLook {
  return EMPLOYEES.find((e) => e.id === id) ?? intern;
}

/** Height of the hips above the ground for a build (shoe sole included). */
export function hipHeight(b: Build): number {
  return b.thigh + b.shin + 12;
}
