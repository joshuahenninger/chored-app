import { useContext, useState } from 'react';
import { firstEmoji } from '../shared/emoji.ts';
import { COLORS, Face, GroupContext, Icon, isPhoto } from './Face.tsx';
import { TroubleNote } from './forms.tsx';
import { ask, type Trouble } from './group.ts';
import { shrinkPhoto } from './photo.ts';
import { FACES, findEmoji, THINGS } from './text/emoji.ts';
import { en as text } from './text/en.ts';

const FACES_FIRST = [...FACES, ...THINGS].map(([emoji]) => emoji);
const THINGS_FIRST = [...THINGS, ...FACES].map(([emoji]) => emoji);

/** Chooses an emoji from the grid, any other one by typing it, or a photo. */
function Picker({ picture, first, onPick }: { picture: string | null; first: string[]; onPick: (picture: string) => void }) {
	const group = useContext(GroupContext);
	const [search, setSearch] = useState('');
	const [trouble, setTrouble] = useState<Trouble | 'photo'>();
	const [isBusy, setIsBusy] = useState(false);

	const typed = firstEmoji(search);
	const found = typed ? [typed] : search.trim() ? findEmoji(search) : first;

	async function addPhoto(file: File | undefined) {
		if (!file || !group) return;
		setIsBusy(true);
		setTrouble(undefined);
		const data = await shrinkPhoto(file).catch(() => undefined);
		if (data) {
			const answer = await ask<{ picture: string }>(group, 'POST /pictures', { data });
			if ('ok' in answer) onPick(answer.ok.picture);
			else setTrouble(answer.problem);
		} else {
			setTrouble('photo');
		}
		setIsBusy(false);
	}

	return (
		<div className="picker">
			{trouble === 'photo' ? (
				<p role="alert" className="problem">
					{text.picture.cannotOpen}
				</p>
			) : (
				<TroubleNote trouble={trouble} />
			)}
			<div className="row">
				<input
					type="search"
					aria-label={text.picture.search}
					placeholder={text.picture.searchShort}
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					// Enter would save the form that this is in.
					onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
				/>
				<label className="file">
					<input type="file" accept="image/*" disabled={isBusy} onChange={(event) => void addPhoto(event.target.files?.[0])} />
					<span>{isBusy ? text.picture.adding : text.picture.photo}</span>
				</label>
			</div>
			<div className="emoji">
				{found.map((emoji) => (
					<button key={emoji} type="button" aria-pressed={emoji === picture} onClick={() => onPick(emoji)}>
						{emoji}
					</button>
				))}
			</div>
			{found.length === 0 && <p className="quiet">{text.picture.nothing}</p>}
		</div>
	);
}

/** Chooses a person's picture, and the color behind it. */
export function FacePicker({ face, onPick }: { face: string; onPick: (face: string) => void }) {
	const [color = '0', picture] = [face[0], face.slice(1)];
	return (
		<fieldset>
			<legend>{text.picture.title}</legend>
			<Picker picture={picture} first={FACES_FIRST} onPick={(next) => onPick(color + next)} />
			{!isPhoto(picture) && (
				<div className="colors">
					{COLORS.map((shade, index) => (
						<label key={shade}>
							<input type="radio" name="color" checked={color === String(index)} onChange={() => onPick(index + picture)} aria-label={text.picture.color(index + 1)} />
							<Face face={index + picture} size={40} />
						</label>
					))}
				</div>
			)}
		</fieldset>
	);
}

/** Shows the picture of a task or an item, and opens the picker when it is selected. */
export function IconField({ icon, onPick }: { icon: string | null; onPick: (icon: string | null) => void }) {
	const [isOpen, setIsOpen] = useState(false);
	const pick = (picture: string | null) => {
		setIsOpen(false);
		onPick(picture);
	};
	return (
		<div className="iconField">
			<button type="button" className="small" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
				<Icon icon={icon} />
				{icon ? text.picture.change : text.picture.add}
			</button>
			{icon && isOpen && (
				<button type="button" className="small" onClick={() => pick(null)}>
					{text.picture.remove}
				</button>
			)}
			{isOpen && <Picker picture={icon} first={THINGS_FIRST} onPick={pick} />}
		</div>
	);
}
