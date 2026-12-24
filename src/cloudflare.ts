// Signing in to Cloudflare, to get a permission that lasts only as long as the install.

import { base64url, newSecret } from '../shared/secrets.ts';

const OAUTH = 'https://dash.cloudflare.com/oauth2';
const CLIENT_ID: string = import.meta.env.VITE_CLIENT_ID;
const SIGN_IN = 'chored.signIn';

const redirectUri = () => `${location.origin}/`;

/** Leaves for Cloudflare's approval screen, which comes back to this page. An update keeps this device connected as it is. */
export async function leaveToApprove(isUpdate: boolean): Promise<void> {
	const verifier = newSecret();
	const state = newSecret();
	const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
	sessionStorage.setItem(SIGN_IN, JSON.stringify({ verifier, state, isUpdate }));
	const query = new URLSearchParams({
		response_type: 'code',
		client_id: CLIENT_ID,
		redirect_uri: redirectUri(),
		scope: 'workers-scripts.write',
		state,
		code_challenge: challenge,
		code_challenge_method: 'S256',
	});
	location.assign(`${OAUTH}/auth?${query}`);
}

export type Return = { isUpdate: boolean } & ({ is: 'approved'; code: string; verifier: string } | { is: 'declined' } | { is: 'failed'; message: string } | { is: 'notOurs' });

/** Reads what Cloudflare sent back, if this page load is a return from it. It can be read once. */
export function takeReturn(): Return | undefined {
	const params = new URLSearchParams(location.search);
	const code = params.get('code');
	const error = params.get('error');
	if (!code && !error) return undefined;

	const { verifier, state, isUpdate = false }: { verifier?: string; state?: string; isUpdate?: boolean } = JSON.parse(sessionStorage.getItem(SIGN_IN) ?? '{}');
	sessionStorage.removeItem(SIGN_IN);
	history.replaceState(null, '', '/');

	if (!verifier || !state || params.get('state') !== state) return { is: 'notOurs', isUpdate };
	if (error === 'access_denied') return { is: 'declined', isUpdate };
	if (!code) return { is: 'failed', message: params.get('error_description') ?? error ?? '', isUpdate };
	return { is: 'approved', code, verifier, isUpdate };
}

/** Trades an approval for an access token. */
export async function getToken(code: string, verifier: string): Promise<{ token: string } | { message: string }> {
	const response = await fetch(`${OAUTH}/token`, {
		method: 'POST',
		body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: CLIENT_ID, code_verifier: verifier }),
	});
	const answer: { access_token?: string; error?: string; error_description?: string } = await response.json().catch(() => ({}));
	return answer.access_token ? { token: answer.access_token } : { message: answer.error_description ?? answer.error ?? `HTTP ${response.status}` };
}

/** Cancels an access token. */
export async function cancelToken(token: string): Promise<void> {
	await fetch(`${OAUTH}/revoke`, { method: 'POST', body: new URLSearchParams({ token, client_id: CLIENT_ID }) });
}
