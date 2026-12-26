// Wording that the page and the notifications both use, in English.

export const countCoins = (amount: number, name: string) => `${amount.toLocaleString('en')} ${amount === 1 ? name.replace(/s$/, '') : name}`;

export function countTime(minutes: number): string {
	const [amount, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [minutes / 60, 'hour'] : [minutes / 1440, 'day'];
	return `${amount} ${unit}${amount === 1 ? '' : 's'}`;
}
