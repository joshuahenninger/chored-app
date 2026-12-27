import { type FormEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Device, GroupSettings, LeaderView, Person, PersonView, Template } from '../shared/api.ts';
import { Buddies } from './Buddies.tsx';
import { Coins } from './Coins.tsx';
import { ExtrasForm, GoalForm } from './ExtrasForms.tsx';
import { Face, Icon, randomFace } from './Face.tsx';
import { type Act, AskFirst, PersonForm, Question, Sheet, TroubleNote } from './forms.tsx';
import { GoalCard } from './Fun.tsx';
import type { Change } from './GroupPage.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { HistoryPage } from './HistoryPage.tsx';
import { InviteLink } from './InviteLink.tsx';
import { PersonScreen } from './PersonScreen.tsx';
import { Row } from './Row.tsx';
import { Symbol } from './Symbol.tsx';
import { TaskForm } from './TaskForm.tsx';
import { en as text } from './text/en.ts';

/** A screen that a row of the list opens. A person's has their id. */
interface Place {
	is: 'person' | 'templates' | 'goal' | 'devices' | 'extras' | 'history' | 'settings';
	id?: string;
}

/** Follows which screen is open. The device's own Back closes it too. */
function usePlace() {
	const [place, setPlace] = useState<Place>();
	const [last, setLast] = useState<Place>();
	const isAway = useRef(false);
	const listTop = useRef(0);

	useEffect(() => {
		const returned = () => {
			isAway.current = false;
			setPlace(undefined);
		};
		history.scrollRestoration = 'manual';
		addEventListener('popstate', returned);
		return () => {
			removeEventListener('popstate', returned);
			if (isAway.current) history.back();
		};
	}, []);
	useLayoutEffect(() => {
		scrollTo(0, place ? 0 : listTop.current);
	}, [place]);

	function go(to: Place) {
		listTop.current = scrollY;
		isAway.current = true;
		history.pushState(null, '');
		setLast(to);
		setPlace(to);
	}

	return { place, last, go, back: () => history.back() };
}

