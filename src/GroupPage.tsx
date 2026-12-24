import { useCallback, useEffect, useState } from 'react';
import { encode } from 'uqr';
import type { Device, GroupView, Person } from '../shared/api.ts';
import { Face, randomFace } from './Face.tsx';
import { type Act, PersonForm, PinForm, Sheet, TroubleNote } from './forms.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { aboutThisDevice, inviteLink } from './invite.ts';
import { connect, lose, type Show } from './setup.ts';
import { en as text } from './text/en.ts';

/** How long a shared device waits, with nobody touching it, before it goes back to the faces. */
const IDLE = 120_000;

/** Asks the group to change something, and shows what the group looks like after. */
type Change = (route: string, input?: object) => Promise<Trouble | undefined>;

export function GroupPage({ group, view: first, show }: { group: SavedGroup; view: GroupView; show: Show }) {
	const [view, setView] = useState(first);

	const change = useCallback<Change>(
		async (route, input) => {
			const answer = await ask(group, route, input);
			if ('ok' in answer) {
				setView(answer.ok);
				return undefined;
			}
			if (answer.problem.is === 'notAllowed') {
				// Something changed since this view, such as a role. The new view shows what is allowed now.
				const now = await ask(group, 'GET /group');
				if ('ok' in now) setView(now.ok);
			}
			if (answer.problem.is === 'key') lose(show);
			return answer.problem;
		},
		[group, show],
	);

	useEffect(() => {
		const refresh = () => document.visibilityState === 'visible' && void change('GET /group');
		document.addEventListener('visibilitychange', refresh);
		return () => document.removeEventListener('visibilitychange', refresh);
	}, [change]);

	switch (view.is) {
		case 'setup':
			return <Claim group={group} leaders={view.leaders} show={show} />;
		case 'faces':
			return <Faces people={view.people} change={change} />;
		case 'person':
			return <Home view={view} group={group} change={change} />;
	}
}

function Claim({ group, leaders, show }: { group: SavedGroup; leaders: Person[]; show: Show }) {
	const [isNew, setIsNew] = useState(leaders.length === 0);
	const [trouble, setTrouble] = useState<Trouble>();

	async function claim(who: object): Promise<Trouble | undefined> {
		const answer = await ask<{ secret: string }>(group, 'POST /claim', { ...who, about: aboutThisDevice() });
		if ('ok' in answer) {
			await connect(group.url, answer.ok.secret, show);
			return undefined;
		}
		if (answer.problem.is === 'key') lose(show);
		return answer.problem;
	}

	if (isNew) {
		return (
			<section>
				<h2>{text.claim.newTitle}</h2>
				<p>{text.claim.newWhat}</p>
				<PersonForm submit={text.claim.start} onSubmit={({ name, face }) => claim({ name, face })} />
			</section>
		);
	}
	return (
		<section>
			<h2>{text.claim.backTitle}</h2>
			<TroubleNote trouble={trouble} />
			<FaceButtons people={leaders} onTap={async ({ id }) => setTrouble(await claim({ person: id }))} />
			<button className="plain" onClick={() => setIsNew(true)}>
				{text.claim.someoneNew}
			</button>
		</section>
	);
}

function FaceButtons({ people, onTap }: { people: Person[]; onTap: (person: Person) => void }) {
	return (
		<div className="tapFaces">
			{people.map((person) => (
				<button key={person.id} onClick={() => onTap(person)}>
					<Face face={person.face} size={96} />
					{person.name}
				</button>
			))}
		</div>
	);
}

function Faces({ people, change }: { people: Person[]; change: Change }) {
	const [asking, setAsking] = useState<Person>();
	const [trouble, setTrouble] = useState<Trouble>();

	async function tap(person: Person) {
		setTrouble(undefined);
		if (person.hasPin) setAsking(person);
		else setTrouble(await change('POST /tap', { person: person.id }));
	}

	return (
		<section>
			<h2>{text.faces.title}</h2>
			<TroubleNote trouble={trouble} />
			<FaceButtons people={people} onTap={tap} />
			{asking && (
				<Sheet title={text.faces.hello(asking.name)} onClose={() => setAsking(undefined)}>
					<PinForm label={text.pin.enter} onPin={(pin) => change('POST /tap', { person: asking.id, pin })} />
				</Sheet>
			)}
		</section>
	);
}

type Open = { is: 'add' } | { is: 'edit'; person: Person } | { is: 'pin'; person: Person } | { is: 'invite'; person: Person | null };

