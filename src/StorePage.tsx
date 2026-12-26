import { type FormEvent, useContext, useState } from 'react';
import type { PersonView, StoreItem } from '../shared/api.ts';
import { Buddy } from './Buddy.tsx';
import { Coins, CurrencyContext } from './Coins.tsx';
import { Icon } from './Face.tsx';
import { type Act, Question, Sheet, TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import type { Trouble } from './group.ts';
import { IconField } from './Picker.tsx';
import { Symbol } from './Symbol.tsx';
import { suggestEmoji } from './text/emoji.ts';
import { en as text } from './text/en.ts';

type ItemInput = Omit<StoreItem, 'id' | 'bought'>;

/** Where people spend coins and keep their tickets, and where leaders stock the shelves. */
export function StorePage({ view, change }: { view: PersonView; change: Change }) {
	const { you, coins, store, lead } = view;
	const currency = useContext(CurrencyContext);
	const [open, setOpen] = useState<{ item?: StoreItem }>();
	const [buying, setBuying] = useState<StoreItem>();
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const tickets = view.tickets.filter(({ person }) => person === you.id);

	async function act(route: string, input: object) {
		setIsBusy(true);
		setTrouble(await change(route, input));
		setIsBusy(false);
	}

	/** Closes the sheet when the change worked. */
	async function save(route: string, input: object) {
		const problem = await change(route, input);
		if (!problem) setOpen(undefined);
		return problem;
	}

	async function buy({ id, price }: StoreItem) {
		const problem = await change('POST /items/buy', { item: id, price });
		if (!problem) {
			setBuying(undefined);
			// The new ticket is at the top.
			scrollTo(0, 0);
		}
		return problem;
	}

	return (
		<>
			<TroubleNote trouble={trouble} />
			{tickets.length > 0 && (
				<section className="cards">
					<h2>{text.store.tickets}</h2>
					<ul className="list">
						{tickets.map(({ id, title, icon, note, isAsked, wasDeclined }) => (
							<li key={id} className="ticket">
								<Icon icon={icon} />
								<div>
									<strong>{title}</strong>
									{(isAsked || wasDeclined) && <small>{isAsked ? text.board.waiting : text.store.wasDeclined}</small>}
									{note && <small className="note">{note}</small>}
								</div>
								{!isAsked && (
									<div className="actions">
										<button className="small go" disabled={isBusy} onClick={() => void act('POST /tickets/use', { ticket: id })}>
											{text.store.use}
										</button>
										{lead && (
											<button className="small" disabled={isBusy} onClick={() => void act('POST /tickets/refund', { ticket: id })}>
												{text.store.refund}
											</button>
										)}
									</div>
								)}
							</li>
						))}
					</ul>
				</section>
			)}

			<section className="cards">
				<div className="row">
					<h2>{text.store.title}</h2>
					{lead && (
						<button className="small" onClick={() => setOpen({})}>
							{text.store.add}
						</button>
					)}
				</div>
				{store.length === 0 && (
					<div className="nothing">
						<Buddy mood="asleep" size="9rem" hasBody />
						<h3>{text.store.empty}</h3>
						{lead && <p>{text.store.emptyLeader}</p>}
					</div>
				)}
				<ul className="shelf">
					{store.map((item) => (
						<ShelfItem key={item.id} item={item} coins={coins} onBuy={() => setBuying(item)} onEdit={lead && (() => setOpen({ item }))} />
					))}
				</ul>
			</section>

			{buying && (
				<Question title={text.store.buyTitle(buying.title)} yes={text.store.buyIt} onYes={() => buy(buying)} onClose={() => setBuying(undefined)}>
					<div className="wanted">
						<Icon icon={buying.icon} />
						<p>{text.store.buyMeans(text.coins(buying.price, currency.name), coins - buying.price)}</p>
					</div>
				</Question>
			)}
			{open && (
				<Sheet title={open.item ? text.store.edit : text.store.add} onClose={() => setOpen(undefined)}>
					<ItemForm
						{...(open.item ? { item: open.item } : {})}
						submit={open.item ? text.save : text.add}
						onSubmit={(details) => (open.item ? save('POST /items/edit', { ...details, item: open.item.id }) : save('POST /items', details))}
					/>
					{open.item && (
						<button className="plain" onClick={() => void save('POST /items/remove', { item: open.item?.id })}>
							{text.store.remove}
						</button>
					)}
				</Sheet>
			)}
		</>
	);
}

function ShelfItem({ item, coins, onBuy, onEdit }: { item: StoreItem; coins: number; onBuy: () => void; onEdit: (() => void) | undefined }) {
	const { title, icon, note, price, stock, weekly, bought } = item;
	const currency = useContext(CurrencyContext);
	const gone = stock === 0 ? text.store.soldOut : weekly !== null && bought >= weekly ? text.store.weekDone : undefined;
	const limits = [stock ? text.store.left(stock) : '', weekly === null ? '' : text.store.weekly(bought, weekly)].filter(Boolean);
	const canBuy = !gone && coins >= price;
	return (
		<li className={canBuy ? undefined : 'far'}>
			<Icon icon={icon} />
			<strong>{title}</strong>
			{!gone && limits.length > 0 && <small>{limits.join(' · ')}</small>}
			{note && <small className="note">{note}</small>}
			{canBuy ? (
				<button aria-label={text.store.buyFor(title, text.coins(price, currency.name))} onClick={onBuy}>
					<Coins amount={price} />
				</button>
			) : (
				<div>
					<Coins amount={price} />
					{!gone && <progress max={price} value={coins} aria-label={text.store.saved} />}
					<small>{gone ?? text.store.toGo(price - coins)}</small>
				</div>
			)}
			{onEdit && (
				<button className="tool" aria-label={text.people.editTitle(title)} onClick={onEdit}>
					<Symbol is="edit" />
				</button>
			)}
		</li>
	);
}

const toCount = (typed: string) => (typed === '' ? null : Number(typed));

function ItemForm({ item, submit, onSubmit }: { item?: StoreItem; submit: string; onSubmit: Act<ItemInput> }) {
	const [title, setTitle] = useState(item?.title ?? '');
	const [icon, setIcon] = useState(item?.icon ?? null);
	const [isIconChosen, setIsIconChosen] = useState(item !== undefined);
	const [price, setPrice] = useState(String(item?.price ?? 20));
	const [note, setNote] = useState(item?.note ?? '');
	const [stock, setStock] = useState(String(item?.stock ?? ''));
	const [weekly, setWeekly] = useState(String(item?.weekly ?? ''));
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		setTrouble(await onSubmit({ title: title.trim(), icon, note: note.trim() || null, price: Number(price), stock: toCount(stock), weekly: toCount(weekly) }));
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<label>
				{text.store.name}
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
				{text.store.price}
				<input type="number" inputMode="numeric" min={0} max={100_000} step={1} required value={price} onChange={(event) => setPrice(event.target.value)} />
			</label>
			<details open={Boolean(item && (item.note || item.stock !== null || item.weekly !== null))}>
				<summary>{text.task.more}</summary>
				<label>
					{text.task.note}
					<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} />
				</label>
				<label>
					{text.store.stock}
					<input type="number" inputMode="numeric" min={0} max={1000} step={1} placeholder={text.store.noLimit} value={stock} onChange={(event) => setStock(event.target.value)} />
				</label>
				<label>
					{text.store.perWeek}
					<input type="number" inputMode="numeric" min={1} max={1000} step={1} placeholder={text.store.noLimit} value={weekly} onChange={(event) => setWeekly(event.target.value)} />
				</label>
			</details>
			<button disabled={isBusy}>{submit}</button>
		</form>
	);
}
