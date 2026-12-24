import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../shared/api.ts';
import { Coins } from './Coins.tsx';
import { TroubleNote } from './forms.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { en as text } from './text/en.ts';

/** How many entries the group sends at a time. */
const PAGE = 50;

/** What was finished and what it paid. Leaders see everyone's, and members see their own. */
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

	const days = new Map<string, HistoryEntry[]>();
	for (const entry of entries ?? []) {
		const day = text.history.day(new Date(entry.at));
		days.set(day, [...(days.get(day) ?? []), entry]);
	}
	return (
		<section>
			<h2>{text.history.title}</h2>
			<TroubleNote trouble={trouble} />
			{entries?.length === 0 && <p className="quiet">{text.history.nothing}</p>}
			{[...days].map(([day, finished]) => (
				<div key={day}>
					<h3>{day}</h3>
					<ul className="list">
						{finished.map(({ id, at, title, isMissed, person, approvedBy, earned }) => (
							<li key={id}>
								<div>
									<strong>{title}</strong>
									<small>{isMissed ? text.history.missed(person) : text.history.finished(person ?? '', new Date(at), approvedBy)}</small>
								</div>
								{!isMissed && <Coins amount={earned} />}
							</li>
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
