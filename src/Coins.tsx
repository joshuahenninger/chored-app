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
		<svg viewBox="0 0 24 24" width="1.25em" height="1.25em" aria-hidden="true">
			<circle cx={12} cy={12} r={10.5} fill="#ffc94d" stroke="#b97a00" strokeWidth={2} />
			<path d="M8 12.5l3 3 5.5-6.5" fill="none" stroke="#b97a00" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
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
