import { useState } from 'react';
import type { Person, Rest, SavedTeamwork, Task, Teamwork } from '../shared/api.ts';
import { doersOf, teamworkOf } from '../shared/team.ts';
import { Face } from './Face.tsx';
import { type Act, TroubleNote } from './forms.tsx';
import type { Trouble } from './group.ts';
import { en as text } from './text/en.ts';

const WAYS = ['alone', 'split', 'each'] as const;
const RESTS = ['up', 'claimant', 'people', 'everyone', 'nobody'] as const;

const startWay = (way: (typeof WAYS)[number]): Teamwork | null => (way === 'alone' ? null : way === 'split' ? { is: way, rest: { is: 'up' } } : { is: way });
const startRest = (is: Rest['is']): Rest => (is === 'people' ? { is, people: [] } : { is });

/** Leaves out the people who are no longer in the group. */
export function withPresent(saved: SavedTeamwork | null | undefined, people: Person[]): Teamwork | null {
	const teamwork = teamworkOf({ teamwork: saved ?? null });
	if (teamwork?.is !== 'split' || teamwork.rest.is !== 'people') return teamwork;
	const { rest } = teamwork;
	return { is: 'split', rest: { is: 'people', people: rest.people.filter((id) => people.some((person) => person.id === id)) } };
}

/** Chooses whether a team can do a task, and how it is paid. */
export function TeamworkFields({ teamwork, people, onChange }: { teamwork: Teamwork | null; people: Person[]; onChange: (teamwork: Teamwork | null) => void }) {
	const rest = teamwork?.is === 'split' ? teamwork.rest : undefined;
	const setRest = (rest: Rest) => onChange({ is: 'split', rest });
	return (
		<>
			<label>
				{text.team.title}
				<select value={teamwork?.is ?? 'alone'} onChange={(event) => onChange(startWay(event.target.value as (typeof WAYS)[number]))}>
					{WAYS.map((way) => (
						<option key={way} value={way}>
							{text.team.ways[way]}
						</option>
					))}
				</select>
			</label>
			{teamwork && (
				<div className="inside">
					<small>{text.team.means[teamwork.is]}</small>
					{rest && (
						<label>
							{text.team.uneven}
							<select value={rest.is} onChange={(event) => setRest(startRest(event.target.value as Rest['is']))}>
								{RESTS.map((is) => (
									<option key={is} value={is}>
										{text.team.rests[is]}
									</option>
								))}
							</select>
						</label>
					)}
					{rest?.is === 'people' && (
						<fieldset className="chips">
							<legend>{text.team.whoGetsRest}</legend>
							{people.map(({ id, name }) => (
								<label key={id}>
									<input
										type="checkbox"
										checked={rest.people.includes(id)}
										onChange={(event) => setRest({ is: 'people', people: event.target.checked ? [...rest.people, id] : rest.people.filter((other) => other !== id) })}
									/>
									<span>{name}</span>
								</label>
							))}
						</fieldset>
					)}
					{rest && <small>{text.team.restMeans[rest.is]}</small>}
				</div>
			)}
		</>
	);
}

interface TeamFormProps {
	task: Task;
	people: Person[];
	/** Who can't be taken off the team here, so they aren't a choice. */
	staying: string[];
	question: string;
	onSave: Act<string[]>;
}

/** Changes who is on a team. */
export function TeamForm({ task, people, staying, question, onSave }: TeamFormProps) {
	const team = doersOf(task.state);
	// This keeps only what was tapped, so that someone who is added in the meantime stays on the team.
	const [tapped, setTapped] = useState(new Map<string, boolean>());
	const [trouble, setTrouble] = useState<Trouble>();
	const isOn = (id: string) => tapped.get(id) ?? team.includes(id);
	const picked = people.map(({ id }) => id).filter(isOn);
	return (
		<>
			<TroubleNote trouble={trouble} />
			<p>{question}</p>
			<div className="tapFaces">
				{people
					.filter(({ id }) => !staying.includes(id))
					.map(({ id, name, face }) => (
						<button key={id} aria-pressed={isOn(id)} onClick={() => setTapped(new Map(tapped).set(id, !isOn(id)))}>
							<Face face={face} />
							{name}
						</button>
					))}
			</div>
			<button disabled={picked.length === 0} onClick={async () => setTrouble(await onSave(picked))}>
				{text.save}
			</button>
		</>
	);
}
