import { type FormEvent, useEffect, useState } from 'react';
import { encode } from 'uqr';
import type { Device, GroupSettings, LeaderView, Person, PersonView, Template } from '../shared/api.ts';
import { ExtrasForm, GoalForm } from './ExtrasForms.tsx';
import { Coins } from './Coins.tsx';
import { Face, Icon, randomFace } from './Face.tsx';
import { type Act, PersonForm, PinForm, Question, Sheet, TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { inviteLink } from './invite.ts';
import { TaskForm } from './TaskForm.tsx';
import { en as text } from './text/en.ts';

type Open = { is: 'add' } | { is: 'edit'; person: Person } | { is: 'remove'; person: Person } | { is: 'pin'; person: Person } | { is: 'invite'; person: Person | null } | { is: 'coins'; person: Person } | { is: 'goal' } | { is: 'template'; template: Template };

/** Where leaders look after the people, the devices, and the settings. */
export function ManagePage({ view, lead, group, change }: { view: PersonView; lead: LeaderView; group: SavedGroup; change: Change }) {
	const { you, isShared, people, fun } = view;
	const { goal } = fun;
	const [open, setOpen] = useState<Open>();
	const close = () => setOpen(undefined);

	/** Closes the open sheet when the change worked. */
	const save = async (route: string, input: object) => {
		const trouble = await change(route, input);
		if (!trouble) close();
		return trouble;
	};

	return (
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
							<Coins amount={lead.coins[person.id] ?? 0} />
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
								<button className="small" onClick={() => setOpen({ is: 'coins', person })}>
									{text.adjust.button(fun.currency.name)}
								</button>
							</div>
						</li>
					))}
				</ul>
				<button onClick={() => setOpen({ is: 'add' })}>{text.people.add}</button>
			</section>
			{lead.templates.length > 0 && (
				<section>
					<h2>{text.templates.title}</h2>
					<ul className="list">
						{lead.templates.map((template) => (
							<li key={template.id}>
								<Icon icon={template.icon} />
								<div>
									<strong>{template.title}</strong>
									<small>{text.schedule(template.schedule)}</small>
								</div>
								<Coins amount={template.reward} />
								<button className="small" onClick={() => setOpen({ is: 'template', template })}>
									{text.people.edit}
								</button>
							</li>
						))}
					</ul>
				</section>
			)}
			<section>
				<h2>{text.goal.title}</h2>
				<p className="quiet">{goal ? `${goal.title}. ${goal.isReached ? text.fun.done : text.fun.soFar(goal.earned, goal.amount)}` : text.goal.none}</p>
				<button onClick={() => setOpen({ is: 'goal' })}>{!goal ? text.goal.set : goal.isReached ? text.goal.next : text.goal.edit}</button>
			</section>
			<Devices devices={lead.devices} people={people} change={change} onShare={() => setOpen({ is: 'invite', person: null })} />
			<ExtrasForm extras={lead.extras} onSubmit={(extras) => change('POST /extras', extras)} />
			<SettingsForm settings={lead.settings} onSubmit={(settings) => change('POST /settings', settings)} />

			<Download group={group} />

			{open?.is === 'template' && (
				<Sheet title={text.templates.edit} onClose={close}>
					<p className="quiet">{text.templates.editMeans}</p>
					<TaskForm
						start={{ template: open.template }}
						lead={lead}
						people={people}
						submit={text.save}
						onSubmit={(details) => save('POST /templates/edit', { ...details, template: open.template.id })}
					/>
					<button className="plain" onClick={() => void save('POST /templates/remove', { template: open.template.id })}>
						{text.templates.remove}
					</button>
				</Sheet>
			)}
			{open?.is === 'add' && (
				<Sheet title={text.people.add} onClose={close}>
					<PersonForm person={{ name: '', face: randomFace(), role: 'member' }} submit={text.people.add} onSubmit={(person) => save('POST /people', person)} />
				</Sheet>
			)}
			{open?.is === 'edit' && (
				<Sheet title={text.people.editTitle(open.person.name)} onClose={close}>
					<PersonForm person={open.person} submit={text.save} onSubmit={(person) => save('POST /people/edit', { ...person, person: open.person.id })} />
					{open.person.id !== you.id && (
						<button
							type="button"
							className="plain"
							onClick={() => setOpen({ is: 'remove', person: open.person })}
						>
							{text.people.remove(open.person.name)}
						</button>
					)}
				</Sheet>
			)}
			{open?.is === 'remove' && (
				<Question
					title={text.people.removeTitle(open.person.name)}
					yes={text.people.remove(open.person.name)}
					onYes={() => save('POST /people/remove', { person: open.person.id })}
					onClose={close}
				>
					<p>{text.people.removeMeans}</p>
				</Question>
			)}
			{open?.is === 'pin' && (
				<Sheet title={text.pin.title(open.person.name)} onClose={close}>
					<SetPin person={open.person} isOwnDevice={open.person.id === you.id && !isShared} save={save} />
				</Sheet>
			)}
			{open?.is === 'goal' && (
				<Sheet title={text.goal.title} onClose={close}>
					<GoalForm goal={goal?.isReached ? null : goal} onSubmit={(input) => save('POST /goal', input)} />
					{goal && (
						<button className="plain" onClick={() => void save('POST /goal/remove', {})}>
							{text.goal.remove}
						</button>
					)}
				</Sheet>
			)}
			{open?.is === 'coins' && (
				<Sheet title={text.adjust.title(open.person.name, fun.currency.name)} onClose={close}>
					<CoinsForm onSubmit={(input) => save('POST /coins', { ...input, person: open.person.id })} />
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

/** Sets or removes a PIN. Only a leader can do it for someone else, or on a shared device. */
export function SetPin({ person, isOwnDevice, save }: { person: Person; isOwnDevice: boolean; save: (route: string, input: object) => Promise<Trouble | undefined> }) {
	const setPin = (pin: string | null) => (isOwnDevice ? save('POST /pin', { pin }) : save('POST /people/pin', { person: person.id, pin }));
	return (
		<>
			<p>{text.pin.what}</p>
			<PinForm label={text.pin.new} onPin={setPin} />
			{person.hasPin && (
				<button type="button" className="plain" onClick={() => void setPin(null)}>
					{text.pin.remove}
				</button>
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
			<h2>{text.settings.title}</h2>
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

function Devices({ devices, people, change, onShare }: { devices: Device[]; people: Person[]; change: Change; onShare: () => void }) {
	const [leaving, setLeaving] = useState<Device>();
	const ownerOf = (device: Device) => people.find(({ id }) => id === device.person)?.name ?? text.devices.everyone;

	async function disconnect({ id }: Device) {
		const trouble = await change('POST /devices/disconnect', { device: id });
		if (!trouble) setLeaving(undefined);
		return trouble;
	}

	return (
		<section>
			<h2>{text.devices.title}</h2>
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
			<button onClick={onShare}>{text.devices.addShared}</button>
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
