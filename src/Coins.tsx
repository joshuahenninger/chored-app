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
			{/* As on a real coin, the rim and the C stand up and the middle is pressed down. The light comes from the top left. */}
			<circle cx={1.5} cy={2.5} r={78} fill={GOLD.light} />
			<circle r={77} fill="#bd7809" />
			<circle cx={2} cy={3.5} r={74.5} fill="#d48c10" />
			<path d={C} transform="translate(3.5 7)" stroke="#a86404" strokeWidth={29} />
			<path d={C} stroke={GOLD.face} strokeWidth={29} />
			<path d="M-55 -2A55 55 0 0 1 -12 -53.5" stroke={GOLD.light} strokeWidth={5} />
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
