/** Chrome's offer to install the page. TypeScript doesn't know it, because other browsers don't have it. */
interface InstallOffer extends Event {
	prompt(): Promise<unknown>;
}

let offer: InstallOffer | undefined;

window.addEventListener('beforeinstallprompt', (event) => {
	event.preventDefault();
	offer = event as InstallOffer;
});
window.addEventListener('appinstalled', () => {
	offer = undefined;
});

/** Whether the page was opened from a home screen. */
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);

/**
 * How this browser puts a page on the home screen. An iPhone or iPad gives the new icon its own storage,
 * so it has to join the group again.
 */
export function waysToInstall(): 'offer' | 'apple' | 'menu' {
	if (offer) return 'offer';
	const isApple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
	return isApple ? 'apple' : 'menu';
}

/** Shows the browser's own question. It can be asked once. */
export async function install(): Promise<void> {
	const asked = offer;
	offer = undefined;
	await asked?.prompt();
}
