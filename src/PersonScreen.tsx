import { type FormEvent, useState } from 'react';
import type { Person, PersonView } from '../shared/api.ts';
import { Coins } from './Coins.tsx';
import { Face, Icon } from './Face.tsx';
import { type Act, PersonForm, Question, Sheet, TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import type { SavedGroup, Trouble } from './group.ts';
import { InviteLink } from './InviteLink.tsx';
import { PinSheet } from './PinSheet.tsx';
import { Row } from './Row.tsx';
import { en as text } from './text/en.ts';

interface PersonScreenProps {
	person: Person;
	coins: number;
	view: PersonView;
	group: SavedGroup;
	change: Change;
	onRemoved: () => void;
}

/** Everything a leader can do for one person. */
export function PersonScreen({ person, coins, view, group, change, onRemoved }: PersonScreenProps) {
	const { currency } = view.fun;
	const isYou = person.id === view.you.id;
	const [open, setOpen] = useState<'invite' | 'coins' | 'pin' | 'edit' | 'remove'>();
	const close = () => setOpen(undefined);

	/** Closes the open sheet when the change worked. */
	async function save(route: string, input: object) {
		const trouble = await change(route, input);
		if (!trouble) close();
		return trouble;
	}

	async function remove() {
		const trouble = await change('POST /people/remove', { person: person.id });
		if (!trouble) onRemoved();
		return trouble;
	}

	return (
		<>
			<section className="person">
				<Face face={person.face} size={72} />
				<strong>{person.role === 'leader' ? text.people.leader : text.people.member}</strong>
				<Coins amount={coins} />
			</section>
			<section className="rows">
				<Row picture={<Icon icon="💌" />} title={text.invite.title(person.name)} onOpen={() => setOpen('invite')} />
				<Row picture={<Icon icon={currency.icon ?? '🪙'} />} title={text.adjust.open(currency.name)} onOpen={() => setOpen('coins')} />
				<Row picture={<Icon icon="🔒" />} title={person.hasPin ? text.pin.replace : text.pin.set} onOpen={() => setOpen('pin')} />
				<Row picture={<Icon icon="✏️" />} title={text.people.editTitle(person.name)} onOpen={() => setOpen('edit')} />
				{!isYou && <Row picture={<Icon icon="👋" />} title={text.people.remove(person.name)} onOpen={() => setOpen('remove')} />}
			</section>

			{open === 'invite' && (
				<Sheet title={text.invite.title(person.name)} onClose={close}>
					<InviteLink group={group} person={person} />
				</Sheet>
			)}
			{open === 'coins' && (
				<Sheet title={text.adjust.title(person.name, currency.name)} onClose={close}>
					<CoinsForm onSubmit={(input) => save('POST /coins', { ...input, person: person.id })} />
				</Sheet>
			)}
			{open === 'pin' && <PinSheet person={person} view={view} change={change} onClose={close} />}
			{open === 'edit' && (
				<Sheet title={text.people.editTitle(person.name)} onClose={close}>
					<PersonForm person={person} asksPin={Boolean(view.guardsPins && view.you.hasPin)} submit={text.save} onSubmit={(details) => save('POST /people/edit', { ...details, person: person.id })} />
				</Sheet>
			)}
			{open === 'remove' && (
				<Question title={text.people.removeTitle(person.name)} yes={text.people.remove(person.name)} onYes={remove} onClose={close}>
					<p>{text.people.removeMeans}</p>
				</Question>
			)}
		</>
	);
}

/** Gives coins, or takes some back. */
function CoinsForm({ onSubmit }: { onSubmit: Act<{ amount: number; note: string | null }> }) {
	const [amount, setAmount] = useState('');
	const [note, setNote] = useState('');
	const [isTaking, setIsTaking] = useState(false);
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		setTrouble(await onSubmit({ amount: isTaking ? -Number(amount) : Number(amount), note: note.trim() || null }));
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<label>
				{text.adjust.how}
				<select value={isTaking ? 'take' : 'give'} onChange={(event) => setIsTaking(event.target.value === 'take')}>
					<option value="give">{text.adjust.give}</option>
					<option value="take">{text.adjust.take}</option>
				</select>
			</label>
			<label>
				{text.adjust.amount}
				<input type="number" inputMode="numeric" min={1} max={100_000} step={1} required value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
			</label>
			<label>
				{text.adjust.why}
				<input value={note} onChange={(event) => setNote(event.target.value)} maxLength={80} autoComplete="off" />
			</label>
			<button disabled={isBusy}>{isTaking ? text.adjust.take : text.adjust.give}</button>
		</form>
	);
}
