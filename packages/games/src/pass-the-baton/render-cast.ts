// The relay team. The art kit draws four original employees; the relay needs a new face at
// every handoff, so each one also comes in a second outfit and hair colour. Consecutive legs
// never share a look.

import { CLOTH, CORAL, EMPLOYEES, GOLD, HAIR, PANEL, SKIN, type EmployeeLook } from "@baton/art";

const [juno, dev, ama, gus] = EMPLOYEES;

function variant(base: EmployeeLook | undefined, patch: Partial<EmployeeLook>): EmployeeLook {
  if (base === undefined) throw new Error("pass-the-baton: the art kit lost an employee");
  return { ...base, ...patch, id: `${base.id}-${patch.name ?? "b"}` };
}

const TEAM: readonly EmployeeLook[] = Object.freeze([
  variant(juno, { name: "Juno" }),
  variant(ama, { name: "Ama" }),
  variant(dev, { name: "Dev" }),
  variant(gus, { name: "Gus" }),
  variant(juno, { name: "Kit", skin: SKIN.sand, hair: HAIR.chestnut, topRamp: CLOTH.coral, trousers: CLOTH.charcoal, accent: GOLD }),
  variant(ama, { name: "Nia", skin: SKIN.umber, hair: HAIR.copper, topRamp: CLOTH.teal, trousers: CLOTH.denim, shoes: CLOTH.mustard, accent: CORAL }),
  variant(dev, { name: "Raj", skin: SKIN.ebony, hair: HAIR.ink, topRamp: CLOTH.plum, trousers: CLOTH.khaki, accent: PANEL }),
  variant(gus, { name: "Lou", skin: SKIN.porcelain, hair: HAIR.chestnut, topRamp: CLOTH.cream, trousers: CLOTH.denim, accent: CLOTH.teal }),
]);

/** Who carries the baton on leg `index` (the receiver of leg n is the carrier of leg n + 1). */
export function carrierOf(index: number): EmployeeLook {
  const n = TEAM.length;
  return TEAM[((index % n) + n) % n] ?? TEAM[0]!;
}

