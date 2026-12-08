import { APP_SALT_DEV, base58Encode, serializeLink, type WalletLink } from "@baton/engine";
import { signLink, type LinkCrypto, type StoredLink } from "../src/link";
import { DAY } from "./fixtures";

export interface TestGuest {
  readonly key: string;
  readonly privateKey: CryptoKey;
}

export async function newGuest(): Promise<TestGuest> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { key: base58Encode(raw), privateKey: pair.privateKey };
}

export function linkOf(guest: TestGuest, wallet: string, day = DAY, appSalt = APP_SALT_DEV): Promise<WalletLink> {
  return signLink(guest.privateKey, { guest: guest.key, wallet, day }, { appSalt });
}

/** A link as the fetcher hands it over: its canonical text, an id and a block height. */
export const storedLink = (id: string, height: number, link: WalletLink): StoredLink => ({ id, height, link: serializeLink(link) });

const notSupported = (): Promise<never> => Promise.reject(new DOMException("Ed25519 is not supported", "NotSupportedError"));

/** A Web Crypto without Ed25519, like the browsers of before 2025. */
export const noEd25519: LinkCrypto = { importKey: notSupported, verify: notSupported } as unknown as LinkCrypto;
