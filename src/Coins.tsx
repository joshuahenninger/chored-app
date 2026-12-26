import { createContext, useContext } from 'react';
import type { Currency } from '../shared/api.ts';
import { Icon } from './Face.tsx';
import { en as text } from './text/en.ts';

export const CurrencyContext = createContext<Currency>({ name: 'coins', icon: null });

/** One of the group's coins. */
export function Coin() {
	const { icon } = useContext(CurrencyContext);
	if (icon) return <Icon icon={icon} />;
	return (
		<svg viewBox="2 0 76 83" width="1.25em" height="1.35em" aria-hidden="true">
			<circle cx={40} cy={46} r={36} fill="#cf8508" />
			<circle cx={40} cy={38} r={36} fill="#ffc53d" />
			<path d="M51 26.500A16 16 0 1 0 51 49.500" fill="none" stroke="#9c5f00" strokeWidth={10.5} strokeLinecap="round" />
		</svg>
	);
}

/** An amount of the group's money, with its coin. */
export function Coins({ amount }: { amount: number }) {
	const { name } = useContext(CurrencyContext);
	return (
		<span className="coins">
			<Coin />
			<span aria-hidden="true">{amount.toLocaleString('en')}</span>
			<span className="spoken">{text.coins(amount, name)}</span>
		</span>
	);
}
