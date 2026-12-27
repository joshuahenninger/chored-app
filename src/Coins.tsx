import { createContext, useContext } from 'react';
import type { Currency } from '../shared/api.ts';
import { Blank, GOLD } from './Buddies.tsx';
import { Icon } from './Face.tsx';
import { en as text } from './text/en.ts';

export const CurrencyContext = createContext<Currency>({ name: 'coins', icon: null });

const C = 'M32 -33.5A47 47 0 1 0 37 27.5';

/** One of the group's coins. */
export function Coin() {
	const { icon } = useContext(CurrencyContext);
	if (icon) return <Icon icon={icon} />;
	return (
		<svg viewBox="-104 -104 210 227" width="1.25em" height="1.35em" fill="none" strokeLinecap="round" aria-hidden="true">
			<Blank metal={GOLD} />
			<circle r={80} stroke="#e8a21f" strokeWidth={6.5} />
			<path d={C} transform="translate(2 6)" stroke="#ffe8a8" strokeWidth={26} />
			<path d={C} stroke="#c97d06" strokeWidth={26} />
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