function Home({ view, group, change }: { view: Extract<GroupView, { is: 'person' }>; group: SavedGroup; change: Change }) {
	const { you, isShared, people, devices } = view;
	const [open, setOpen] = useState<Open>();
	const close = () => setOpen(undefined);

	useEffect(() => {
		if (!isShared) return;
		let timer = 0;
		const wait = () => {
			clearTimeout(timer);
			timer = window.setTimeout(() => void change('POST /leave'), IDLE);
		};
		wait();
		document.addEventListener('pointerdown', wait);
		document.addEventListener('keydown', wait);
		return () => {
			clearTimeout(timer);
			document.removeEventListener('pointerdown', wait);
			document.removeEventListener('keydown', wait);
		};
	}, [isShared, change]);

	/** Closes the open sheet when the change worked. */
	const save = async (route: string, input: object) => {
		const trouble = await change(route, input);
		if (!trouble) close();
		return trouble;
	};
	const setPin = (person: Person, pin: string | null) => (person.id === you.id && !isShared ? save('POST /pin', { pin }) : save('POST /people/pin', { person: person.id, pin }));

	return (
		<>
			<section className="you">
				<Face face={you.face} size={72} />
				<div>
					<h2>{text.home.hello(you.name)}</h2>
					<p>{text.home.nothingYet}</p>
				</div>
				{isShared ? (
					<button onClick={() => void change('POST /leave')}>{text.home.done}</button>
				) : (
					!devices && (
						<button className="plain" onClick={() => setOpen({ is: 'pin', person: you })}>
							{you.hasPin ? text.pin.change : text.pin.set}
						</button>
					)
				)}
			</section>

			{devices && (
				<>
					<section>
						<h2>{text.people.title}</h2>
						<ul className="list">
							{people.map((person) => (
								<li key={person.id}>
									<Face face={person.face} />
									<div>
										<strong>{person.name}</strong>
										<small>{person.role === 'leader' ? text.people.leader : text.people.member}</small>
									</div>
									<div className="actions">
										<button className="small" onClick={() => setOpen({ is: 'invite', person })}>
											{text.people.invite}
										</button>
										<button className="small" onClick={() => setOpen({ is: 'edit', person })}>
											{text.people.edit}
										</button>
										<button className="small" onClick={() => setOpen({ is: 'pin', person })}>
											{text.people.pin}
										</button>
									</div>
								</li>
							))}
						</ul>
						<button onClick={() => setOpen({ is: 'add' })}>{text.people.add}</button>
					</section>
					<Devices devices={devices} people={people} change={change} onShare={() => setOpen({ is: 'invite', person: null })} />
				</>
			)}

			{open?.is === 'add' && (
				<Sheet title={text.people.add} onClose={close}>
					<PersonForm person={{ name: '', face: randomFace(), role: 'member' }} submit={text.people.add} onSubmit={(person) => save('POST /people', person)} />
				</Sheet>
			)}
			{open?.is === 'edit' && (
				<Sheet title={text.people.editTitle(open.person.name)} onClose={close}>
					<PersonForm person={open.person} submit={text.save} onSubmit={(person) => save('POST /people/edit', { ...person, person: open.person.id })} />
				</Sheet>
			)}
			{open?.is === 'pin' && (
				<Sheet title={text.pin.title(open.person.name)} onClose={close}>
					<p>{text.pin.what}</p>
					<PinForm label={text.pin.new} onPin={(pin) => setPin(open.person, pin)} />
					{open.person.hasPin && (
						<button type="button" className="plain" onClick={() => void setPin(open.person, null)}>
							{text.pin.remove}
						</button>
					)}
				</Sheet>
			)}
			{open?.is === 'invite' && (
				<Sheet title={open.person ? text.invite.title(open.person.name) : text.invite.sharedTitle} onClose={close}>
					<InviteLink group={group} person={open.person} />
				</Sheet>
			)}
		</>
	);
}

function Devices({ devices, people, change, onShare }: { devices: Device[]; people: Person[]; change: Change; onShare: () => void }) {
	const [trouble, setTrouble] = useState<Trouble>();
	const disconnect: Act<Device> = ({ id }) => change('POST /devices/disconnect', { device: id });
	return (
		<section>
			<h2>{text.devices.title}</h2>
			<TroubleNote trouble={trouble} />
			<ul className="list">
				{devices.map((device) => {
					const owner = people.find(({ id }) => id === device.person)?.name ?? text.devices.everyone;
					return (
						<li key={device.id}>
							<div>
								<strong>{text.devices.name(owner, device.about)}</strong>
								<small>{device.isThis ? text.devices.isThis : text.devices.seen(new Date(device.seen))}</small>
							</div>
							<button
								className="small"
								onClick={async () => {
									if (confirm(device.isThis ? text.devices.confirmThis : text.devices.confirm(owner, device.about))) setTrouble(await disconnect(device));
								}}
							>
								{text.devices.disconnect}
							</button>
						</li>
					);
				})}
			</ul>
			<button onClick={onShare}>{text.devices.addShared}</button>
		</section>
	);
}

function InviteLink({ group, person }: { group: SavedGroup; person: Person | null }) {
	const [link, setLink] = useState<string>();
	const [trouble, setTrouble] = useState<Trouble>();
	const [isCopied, setIsCopied] = useState(false);

	useEffect(() => {
		void ask<{ invite: string }>(group, 'POST /invites', { person: person?.id ?? null }).then((answer) => {
			if ('ok' in answer) setLink(inviteLink({ url: group.url, secret: answer.ok.invite }));
			else setTrouble(answer.problem);
		});
	}, [group, person]);

	if (!link) return <TroubleNote trouble={trouble} />;
	return (
		<>
			<p>{person ? text.invite.what(person.name) : text.invite.sharedWhat}</p>
			<QrCode value={link} />
			<button
				type="button"
				onClick={async () => {
					await navigator.clipboard.writeText(link);
					setIsCopied(true);
				}}
			>
				{isCopied ? text.invite.copied : text.invite.copy}
			</button>
			{'share' in navigator && (
				<button type="button" className="plain" onClick={() => void navigator.share({ url: link }).catch(() => {})}>
					{text.invite.share}
				</button>
			)}
			<p className="quiet">{text.invite.limits}</p>
		</>
	);
}

function QrCode({ value }: { value: string }) {
	const { data, size } = encode(value, { border: 3 });
	const squares = data.flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : [])));
	return (
		<svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={text.invite.code} className="code" shapeRendering="crispEdges">
			<path d={`M0 0h${size}v${size}H0z`} fill="#fff" />
			<path d={squares.join('')} fill="#000" />
		</svg>
	);
}