/** Where leaders look after the people, the devices, and the settings, and see what happened. */
export function ManagePage({ view, version, lead, group, change }: { view: PersonView; version: number; lead: LeaderView; group: SavedGroup; change: Change }) {
	const { people, fun } = view;
	const { goal, currency } = fun;
	const { place, last, go, back } = usePlace();
	const [isAdding, setIsAdding] = useState(false);
	const person = place?.is === 'person' ? people.find(({ id }) => id === place.id) : undefined;
	const row = (to: Place) => ({ isLast: last?.is === to.is && last.id === to.id, onOpen: () => go(to) });

	/** Goes back to the list when the change worked. */
	async function finish(route: string, input: object) {
		const trouble = await change(route, input);
		if (!trouble) back();
		return trouble;
	}

	async function add(details: object) {
		const trouble = await change('POST /people', details);
		if (!trouble) setIsAdding(false);
		return trouble;
	}

	if (person) {
		return (
			<Screen key={person.id} title={person.name} onBack={back}>
				<PersonScreen
					person={person}
					coins={lead.coins[person.id] ?? 0}
					view={view}
					group={group}
					change={change}
					onRemoved={back}
				/>
			</Screen>
		);
	}
	switch (place?.is) {
		case 'templates':
			return (
				<Screen title={text.templates.title} onBack={back}>
					<Templates lead={lead} people={people} change={change} />
				</Screen>
			);
		case 'goal':
			return (
				<Screen title={text.goal.title} onBack={back}>
					{goal && <GoalCard goal={goal} />}
					<section>
						{goal?.isReached && <h2>{text.goal.next}</h2>}
						<GoalForm goal={goal?.isReached ? null : goal} onSubmit={(input) => finish('POST /goal', input)} />
						{goal && (
							<button className="plain" onClick={() => void finish('POST /goal/remove', {})}>
								{text.goal.remove}
							</button>
						)}
					</section>
				</Screen>
			);
		case 'devices':
			return (
				<Screen title={text.devices.title} onBack={back}>
					<Devices devices={lead.devices} people={people} group={group} change={change} />
				</Screen>
			);
		case 'extras':
			return (
				<Screen title={text.extras.title} onBack={back}>
					<ExtrasForm extras={lead.extras} onSubmit={(extras) => finish('POST /extras', extras)} />
				</Screen>
			);
		case 'history':
			return (
				<Screen title={text.history.title} onBack={back}>
					<HistoryPage group={group} version={version} />
				</Screen>
			);
		case 'settings':
			return (
				<Screen title={text.settings.title} onBack={back}>
					<SettingsForm settings={lead.settings} onSubmit={(settings) => finish('POST /settings', settings)} />
					<Download group={group} />
				</Screen>
			);
	}
	return (
		<>
			<section className="cards">
				<div className="row">
					<h2>{text.people.title}</h2>
					<button className="small" onClick={() => setIsAdding(true)}>
						{text.people.add}
					</button>
				</div>
				<div className="rows">
					{people.map(({ id, name, face, role }) => (
						<Row
							key={id}
							{...row({ is: 'person', id })}
							picture={<Face face={face} />}
							title={name}
							detail={role === 'leader' ? text.people.leader : text.people.member}
						>
							<Coins amount={lead.coins[id] ?? 0} />
						</Row>
					))}
				</div>
			</section>
			<section className="cards">
				<h2>{text.manage.setUp}</h2>
				<div className="rows">
					<Row {...row({ is: 'templates' })} picture={<Icon icon="🔁" />} title={text.templates.title} detail={text.templates.count(lead.templates.length)} />
					<Row
						{...row({ is: 'goal' })}
						picture={<Icon icon={goal?.icon ?? '🎯'} />}
						title={text.goal.title}
						detail={!goal ? text.goal.none : goal.isReached ? text.goal.reached(goal.title) : text.goal.soFar(goal.title, goal.earned, goal.amount)}
					/>
					<Row {...row({ is: 'devices' })} picture={<Icon icon="📱" />} title={text.devices.title} detail={text.devices.count(lead.devices.length)} />
					<Row {...row({ is: 'extras' })} picture={<Icon icon="✨" />} title={text.extras.title} detail={text.extras.has(currency.name)} />
					<Row {...row({ is: 'history' })} picture={<Icon icon="📜" />} title={text.history.title} detail={text.history.has} />
					<Row {...row({ is: 'settings' })} picture={<Icon icon="⚙️" />} title={text.settings.title} detail={text.settings.has} />
				</div>
			</section>

			{isAdding && (
				<Sheet title={text.people.add} onClose={() => setIsAdding(false)}>
					<PersonForm person={{ name: '', face: randomFace(), role: 'member' }} asksPin={Boolean(view.guardsPins && view.you.hasPin)} submit={text.people.add} onSubmit={add} />
				</Sheet>
			)}
		</>
	);
}

/** One of the screens behind the list, with a way back to it. */
function Screen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		heading.current?.focus({ preventScroll: true });
	}, []);
	return (
		<>
			<div className="title">
				<button className="tool" aria-label={text.back} onClick={onBack}>
					<Symbol is="back" />
				</button>
				<h2 ref={heading} tabIndex={-1}>
					{title}
				</h2>
			</div>
			{children}
		</>
	);
}

function Templates({ lead, people, change }: { lead: LeaderView; people: Person[]; change: Change }) {
	const [open, setOpen] = useState<Template>();

	/** Closes the sheet when the change worked. */
	async function save(route: string, input: object) {
		const trouble = await change(route, input);
		if (!trouble) setOpen(undefined);
		return trouble;
	}

	if (lead.templates.length === 0) {
		return (
			<div className="nothing">
				<Buddies pose="asleep" size="12rem" />
				<h3>{text.templates.none}</h3>
				<p>{text.templates.how}</p>
			</div>
		);
	}
	return (
		<>
			<section className="rows">
				{lead.templates.map((template) => (
					<Row key={template.id} picture={<Icon icon={template.icon} />} title={template.title} detail={text.schedule(template.schedule)} onOpen={() => setOpen(template)}>
						<Coins amount={template.reward} />
					</Row>
				))}
			</section>
			{open && (
				<Sheet title={text.templates.edit} onClose={() => setOpen(undefined)}>
					<p className="quiet">{text.templates.editMeans}</p>
					<TaskForm start={{ template: open }} lead={lead} people={people} submit={text.save} onSubmit={(details) => save('POST /templates/edit', { ...details, template: open.id })} />
					<AskFirst label={text.templates.remove} title={text.templates.removeTitle(open.title)} onYes={() => save('POST /templates/remove', { template: open.id })}>
						<p>{text.templates.removeMeans}</p>
					</AskFirst>
				</Sheet>
			)}
		</>
	);
}

