import { useState } from 'react';
import { Icon } from './Face.tsx';
import { TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import type { SavedGroup, Trouble } from './group.ts';
import { isNotified, turnOff, turnOn, waysToNotify } from './notify.ts';
import { en as text } from './text/en.ts';

/** Turns notifications on or off for this device. `address` is where the group sends them now. */
export function NotifySwitch({ address, group, change }: { address: string | null; group: SavedGroup; change: Change }) {
	const [isBusy, setIsBusy] = useState(false);
	const [trouble, setTrouble] = useState<Trouble>();
	const way = waysToNotify();
	if (way === 'none') return null;
	const isOn = isNotified(address);

	async function toggle() {
		if (way === 'homeScreen') return setTrouble({ is: 'notInstalled' });
		setTrouble(undefined);
		setIsBusy(true);
		setTrouble(await (isOn ? turnOff(change) : turnOn(group, change)));
		setIsBusy(false);
	}

	return (
		<>
			<button className="option" disabled={isBusy} onClick={() => void toggle()}>
				<Icon icon={isOn ? '🔔' : '🔕'} />
				<span>
					{isOn ? text.notify.on : text.notify.off}
					<small>{text.notify.what}</small>
				</span>
				<span className={isOn ? 'switch on' : 'switch'} />
			</button>
			<TroubleNote trouble={trouble} />
		</>
	);
}
