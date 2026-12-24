export interface Invite {
	url: string;
	secret: string;
}

/** Makes a link that joins a group. What follows the # stays in the browser and never reaches a server. */
export function inviteLink({ url, secret }: Invite): string {
	const [, subdomain] = new URL(url).hostname.split('.');
	return `${location.origin}/#join=${subdomain}.${secret}`;
}

/** Reads the invite in this page's address, if there is one. */
export function readInvite(): Invite | undefined {
	const [, subdomain, secret] = /^#join=([a-z0-9-]{1,63})\.([\w-]{43})$/.exec(location.hash) ?? [];
	return subdomain && secret ? { url: `https://chored-group.${subdomain}.workers.dev`, secret } : undefined;
}

const KINDS: [RegExp, string][] = [
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/Android.*Mobile/, 'Android phone'],
	[/Android/, 'Android tablet'],
	[/CrOS/, 'Chromebook'],
	[/Windows/, 'Windows computer'],
	[/Macintosh/, 'Mac'],
];

/** What this device is, so that a leader can recognize it in the list. */
export function aboutThisDevice(): string {
	const kind = KINDS.find(([pattern]) => pattern.test(navigator.userAgent))?.[1] ?? 'Browser';
	// An iPad says it is a Mac, but no Mac has a touch screen.
	return kind === 'Mac' && navigator.maxTouchPoints > 1 ? 'iPad' : kind;
}
