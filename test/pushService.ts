import { createDecipheriv, createECDH, createPublicKey, createVerify, hkdfSync, randomBytes } from 'node:crypto';
import { type Request, Response } from 'miniflare';

interface Sent {
	endpoint: string;
	title: string;
	body: string;
	seconds: number;
	/** What the browser hands to the page. */
	message: string;
}

/**
 * A stand-in for Apple's, Google's and Mozilla's push services, and for the browsers behind them. It opens
 * each message with Node's own cryptography, so a mistake in the group's can't cancel itself out.
 */
export function startPushService() {
	const browsers = new Map<string, { keys: ReturnType<typeof createECDH>; auth: Buffer; groupKey: string; isGone: boolean }>();
	const sent: Sent[] = [];

	async function receive(request: Request): Promise<Response> {
		const browser = browsers.get(request.url);
		if (!browser || browser.isGone) return new Response('unsubscribed', { status: 410 });
		const [, token = '', key = ''] = /^vapid t=(.+), k=(.+)$/.exec(request.headers.get('authorization') ?? '') ?? [];
		if (key !== browser.groupKey || !isSigned(token, key, new URL(request.url).origin)) return new Response('wrong sender', { status: 403 });
		const message = open(Buffer.from(await request.arrayBuffer()), browser);
		const { title, body } = JSON.parse(message).notification;
		sent.push({ endpoint: request.url, message, title, body, seconds: Number(request.headers.get('ttl')) });
		return new Response(null, { status: 201 });
	}

	return {
		sent,
		receive,
		/** Makes a browser that gets notifications from the group with this key, and returns what it would tell the group. */
		subscribe(groupKey: string, service = 'https://fcm.googleapis.com/fcm/send') {
			const keys = createECDH('prime256v1');
			const auth = randomBytes(16);
			const endpoint = `${service}/${randomBytes(8).toString('hex')}`;
			const p256dh = keys.generateKeys('base64url');
			browsers.set(endpoint, { keys, auth, groupKey, isGone: false });
			return { endpoint, p256dh, auth: auth.toString('base64url') };
		},
		/** Ends a subscription, as when someone deletes the app. */
		drop(endpoint: string) {
			const browser = browsers.get(endpoint);
			if (browser) browser.isGone = true;
		},
	};
}

function isSigned(token: string, key: string, service: string): boolean {
	const [header = '', claims = '', signature = ''] = token.split('.');
	const point = Buffer.from(key, 'base64url');
	const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((half) => half.toString('base64url'));
	const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x, y } as JsonWebKey });
	const { aud, sub } = JSON.parse(Buffer.from(claims, 'base64url').toString());
	const isRight = createVerify('SHA256').update(`${header}.${claims}`).verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, signature, 'base64url');
	return isRight && aud === service && sub === 'https://chored.app';
}

function open(body: Buffer, { keys, auth }: { keys: ReturnType<typeof createECDH>; auth: Buffer }): string {
	const [salt, sender, sealed] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
	const derive = (secret: Buffer, from: Buffer, info: Buffer | string, length: number) => Buffer.from(hkdfSync('sha256', secret, from, info, length));
	const secret = derive(keys.computeSecret(sender), auth, Buffer.concat([Buffer.from('WebPush: info\0'), keys.getPublicKey(), sender]), 32);
	const opener = createDecipheriv('aes-128-gcm', derive(secret, salt, 'Content-Encoding: aes128gcm\0', 16), derive(secret, salt, 'Content-Encoding: nonce\0', 12));
	opener.setAuthTag(sealed.subarray(-16));
	const opened = Buffer.concat([opener.update(sealed.subarray(0, -16)), opener.final()]);
	if (opened.at(-1) !== 2) throw new Error('The message has no end mark.');
	return opened.subarray(0, -1).toString();
}