function SettingsForm({ settings, onSubmit }: { settings: GroupSettings; onSubmit: Act<GroupSettings> }) {
	const [checked, setChecked] = useState(settings.checked);
	const [reward, setReward] = useState(String(settings.reward));
	const [timeZone, setTimeZone] = useState(settings.timeZone);
	const [trouble, setTrouble] = useState<Trouble>();
	const isSaved = checked === settings.checked && Number(reward) === settings.reward && timeZone === settings.timeZone;
	const zones = [...new Set([settings.timeZone, ...Intl.supportedValuesOf('timeZone')])].sort();

	async function save(event: FormEvent) {
		event.preventDefault();
		setTrouble(await onSubmit({ checked, reward: Number(reward), timeZone }));
	}

	return (
		<section>
			<form onSubmit={save}>
				<TroubleNote trouble={trouble} />
				<label>
					{text.settings.reward}
					<input type="number" inputMode="numeric" min={0} max={100_000} step={1} required value={reward} onChange={(event) => setReward(event.target.value)} />
				</label>
				<label className="check">
					<input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
					<span>{text.settings.checked}</span>
				</label>
				<label>
					{text.settings.timeZone}
					<select value={timeZone} onChange={(event) => setTimeZone(event.target.value)}>
						{zones.map((zone) => (
							<option key={zone} value={zone}>
								{zone.replaceAll('_', ' ')}
							</option>
						))}
					</select>
				</label>
				<button disabled={isSaved}>{text.save}</button>
			</form>
		</section>
	);
}

/** Saves everything the group knows as a file. */
function Download({ group }: { group: SavedGroup }) {
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);

	async function save() {
		setIsBusy(true);
		const answer = await ask<object>(group, 'GET /export');
		setIsBusy(false);
		if ('problem' in answer) return setTrouble(answer.problem);
		setTrouble(undefined);
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([JSON.stringify(answer.ok, null, '\t')], { type: 'application/json' }));
		link.download = `chored-${new Date().toISOString().slice(0, 10)}.json`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
	}

	return (
		<section>
			<h2>{text.download.title}</h2>
			<TroubleNote trouble={trouble} />
			<p>{text.download.what}</p>
			<button disabled={isBusy} onClick={() => void save()}>
				{text.download.save}
			</button>
		</section>
	);
}

function Devices({ devices, people, group, change }: { devices: Device[]; people: Person[]; group: SavedGroup; change: Change }) {
	const [isSharing, setIsSharing] = useState(false);
	const [leaving, setLeaving] = useState<Device>();
	const ownerOf = (device: Device) => people.find(({ id }) => id === device.person)?.name ?? text.devices.everyone;

	async function disconnect({ id }: Device) {
		const trouble = await change('POST /devices/disconnect', { device: id });
		if (!trouble) setLeaving(undefined);
		return trouble;
	}

	return (
		<section>
			<ul className="list">
				{devices.map((device) => (
					<li key={device.id}>
						<div>
							<strong>{text.devices.name(ownerOf(device), device.about)}</strong>
							<small>{device.isThis ? text.devices.isThis : text.devices.seen(new Date(device.seen))}</small>
						</div>
						<button className="small" onClick={() => setLeaving(device)}>
							{text.devices.disconnect}
						</button>
					</li>
				))}
			</ul>
			<button onClick={() => setIsSharing(true)}>{text.devices.addShared}</button>
			{isSharing && (
				<Sheet title={text.invite.sharedTitle} onClose={() => setIsSharing(false)}>
					<InviteLink group={group} person={null} />
				</Sheet>
			)}
			{leaving && (
				<Question title={text.devices.disconnectTitle} yes={text.devices.disconnect} onYes={() => disconnect(leaving)} onClose={() => setLeaving(undefined)}>
					<p>
						<strong>{text.devices.name(ownerOf(leaving), leaving.about)}</strong>
					</p>
					<p>{leaving.isThis ? text.devices.disconnectThisMeans : text.devices.disconnectMeans}</p>
				</Question>
			)}
		</section>
	);
}
