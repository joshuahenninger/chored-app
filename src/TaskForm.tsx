import { type FormEvent, useId, useState } from 'react';
import type { LeaderView, Person, Task } from '../shared/api.ts';
import { type Act, TroubleNote } from './forms.tsx';
import type { Trouble } from './group.ts';
import { en as text } from './text/en.ts';

const LIMITS = [15, 30, 60, 120, 240, 1440, 4320];

export type TaskInput = Omit<Task, 'id' | 'state'>;

/** What a date field shows for a moment, in this device's time zone. */
function toField(iso: string | null | undefined): string {
	if (!iso) return '';
	const date = new Date(iso);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function TaskForm({ task, lead, people, submit, onSubmit }: { task?: Task; lead: LeaderView; people: Person[]; submit: string; onSubmit: Act<TaskInput> }) {
	const [title, setTitle] = useState(task?.title ?? '');
	const [reward, setReward] = useState(String(task?.reward ?? lead.settings.reward));
	/** Once someone types a reward, a matching name no longer changes it. */
	const [isRewardChosen, setIsRewardChosen] = useState(task !== undefined && task.state.is !== 'suggested');
	const [note, setNote] = useState(task?.note ?? '');
	const [due, setDue] = useState(toField(task?.due));
	const [minutes, setMinutes] = useState(task?.minutes ?? 0);
	const [reserved, setReserved] = useState(task?.reserved ?? '');
	const [checked, setChecked] = useState(task?.checked ?? lead.settings.checked);
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const names = useId();

	function typeTitle(typed: string) {
		setTitle(typed);
		const before = lead.recent.find((recent) => recent.title.toLowerCase() === typed.trim().toLowerCase());
		if (!isRewardChosen) setReward(String(before?.reward ?? lead.settings.reward));
	}

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		const input = {
			title: title.trim(),
			note: note.trim() || null,
			reward: Number(reward),
			checked,
			due: due ? new Date(due).toISOString() : null,
			minutes: minutes || null,
			reserved: reserved || null,
		};
		setTrouble(await onSubmit(input));
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<label>
				{text.task.name}
				<input value={title} onChange={(event) => typeTitle(event.target.value)} list={names} maxLength={80} required pattern=".*\S.*" autoComplete="off" autoFocus />
			</label>
			<datalist id={names}>
				{lead.recent.map((recent) => (
					<option key={recent.title} value={recent.title} />
				))}
			</datalist>
			<label>
				{text.task.reward}
				<input
					type="number"
					inputMode="numeric"
					min={0}
					max={100_000}
					step={1}
					required
					value={reward}
					onChange={(event) => {
						setReward(event.target.value);
						setIsRewardChosen(true);
					}}
				/>
			</label>
			<details open={Boolean(task && (task.note || task.due || task.minutes || task.reserved))}>
				<summary>{text.task.more}</summary>
				<label>
					{text.task.note}
					<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} />
				</label>
				<label>
					{text.task.due}
					<input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} />
				</label>
				<label>
					{text.task.limit}
					<select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
						<option value={0}>{text.task.noLimit}</option>
						{LIMITS.map((limit) => (
							<option key={limit} value={limit}>
								{text.duration(limit)}
							</option>
						))}
					</select>
				</label>
				<label>
					{text.task.who}
					<select value={reserved} onChange={(event) => setReserved(event.target.value)}>
						<option value="">{text.task.anyone}</option>
						{people.map(({ id, name }) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</select>
				</label>
				<label className="check">
					<input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
					<span>{text.task.checked}</span>
				</label>
			</details>
			<button disabled={isBusy}>{submit}</button>
		</form>
	);
}

export function SuggestForm({ onSubmit }: { onSubmit: Act<{ title: string; note: null }> }) {
	const [title, setTitle] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				setTrouble(await onSubmit({ title: title.trim(), note: null }));
			}}
		>
			<TroubleNote trouble={trouble} />
			<p>{text.task.suggestWhat}</p>
			<label>
				{text.task.name}
				<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} required pattern=".*\S.*" autoComplete="off" autoFocus />
			</label>
			<button>{text.task.suggest}</button>
		</form>
	);
}

export function NoteForm({ label, submit, onSubmit }: { label: string; submit: string; onSubmit: Act<string | null> }) {
	const [note, setNote] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				setTrouble(await onSubmit(note.trim() || null));
			}}
		>
			<TroubleNote trouble={trouble} />
			<label>
				{label}
				<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} autoFocus />
			</label>
			<button>{submit}</button>
		</form>
	);
}
