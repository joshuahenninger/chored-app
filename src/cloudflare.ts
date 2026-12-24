// Signing in to Cloudflare, to get a permission that lasts only as long as the install.

const OAUTH = 'https://dash.cloudflare.com/oauth2';
const CLIENT_ID: string = import.meta.env.VITE_CLIENT_ID;
const SIGN_IN = 'chored.signIn';

const redirectUri = () => `${location.origin}/`;

/** Random text that nobody can guess. */
export function secret(): string {
	return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

function base64url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Leaves for Cloudflare's approval screen, which comes back to this page. */
export async function leaveToApprove(): Promise<void> {
	const verifier = secret();
	const state = secret();
	const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
	sessionStorage.setItem(SIGN_IN, JSON.stringify({ verifier, state }));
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

export type Return = { is: 'approved'; code: string; verifier: string } | { is: 'declined' } | { is: 'failed'; message: string } | { is: 'notOurs' };

/** Reads what Cloudflare sent back, if this page load is a return from it. It can be read once. */
export function takeReturn(): Return | undefined {
	const params = new URLSearchParams(location.search);
	const code = params.get('code');
	const error = params.get('error');
	if (!code && !error) return undefined;

	const { verifier, state }: { verifier?: string; state?: string } = JSON.parse(sessionStorage.getItem(SIGN_IN) ?? '{}');
	sessionStorage.removeItem(SIGN_IN);
	history.replaceState(null, '', '/');

	if (!verifier || !state || params.get('state') !== state) return { is: 'notOurs' };
	if (error === 'access_denied') return { is: 'declined' };
	if (!code) return { is: 'failed', message: params.get('error_description') ?? error ?? '' };
	return { is: 'approved', code, verifier };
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
