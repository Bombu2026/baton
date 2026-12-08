import { clusterConfig, type Cluster } from "@baton/chain";
import { concatBytes, sha256, utf8 } from "@baton/engine";

const APP_SALT_TAG = utf8("baton/app-salt/v1");
const PROGRAM_ID_BYTES = 32;

/** SHA-256("baton/app-salt/v1" ‖ program id): seeds and links of one deployment never pass on another. */
export function appSaltOf(programId: Uint8Array): Uint8Array {
  if (programId.length !== PROGRAM_ID_BYTES) throw new RangeError(`appSaltOf: a program id is ${PROGRAM_ID_BYTES} bytes, not ${programId.length}`);
  return sha256(concatBytes(APP_SALT_TAG, programId));
}

/** The salt of the pot that abi.json engraves for `network`. */
export function networkSalt(network: Cluster): Uint8Array {
  return appSaltOf(clusterConfig(network).programId);
}
