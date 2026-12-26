import { base64url, fromBase64url } from '../shared/secrets.ts';

/** Where a browser gets its notifications, and the keys that only it can open them with. */
export interface PushAddress {
	endpoint: string;
	p256dh: string;
	auth: string;
}

/** Whom a push service can turn to about a group's messages. */
const SENDER = 'https://chored.app';
/** In seconds. A service refuses a signature that is good for more than a day, going by its own clock. */
const SIGNED_FOR = 12 * 60 * 60;
/** The size of the only record in a message, which has to be larger than what is in it. */
const RECORD = 4096;
/** How long a push service has to answer, in milliseconds. */
const PATIENCE = 10_000;
const CURVE = 'P-256';

const encode = (text: string) => new TextEncoder().encode(text);
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((part) => [...part]));

/** Makes the key that a group signs its notifications with. */
export async function newPushKey(): Promise<JsonWebKey> {
	const { privateKey } = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: CURVE }, true, ['sign', 'verify'])) as CryptoKeyPair;
	return (await crypto.subtle.exportKey('jwk', privateKey)) as JsonWebKey;
}

/** The half of a group's key that browsers and push services know it by. */
export const publicHalf = ({ x = '', y = '' }: JsonWebKey): string => base64url(join(new Uint8Array([4]), fromBase64url(x), fromBase64url(y)));

/** Sends a message that only one browser can open, and returns the push service's status. */
export async function sendPush(address: PushAddress, message: string, key: JsonWebKey, seconds: number): Promise<number> {
	const response = await fetch(address.endpoint, {
		method: 'POST',
		headers: {
			authorization: `vapid t=${await sign(new URL(address.endpoint).origin, key)}, k=${publicHalf(key)}`,
			'content-encoding': 'aes128gcm',
			'content-type': 'application/octet-stream',
			ttl: String(seconds),
			urgency: 'high',
		},
		body: await seal(message, address),
		signal: AbortSignal.timeout(PATIENCE),
	});
	await response.body?.cancel();
	return response.status;
}

/** Proves to a push service who is sending, as RFC 8292 describes. */
async function sign(service: string, jwk: JsonWebKey): Promise<string> {
	const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: CURVE }, false, ['sign']);
	const claims = { aud: service, exp: Math.floor(Date.now() / 1000) + SIGNED_FOR, sub: SENDER };
	const text = [{ typ: 'JWT', alg: 'ES256' }, claims].map((part) => base64url(encode(JSON.stringify(part)))).join('.');
	const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encode(text));
	return `${text}.${base64url(new Uint8Array(signature))}`;
}

/** Encrypts a message for one browser, as RFC 8291 describes. */
async function seal(message: string, { p256dh, auth }: PushAddress): Promise<Uint8Array> {
	const theirs = fromBase64url(p256dh);
	const { publicKey, privateKey } = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: CURVE }, true, ['deriveBits'])) as CryptoKeyPair;
	const ours = new Uint8Array((await crypto.subtle.exportKey('raw', publicKey)) as ArrayBuffer);
	const theirKey = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: CURVE }, false, []);
	// Cloudflare's types call this field `$public`, but its runtime reads the standard name.
	const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, privateKey, 256);

	const secret = await derive(new Uint8Array(shared), fromBase64url(auth), join(encode('WebPush: info\0'), theirs, ours), 32);
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const key = await crypto.subtle.importKey('raw', await derive(secret, salt, encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
	const iv = await derive(secret, salt, encode('Content-Encoding: nonce\0'), 12);
	// The 2 marks the last record.
	const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(encode(message), new Uint8Array([2])));

	const size = new Uint8Array(4);
	new DataView(size.buffer).setUint32(0, RECORD);
	return join(salt, size, new Uint8Array([ours.length]), ours, new Uint8Array(sealed));
}

async function derive(secret: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}
