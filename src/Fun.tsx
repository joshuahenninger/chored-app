import { useContext, useEffect, useState } from 'react';
import type { FunView, Goal, Person } from '../shared/api.ts';
import { Buddies } from './Buddies.tsx';
import { Coin, Coins, CurrencyContext } from './Coins.tsx';
import { Face, Icon } from './Face.tsx';
import { placesOf } from './places.ts';
import { isMuted, playCoins, setMuted } from './sound.ts';
import { en as text } from './text/en.ts';

/** The most coins that fall at once, so that a slow phone keeps up. */
const MOST_FALLING = 150;
/** The slowest a coin falls, in seconds. */
const SLOWEST = 2.4;
/** How many places the podium has. */
const PODIUM = 3;

interface Party {
	id: number;
	says: string;
	/** How many coins fall. */
	falling: number;
	/** How long they take to start, in seconds. */
	spread: number;
}

function newParty(says: string, earned: number): Party {
	const falling = Math.min(earned, MOST_FALLING);
	return { id: Date.now(), says, falling, spread: Math.min(2, falling * 0.05) };
}

/** Remembers something on this device, and returns what it was before. */
function swap(name: string, value: string): string | null {
	const before = localStorage.getItem(name);
	localStorage.setItem(name, value);
	return before;
}

/**
 * Celebrates when a person has more coins than this device last showed them, or when the group reaches its goal.
 * That covers coins that landed while the page was closed.
 */
export function Celebration({ person, coins, goal }: { person: string; coins: number; goal: Goal | null }) {
	const { name } = useContext(CurrencyContext);
	const [party, setParty] = useState<Party>();

	const goalNow = goal && `${goal.title} ${goal.isReached}`;
	const reached = goal?.isReached ? goal.title : undefined;
	const together = goal?.amount ?? 0;
	useEffect(() => {
		const coinsBefore = swap(`chored.coins.${person}`, String(coins));
		const goalBefore = swap('chored.goal', goalNow ?? '');
		const earned = coinsBefore === null ? 0 : coins - Number(coinsBefore);
		// Whoever reached the goal sees what they earned fall, and everyone else sees what it took.
		if (reached !== undefined && goalBefore !== null && goalBefore !== goalNow) setParty(newParty(text.fun.reached(reached), earned > 0 ? earned : together));
		else if (earned > 0) setParty(newParty(text.fun.got(text.coins(earned, name)), earned));
	}, [person, coins, name, goalNow, reached, together]);

	useEffect(() => {
		if (!party) return;
		playCoins();
		const timer = setTimeout(() => setParty(undefined), Math.max(3.5, party.spread + SLOWEST) * 1000);
		return () => clearTimeout(timer);
	}, [party]);

	return (
		<div className="party">
			{/* The status stays on the page, because a screen reader only announces words that appear in one it already knows. */}
			<div className={party && 'win'} onClick={() => setParty(undefined)}>
				{party && <Buddies pose="cheer" size="12rem" />}
				<p role="status">{party?.says}</p>
			</div>
			{party && (
				<div key={party.id} aria-hidden="true">
					{Array.from({ length: party.falling }, (_, index) => (
						<span key={index} style={{ left: `${Math.random() * 100}%`, animationDelay: `${Math.random() * party.spread}s`, animationDuration: `${SLOWEST - Math.random()}s` }}>
							<Coin />
						</span>
					))}
				</div>
			)}
		</div>
	);
}

export function SoundSwitch() {
	const [muted, setIsMuted] = useState(isMuted);
	return (
		<button
			className="option"
			onClick={() => {
				setMuted(!muted);
				setIsMuted(!muted);
			}}
		>
			<Icon icon={muted ? '🔇' : '🔊'} />
			{muted ? text.fun.unmute : text.fun.mute}
			<span className={muted ? 'switch' : 'switch on'} />
		</button>
	);
}

export function GoalCard({ goal }: { goal: Goal }) {
	const done = Math.min(1, goal.earned / goal.amount) * 100;
	return (
		<section className="goal">
			<h2>{goal.title}</h2>
			<div className="race">
				<progress max={goal.amount} value={goal.earned} aria-label={text.fun.goal} />
				{/* The coins start inside the left end of the bar and finish inside the right end. */}
				<span className="runner" style={{ left: `${done}%`, translate: `-${done}%` }}>
					<Buddies pose="together" size="2.625rem" />
				</span>
				<Icon icon={goal.icon ?? '🎯'} />
			</div>
			<small>{goal.isReached ? text.fun.done : text.fun.soFar(goal.earned, goal.amount)}</small>
		</section>
	);
}

/** The first three places stand on a podium, where people who tie share a step. Everyone else is under it. */
export function Leaderboard({ leaderboard, people }: { leaderboard: NonNullable<FunView['leaderboard']>; people: Person[] }) {
	const places = placesOf(
		leaderboard.flatMap(({ person, earned }) => {
			const who = people.find(({ id }) => id === person);
			return who ? [{ ...who, earned }] : [];
		}),
	);
	const others = places.filter(({ place }) => place > PODIUM);
	return (
		<section>
			<h2>{text.fun.leaderboard}</h2>
			<ol className="podium">
				{places.filter(({ place }) => place <= PODIUM).map(({ place, earned, people }) => (
					<li key={place} value={place} style={{ flexGrow: people.length, maxWidth: `${people.length * 8}rem` }}>
						<div className="standing">
							{people.map(({ id, name, face }) => (
								<div key={id}>
									{place === 1 && earned > 0 && <span aria-hidden="true" className="crown">👑</span>}
									<Face face={face} size={48} />
									<strong>{name}</strong>
								</div>
							))}
						</div>
						<div className="step">
							<Coins amount={earned} />
							{people.length > 1 && text.fun.each}
						</div>
					</li>
				))}
			</ol>
			{others.length > 0 && (
				<ol className="list">
					{others.flatMap(({ place, earned, people }) =>
						people.map(({ id, name, face }) => (
							<li key={id} value={place}>
								<Face face={face} size={40} />
								<div>
									<strong>{name}</strong>
								</div>
								<Coins amount={earned} />
							</li>
						)),
					)}
				</ol>
			)}
		</section>
	);
}
