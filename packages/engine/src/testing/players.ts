import { base58Encode } from "../core/base58";
import { utf8 } from "../core/bytes";
import { isOnCurve } from "../core/pubkey";
import { sha256 } from "../core/sha256";

export function testPlayer(index: number): string {
  for (let attempt = 0; ; attempt++) {
    const bytes = sha256(utf8(`baton/test-player/${index}/${attempt}`));
    if (isOnCurve(bytes)) return base58Encode(bytes);
  }
}
