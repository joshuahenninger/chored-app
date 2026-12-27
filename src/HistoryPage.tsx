import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../shared/api.ts';
import { Coins } from './Coins.tsx';
import { Icon } from './Face.tsx';
import { TroubleNote } from './forms.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { en as text } from './text/en.ts';

/** How many entries the group sends at a time. */
const PAGE = 50;

/** The entries that show how many coins someone got or spent. */
const WITH_COINS: HistoryEntry['is'][] = ['paid', 'bought', 'refunded', 'adjusted'];

/** The pictures of entries that don't have their own. */
const ICONS: Partial<Record<HistoryEntry['is'], string>> = {
	personAdded: '🙋',
	personEdited: '✏️',
	madeLeader: '👑',
	madeMember: '👤',
	personRemoved: '👋',
	pinSet: '🔒',
	pinRemoved: '🔒',
	invited: '💌',
	connected: '📱',
	disconnected: '📱',
	settings: '⚙️',
	extras: '✨',
};

/** What happened in the group, and who did it. Only leaders have it. */
export function HistoryPage({ group, version }: { group: SavedGroup; version: number }) {
	const [entries, setEntries] = useState<HistoryEntry[]>();
	const [hasMore, setHasMore] = useState(false);
	const [trouble, setTrouble] = useState<Trouble>();

	// A new version means that something may have finished.
	useEffect(() => {
		let isCurrent = true;
		void ask<HistoryEntry[]>(group, 'GET /history').then((answer) => {
			if (!isCurrent) return;
			if ('problem' in answer) return setTrouble(answer.problem);
			setTrouble(undefined);
			setEntries(answer.ok);
			setHasMore(answer.ok.length === PAGE);
		});
		return () => {
			isCurrent = false;
		};
	}, [group, version]);

	async function showOlder() {
		const answer = await ask<HistoryEntry[]>(group, `GET /history?before=${entries?.at(-1)?.id}`);
		if ('problem' in answer) return setTrouble(answer.problem);
		setEntries([...(entries ?? []), ...answer.ok]);
		setHasMore(answer.ok.length === PAGE);
	}

	if (!entries && !trouble) return null;
	const days = new Map<string, HistoryEntry[]>();
	// A task that a leader approved later belongs where it was finished, among what happened then.
	for (const entry of [...(entries ?? [])].sort((one, other) => Date.parse(other.at) - Date.parse(one.at))) {
		const day = text.history.day(new Date(entry.at));
		days.set(day, [...(days.get(day) ?? []), entry]);
	}
	return (
		<section>
			<TroubleNote trouble={trouble} />
			{entries?.length === 0 && <p className="quiet">{text.history.nothing}</p>}
			{[...days].map(([day, entries]) => (
				<div key={day}>
					<h3>{day}</h3>
					<ul className="list">
						{entries.map((entry) => (
							<Entry key={entry.id} entry={entry} />
						))}
					</ul>
				</div>
			))}
			{hasMore && (
				<button className="plain" onClick={() => void showOlder()}>
					{text.history.older}
				</button>
			)}
		</section>
	);
}

function Entry({ entry }: { entry: HistoryEntry }) {
	const { at, is, icon, person, helpers = [], by, amount, was, worth } = entry;
	return (
		<li>
			<Icon icon={icon ?? ICONS[is] ?? null} />
			<div>
				<strong>{text.history.about(entry)}</strong>
				<small>{is === 'missed' ? text.history.missed(person) : text.history.entry(is, person ?? '', helpers, by, new Date(at))}</small>
				{was && <small>{text.history.was(was)}</small>}
				{worth && (
					<small>
						{worth.before !== null && (
							<>
								<Coins amount={worth.before} />
								<span aria-hidden="true">{' → '}</span>
								<span className="spoken">{text.history.now}</span>
							</>
						)}
						<Coins amount={worth.now} />
					</small>
				)}
			</div>
			{WITH_COINS.includes(is) && <Coins amount={amount} />}
		</li>
	);
}
