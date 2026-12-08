import { APP_SALT_DEV, base58Decode } from '@baton/engine';
import { appSaltOf } from '@baton/verifier';
import type { NetworkConfig } from '../networks';

/**
 * The salt of the network's pot, the one the verifier checks seeds and wallet links against.
 * A network whose program has no id yet (mainnet before its keys) keeps the dev salt.
 */
export function siteAppSalt(network: Pick<NetworkConfig, 'programId'>): Uint8Array {
  if (network.programId === null) return APP_SALT_DEV;
  const programId = base58Decode(network.programId);
  if (!programId.ok) throw new Error(`"${network.programId}" is not a base58 program id`);
  return appSaltOf(programId.value);
}
