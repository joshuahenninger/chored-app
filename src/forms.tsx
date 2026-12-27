import { type FormEvent, type ReactNode, type Ref, useEffect, useId, useRef, useState } from 'react';
import type { Person, Role } from '../shared/api.ts';
import { Face, randomFace } from './Face.tsx';
import type { Trouble } from './group.ts';
import { FacePicker } from './Picker.tsx';
import { en as text } from './text/en.ts';

export interface PersonDetails {
	name: string;
	face: string;
	role: Role;
	/** The PIN of whoever makes this person a leader. */
	yourPin?: string;
}

/** Does something with the group, and returns what went wrong, if anything did. */
export type Act<Input> = (input: Input) => Promise<Trouble | undefined>;

export function describeTrouble(trouble: Trouble): string {
	if (trouble.is === 'pinWait') return text.trouble.pinWait(new Date(trouble.until));
	if (trouble.is === 'taken') return text.trouble.taken(trouble.by);
	return text.trouble[trouble.is];
}

export function TroubleNote({ trouble }: { trouble: Trouble | undefined }) {
	return (
		trouble && (
			<p role="alert" className="problem">
				{describeTrouble(trouble)}
			</p>
		)
	);
}

/** A panel over the page. Closing it any way calls `onClose`. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const heading = useId();
	useEffect(() => dialog.current?.showModal(), []);
	return (
		// React also tells a sheet when one that was opened from it closes.
		<dialog ref={dialog} aria-labelledby={heading} onClose={(event) => event.target === event.currentTarget && onClose()}>
			<div className="row">
				<h2 id={heading}>{title}</h2>
				<button type="button" className="plain" onClick={() => dialog.current?.close()}>
					{text.close}
				</button>
			</div>
			{children}
		</dialog>
	);
}

interface QuestionProps {
	title: string;
	yes: string;
	/** Does it, and closes the question when that worked. */
	onYes: () => Promise<Trouble | undefined>;
	onClose: () => void;
	children: ReactNode;
}

/** Asks before something that is hard to take back. */
export function Question({ title, yes, onYes, onClose, children }: QuestionProps) {
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);

	async function answer() {
		setIsBusy(true);
		setTrouble(await onYes());
		setIsBusy(false);
	}

	return (
		<Sheet title={title} onClose={onClose}>
			<TroubleNote trouble={trouble} />
			{children}
			<button disabled={isBusy} onClick={() => void answer()}>
				{yes}
			</button>
		</Sheet>
	);
}

/** A button for something that is hard to take back. It asks first, and `children` says what will happen. */
export function AskFirst({ label, title, onYes, children }: Omit<QuestionProps, 'yes' | 'onClose'> & { label: string }) {
	const [isAsking, setIsAsking] = useState(false);
	return (
		<>
			<button type="button" className="plain" onClick={() => setIsAsking(true)}>
				{label}
			</button>
			{isAsking && (
				<Question title={title} yes={label} onYes={onYes} onClose={() => setIsAsking(false)}>
					{children}
				</Question>
			)}
		</>
	);
}

interface PersonFormProps {
	person?: PersonDetails;
	/** Whether making someone a leader takes the PIN of whoever does it. */
	asksPin?: boolean;
	submit: string;
	onSubmit: Act<PersonDetails>;
}

/** Asks for a name and a face, and for a role when `person` says there is one to choose. */
export function PersonForm({ person, asksPin = false, submit, onSubmit }: PersonFormProps) {
	const [name, setName] = useState(person?.name ?? '');
	const [face, setFace] = useState(() => person?.face ?? randomFace());
	const [role, setRole] = useState<Role>(person?.role ?? 'leader');
	const [yourPin, setYourPin] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const needsPin = asksPin && person?.role === 'member' && role === 'leader';

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		setTrouble(await onSubmit({ name: name.trim(), face, role, ...(needsPin && { yourPin }) }));
		setYourPin('');
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<div className="who">
				<Face face={face} size={88} />
				<label>
					{text.person.name}
					<input value={name} onChange={(event) => setName(event.target.value)} maxLength={30} required pattern=".*\S.*" autoComplete="off" />
				</label>
			</div>
			<FacePicker face={face} onPick={setFace} />
			{person && (
				<label className="check">
					<input type="checkbox" checked={role === 'leader'} onChange={(event) => setRole(event.target.checked ? 'leader' : 'member')} />
					<span>
						{text.person.leader}
						<small>{text.person.leaderMeans}</small>
					</span>
				</label>
			)}
			{needsPin && <PinField label={text.pin.yours} value={yourPin} onChange={setYourPin} />}
			<button disabled={isBusy}>{submit}</button>
		</form>
	);
}

/** Changes someone's own picture and color. */
export function FaceForm({ person, onSubmit }: { person: Person; onSubmit: Act<string> }) {
	const [face, setFace] = useState(person.face);
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		setTrouble(await onSubmit(face));
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<div className="who">
				<Face face={face} size={88} />
				<strong>{person.name}</strong>
			</div>
			<FacePicker face={face} takesPhotos={person.role === 'leader'} onPick={setFace} />
			<button disabled={isBusy || face === person.face}>{text.save}</button>
		</form>
	);
}

interface PinFieldProps {
	label: string;
	value: string;
	onChange: (digits: string) => void;
	autoFocus?: boolean;
	ref?: Ref<HTMLInputElement>;
}

/** A field that holds up to four digits, and nothing else. */
export function PinField({ label, value, onChange, autoFocus = false, ref }: PinFieldProps) {
	return (
		<label>
			{label}
			<input
				ref={ref}
				className="pin"
				type="password"
				inputMode="numeric"
				autoComplete="off"
				required
				pattern="\d{4}"
				value={value}
				onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
				autoFocus={autoFocus}
			/>
		</label>
	);
}

/** Asks for four digits, and sends them when the last one is typed. */
export function PinForm({ label, onPin }: { label: string; onPin: Act<string> }) {
	const [pin, setPin] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();

	async function type(digits: string) {
		setPin(digits);
		if (digits.length < 4) return;
		setTrouble(await onPin(digits));
		setPin('');
	}

	return (
		<>
			<TroubleNote trouble={trouble} />
			<PinField label={label} value={pin} onChange={(digits) => void type(digits)} autoFocus />
		</>
	);
}
