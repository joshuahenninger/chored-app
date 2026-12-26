import { type FormEvent, useRef, useState } from 'react';
import type { Person, PersonView } from '../shared/api.ts';
import { type Act, PinField, PinForm, Sheet, TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import type { Trouble } from './group.ts';
import { en as text } from './text/en.ts';

interface NewPin {
	/** Nothing, to remove the PIN. */
	pin: string | null;
	/** The PIN of whoever is changing it. */
	yourPin?: string;
}

/** Sets, changes or removes a PIN. Only a leader can do it for someone else, or on a shared device. */
export function PinSheet({ person, view, change, onClose }: { person: Person; view: PersonView; change: Change; onClose: () => void }) {
	const { you, isShared, guardsPins, people } = view;
	const isYou = person.id === you.id;

	async function save(input: NewPin) {
		const trouble = await (isYou && !isShared ? change('POST /pin', input) : change('POST /people/pin', { ...input, person: person.id }));
		if (!trouble) onClose();
		return trouble;
	}

	if (guardsPins && !isYou && !you.hasPin) {
		return (
			<Sheet key="ownFirst" title={text.pin.ownFirst} onClose={onClose}>
				<p>{text.pin.ownFirstWhy}</p>
				<PinForm label={text.pin.new} onPin={(pin) => change('POST /pin', { pin })} />
			</Sheet>
		);
	}
	const hasOtherLeader = people.some(({ id, role }) => role === 'leader' && id !== you.id);
	return (
		<Sheet key="pin" title={text.pin.title(person.name)} onClose={onClose}>
			<p>{text.pin.what}</p>
			{guardsPins && you.hasPin ? (
				<>
					<ChangePin label={isYou ? text.pin.now : text.pin.yours} canRemove={person.hasPin} onSave={save} />
					<p className="quiet">{you.role === 'member' ? text.pin.forgot : hasOtherLeader ? text.pin.forgotLeader : text.pin.forgotAlone}</p>
				</>
			) : (
				<>
					<PinForm label={text.pin.new} onPin={(pin) => save({ pin })} />
					{person.hasPin && (
						<button type="button" className="plain" onClick={() => void save({ pin: null })}>
							{text.pin.remove}
						</button>
					)}
				</>
			)}
		</Sheet>
	);
}

/** Asks for the PIN of whoever is here, which `label` names, along with the new one. */
function ChangePin({ label, canRemove, onSave }: { label: string; canRemove: boolean; onSave: Act<NewPin> }) {
	const [yourPin, setYourPin] = useState('');
	const [pin, setPin] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const yours = useRef<HTMLInputElement>(null);

	async function save(pin: string | null) {
		setIsBusy(true);
		const trouble = await onSave({ pin, yourPin });
		setTrouble(trouble);
		setYourPin('');
		setIsBusy(false);
		if (trouble) yours.current?.focus();
	}

	return (
		<form
			onSubmit={(event: FormEvent) => {
				event.preventDefault();
				void save(pin);
			}}
		>
			<TroubleNote trouble={trouble} />
			<PinField ref={yours} label={label} value={yourPin} onChange={setYourPin} autoFocus />
			<PinField label={text.pin.new} value={pin} onChange={setPin} />
			<button disabled={isBusy}>{text.save}</button>
			{canRemove && (
				<button type="button" className="plain" disabled={isBusy} onClick={() => yours.current?.reportValidity() && void save(null)}>
					{text.pin.remove}
				</button>
			)}
		</form>
	);
}
