import { type FormEvent, useState } from 'react';
import type { Extras, Goal } from '../shared/api.ts';
import { type Act, TroubleNote } from './forms.tsx';
import type { Trouble } from './group.ts';
import { IconField } from './Picker.tsx';
import { suggestEmoji } from './text/emoji.ts';
import { en as text } from './text/en.ts';

type Switch = 'celebrates' | 'hasGolden' | 'hasStreaks' | 'hasLeaderboard';
const SWITCHES: Switch[] = ['celebrates', 'hasGolden', 'hasStreaks', 'hasLeaderboard'];

/** Names the currency, and turns each extra on or off. */
export function ExtrasForm({ extras, onSubmit }: { extras: Extras; onSubmit: Act<Extras> }) {
	const [draft, setDraft] = useState(extras);
	const [trouble, setTrouble] = useState<Trouble>();
	const { currency } = draft;
	const isSaved = JSON.stringify(draft) === JSON.stringify(extras);

	async function save(event: FormEvent) {
		event.preventDefault();
		const clean = { ...draft, currency: { ...currency, name: currency.name.trim() } };
		setDraft(clean);
		setTrouble(await onSubmit(clean));
	}

	return (
		<section>
			<h2>{text.extras.title}</h2>
			<form onSubmit={save}>
				<TroubleNote trouble={trouble} />
				<label>
					{text.extras.currency}
					<input
						value={currency.name}
						onChange={(event) => setDraft({ ...draft, currency: { ...currency, name: event.target.value } })}
						maxLength={20}
						required
						pattern=".*\S.*"
						autoComplete="off"
					/>
				</label>
				<IconField icon={currency.icon} onPick={(icon) => setDraft({ ...draft, currency: { ...currency, icon } })} />
				{SWITCHES.map((name) => (
					<label key={name} className="check">
						<input type="checkbox" checked={draft[name]} onChange={(event) => setDraft({ ...draft, [name]: event.target.checked })} />
						<span>
							{text.extras[name].title}
							<small>{text.extras[name].means}</small>
						</span>
					</label>
				))}
				<button disabled={isSaved}>{text.save}</button>
			</form>
		</section>
	);
}

type GoalInput = Pick<Goal, 'title' | 'icon' | 'amount'>;

export function GoalForm({ goal, onSubmit }: { goal: Goal | null; onSubmit: Act<GoalInput> }) {
	const [title, setTitle] = useState(goal?.title ?? '');
	const [icon, setIcon] = useState(goal?.icon ?? null);
	const [isIconChosen, setIsIconChosen] = useState(goal !== null);
	const [amount, setAmount] = useState(String(goal?.amount ?? 200));
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		setTrouble(await onSubmit({ title: title.trim(), icon, amount: Number(amount) }));
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<p>{text.goal.what}</p>
			<label>
				{text.goal.name}
				<input
					value={title}
					onChange={(event) => {
						setTitle(event.target.value);
						if (!isIconChosen) setIcon(suggestEmoji(event.target.value));
					}}
					maxLength={80}
					required
					pattern=".*\S.*"
					autoComplete="off"
					autoFocus
				/>
			</label>
			<IconField
				icon={icon}
				onPick={(picked) => {
					setIsIconChosen(true);
					setIcon(picked);
				}}
			/>
			<label>
				{text.goal.amount}
				<input type="number" inputMode="numeric" min={1} max={10_000_000} step={1} required value={amount} onChange={(event) => setAmount(event.target.value)} />
			</label>
			<button disabled={isBusy}>{text.save}</button>
		</form>
	);
}
