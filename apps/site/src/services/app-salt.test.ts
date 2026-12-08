import { describe, expect, test } from 'bun:test';
import { APP_SALT_DEV } from '@baton/engine';
import { networkSalt } from '@baton/verifier';
import { NETWORKS } from '../networks';
import { siteAppSalt } from './app-salt';

describe('siteAppSalt', () => {
  test('devnet takes the salt of the devnet pot, the one the verifier checks', () => {
    expect(siteAppSalt(NETWORKS.devnet)).toEqual(networkSalt('devnet'));
    expect(siteAppSalt(NETWORKS.devnet)).not.toEqual(APP_SALT_DEV);
  });

  test('a network whose program has no id yet keeps the dev salt', () => {
    expect(NETWORKS.mainnet.programId).toBeNull();
    expect(siteAppSalt(NETWORKS.mainnet)).toEqual(APP_SALT_DEV);
  });

  test('refuses a program id that is not base58', () => {
    expect(() => siteAppSalt({ programId: '0OIl' })).toThrow('not a base58 program id');
  });
});
