import { createContext, useContext } from 'react';
import type { SavedGroup } from './group.ts';
import { FACES } from './text/emoji.ts';

export const COLORS = ['#ffb84d', '#7ed0a7', '#8db8ff', '#f59ab5', '#c3a4f7', '#ff9478', '#6fd3dc', '#d8d36a', '#e6b08a', '#b4c2d3'];

/** The group whose photos the page shows. */
export const GroupContext = createContext<Pick<SavedGroup, 'url' | 'secret'> | undefined>(undefined);

export const isPhoto = (picture: string) => picture.startsWith('pic:');

function Picture({ picture }: { picture: string }) {
	const group = useContext(GroupContext);
	return isPhoto(picture) ? <img src={`${group?.url}/pictures/${picture.slice(4)}`} alt="" /> : picture;
}

/** A person's picture on their color. The name next to it says whose it is. */
export function Face({ face, size = 56 }: { face: string; size?: number }) {
	return (
		<span aria-hidden="true" className="face" style={{ width: size, height: size, fontSize: size * 0.6, background: COLORS[Number(face[0])] }}>
			<Picture picture={face.slice(1)} />
		</span>
	);
}

/** The picture of a task or an item. */
export function Icon({ icon }: { icon: string | null }) {
	return (
		icon && (
			<span aria-hidden="true" className="icon">
				<Picture picture={icon} />
			</span>
		)
	);
}

const oneOf = <Choice,>(choices: Choice[]) => choices[Math.floor(Math.random() * choices.length)] as Choice;

export const randomFace = () => `${Math.floor(Math.random() * COLORS.length)}${oneOf(FACES)[0]}`;
