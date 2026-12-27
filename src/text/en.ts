// Every word the app shows, in English.

import type { HistoryEntry, Schedule } from '../../shared/api.ts';
import { countCoins, countTime } from '../../shared/words.ts';

const list = (names: string[]) => new Intl.ListFormat('en').format(names);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock = (time: string) => new Date(`2000-01-01T${time}`).toLocaleTimeString('en', { timeStyle: 'short' });
const dayAndTime = (date: Date) => date.toLocaleString('en', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

export const en = {
	tagline: 'Do things. Earn coins. Spend them on something good.',

	save: 'Save',
	add: 'Add',
	close: 'Close',
	back: 'Back',
	coins: countCoins,
	duration: countTime,

	weekday: (day: number) => WEEKDAYS[day] ?? '',
	/** Says when a task repeats, such as "Mon and Thu, every 2 weeks, 7:00 AM". */
	schedule: (schedule: Schedule) => {
		const days =
			schedule.is === 'month'
				? `Day ${schedule.day} of each month`
				: schedule.days.length === 7
					? 'Every day'
					: list(schedule.days.map((day) => WEEKDAYS[day] ?? ''));
		const weeks = schedule.is === 'week' && schedule.every > 1 ? `, every ${schedule.every} weeks` : '';
		return `${days}${weeks}, ${clock(schedule.at)}${schedule.due ? `, due by ${clock(schedule.due)}` : ''}`;
	},

	explain: {
		title: 'Set up your group',
		intro: "Your group's tasks and coins live in your own free Cloudflare account. The people who make Chored can't see them.",
		whatTitle: 'What is Cloudflare?',
		what: 'Cloudflare is a company that runs websites and small programs. Its free plan is enough for a family or a small team.',
		stepsTitle: 'What happens next',
		steps: [
			'Cloudflare opens. Sign in, or create a free account.',
			'It asks you to let Chored change your Workers. A Worker is a small program, and Chored adds one that runs your group.',
			'Select Authorize, and you come back here.',
		],
		cancel: 'Chored uses that permission once, for a few seconds, and then cancels it.',
		start: 'Continue to Cloudflare',
		already: 'If you already use Cloudflare for something else, create a separate account for Chored. The permission covers every Worker in the account.',
		again: 'If you set up a group before, use the same Cloudflare account to get back to it. Nothing in it is lost.',
		back: 'Back to your group',
	},

	paste: {
		title: 'Were you invited?',
		link: 'Paste your invite link',
		join: 'Join',
		wrong: "That isn't an invite link. Copy all of it, and paste it again.",
	},

	update: {
		title: 'An update is ready',
		what: 'Cloudflare will ask you to authorize Chored again. Use the same account. It takes a few seconds, and nothing is lost.',
	},

	notify: {
		on: 'Notifications are on',
		off: 'Notifications are off',
		what: 'For your tasks, coins, and tickets',
	},

	homeScreen: {
		title: 'Put Chored on your home screen',
		menu: "Open your browser's menu and choose Install or Add to Home screen.",
		apple: [
			'Copy your link with the button below.',
			'Select Share, and then Add to Home Screen.',
			'Open Chored from your home screen, and paste the link there.',
		],
		copy: 'Copy my link',
		appleWhy: "The link is only for you, and works once. Your phone keeps the home screen apart from the browser, so Chored has to connect again there.",
	},

	download: {
		title: 'Your data',
		what: 'Saves everything in the group as one file: people, tasks, coins, history, and photos. It has no PINs, invites, or device keys in it.',
		save: 'Download everything',
	},

	privacy: {
		title: 'Privacy',
		back: 'Back to Chored',
		parts: [
			{
				title: 'Who has your data',
				says: [
					"Your group's data is in the Cloudflare account of the leader who set it up. The people who make Chored don't have it and can't see it.",
					'That leader can read and change everything in the group. Cloudflare stores it for them, under its own privacy policy.',
				],
			},
			{
				title: 'What a group keeps',
				says: [
					'The names that leaders enter, the picture each person has, and the tasks, coins, store, and history of what people did and when.',
					'What kind of device each person uses, such as "iPad", and about when it was last used.',
					'Where to send notifications, for each device that turned them on.',
					'PINs and device keys, stored scrambled. The leader who owns the account could still work out a 4-digit PIN, so pick one you use nowhere else.',
					'Chored never asks members for an email address, a birthday, or a last name. A nickname and an emoji are enough.',
				],
			},
			{
				title: 'Photos',
				says: [
					'Photos are optional, and only leaders can add them. Chored crops them to a small square, which also removes where they were taken.',
					"Each photo has a long, random address that only your group's screens show. Anyone who has that address can open the photo.",
				],
			},
			{
				title: 'Notifications',
				says: [
					'They are off until you turn them on, on each device.',
					"Your group sends them through the company that made your browser, such as Apple, Google, or Mozilla. They are locked so that only your device can read them. The company sees that your group sent one, and when.",
				],
			},
			{
				title: 'What this site does',
				says: [
					'It has no ads, no analytics, and no cookies. It keeps the key to your group on your device, with the last amount of coins it showed you and whether its sound is off.',
					"Cloudflare hosts this page, and sees your device's internet address like any website does.",
					"When a leader sets up or updates a group, the approval passes through Chored's installer on its way to Cloudflare. The installer doesn't store or log it, and the page cancels it right after.",
					"Setting up a group also asks Cloudflare's public DNS whether the group's address is ready.",
				],
			},
			{
				title: 'Taking it out or deleting it',
				says: [
					'A leader can download everything from the Group tab.',
					"Removing a person disconnects their devices and deletes their photo. Their name stays in the group's history.",
					'To delete the whole group, the leader who set it up deletes the Worker called chored-group in their Cloudflare account. That can\'t be undone.',
				],
			},
		],
	},

	working: {
		signIn: 'Finishing your sign-in…',
		install: 'Installing your group…',
		address: "Waiting for your group's address to work. This can take a few minutes…",
		open: 'Opening your group…',
		update: 'Updating your group…',
	},

	problem: {
		accounts: (found: number) =>
			found === 0
				? 'Cloudflare gave Chored no account to install in. Try again, and choose your account when it asks.'
				: 'Chored needs exactly one Cloudflare account. Try again, and choose only one.',
		refused: (message: string) =>
			`Cloudflare didn't allow the install. It said: "${message}" If your account is new, check for an email from Cloudflare that asks you to verify your address, and then try again.`,
		signIn: (message: string) => `Cloudflare couldn't finish the sign-in. It said: "${message}"`,
		declined: "You didn't authorize Chored, so nothing was installed. You can try again any time.",
		otherAccount:
			"That's a different Cloudflare account from the one your group is in, so your group didn't change. Chored installed a new, empty group there, which you can delete. Try again with your group's account.",
		notOurs: "That sign-in didn't start in this window. Try again from here.",
		installer: "Chored's installer didn't answer. Check your connection and try again.",
	},

	unreachable: {
		title: "Your group isn't answering",
		what: "Nothing is lost. Its address may need more time, or your connection may be down.",
		again: 'Try again',
		leader: 'If you lead the group and this keeps happening, set it up again with the same Cloudflare account.',
		setUp: 'Set up again',
	},

	outdated: {
		title: 'Your group needs an update',
		what: 'A leader does it by setting up again with the same Cloudflare account. Nothing in the group is lost, and every device stays connected.',
		update: 'Update the group',
	},

	disconnected: {
		title: "This device isn't connected",
		member: 'Ask a leader for a new invite, and open it on this device.',
		leader: 'If you lead the group, you can set it up again with the same Cloudflare account. Nothing in it is lost.',
		setUp: 'Set up a group',
	},

	badInvite: {
		title: "This invite doesn't work anymore",
		what: 'An invite works once, and only for a day. Ask a leader for a new one.',
		ok: 'OK',
	},

	join: {
		title: (name: string) => `Are you ${name}?`,
		what: (name: string) => `This device will open Chored as ${name}.`,
		yes: (name: string) => `Yes, I'm ${name}`,
		sharedTitle: 'Share this device?',
		sharedWhat: 'Everyone in the group can use it. They tap their face to start.',
		sharedYes: 'Share this device',
		replaces: 'This device is already connected. If you continue, it switches to this invite.',
		no: 'Not now',
	},

	claim: {
		newTitle: 'Your group is installed',
		newWhat: "You're its first leader. What should everyone call you?",
		start: 'Start',
		backTitle: 'Welcome back. Which one is you?',
		backPin: 'If you had a PIN, this removes it. You can choose a new one after.',
		someoneNew: "I'm not here",
	},

	person: {
		name: 'First name or nickname',
		leader: 'Leader',
		leaderMeans: 'Can add people, approve tasks, and run the store',
	},

	picture: {
		title: 'Picture',
		yours: 'Your picture',
		pick: 'Change your picture',
		search: 'Search, or type any emoji',
		searchShort: 'Search emoji',
		nothing: 'Nothing matches. You can type any emoji instead.',
		matches: 'Matches',
		categories: {
			common: 'Common',
			smileys: 'Smileys',
			people: 'People',
			animals: 'Animals and nature',
			food: 'Food and drink',
			activities: 'Activities',
			travel: 'Travel and places',
			objects: 'Objects',
			symbols: 'Symbols',
			flags: 'Flags',
		},
		photo: 'Use a photo',
		adding: 'Adding…',
		cannotOpen: "This device can't open that file as a picture. Try a different one.",
		add: 'Add a picture',
		change: 'Change the picture',
		remove: 'Remove it',
		color: (number: number) => `Color ${number}`,
	},

	faces: {
		title: "Who's here?",
		hello: (name: string) => `Hi, ${name}`,
	},

	home: {
		hello: (name: string) => `Hi, ${name}`,
		you: 'You and this device',
		onTheWay: (amount: number) => `${amount.toLocaleString('en')} more on the way`,
		streak: (days: number) => `${days} days in a row`,
		board: 'Board',
		store: 'Store',
		group: 'Group',
	},

	signOut: {
		yes: 'Sign out',
		what: 'Let someone else use this device',
		title: 'Sign out on this device?',
		means: 'It stays in the group, and anyone in the group can tap their face to use it. Your PIN signs you back in.',
		notified: 'Your notifications still show up here.',
		pinFirst: 'Choose a PIN first',
		pinWhy: "You'll need it to sign back in on this device.",
	},

	manage: {
		setUp: 'Set up',
	},

	people: {
		title: 'People',
		add: 'Add a person',
		leader: 'Leader',
		member: 'Member',
		edit: 'Edit',
		editTitle: (name: string) => `Edit ${name}`,
		remove: (name: string) => `Remove ${name}`,
		removeTitle: (name: string) => `Remove ${name} from the group?`,
		removeMeans: 'Their devices are disconnected, and any tasks they have go back to the board unpaid. Check their finished tasks first.',
	},

	adjust: {
		open: (currency: string) => `Give or take ${currency}`,
		title: (name: string, currency: string) => `${capital(currency)} for ${name}`,
		how: 'What to do',
		give: 'Give some',
		take: 'Take some back',
		amount: 'How many',
		why: 'Why (optional)',
	},

	store: {
		title: 'Store',
		tickets: 'Your tickets',
		empty: 'Nothing for sale yet',
		emptyLeader: 'Add something worth earning, such as picking the movie.',
		add: 'Add an item',
		edit: 'Edit the item',
		remove: 'Take it out of the store',

		name: 'Item',
		price: 'Price',
		stock: 'How many there are',
		perWeek: 'How many each person can buy a week',
		noLimit: 'No limit',

		buyFor: (title: string, price: string) => `Buy ${title} for ${price}`,
		buyTitle: (title: string) => `Buy "${title}"?`,
		buyMeans: (price: string, left: number) => `It costs ${price}. You'll have ${left.toLocaleString('en')} left.`,
		buyIt: 'Buy it',
		soldOut: 'Sold out',
		weekDone: 'No more until Sunday',
		saved: 'Saved so far',
		toGo: (amount: number) => `${amount.toLocaleString('en')} more to go`,
		left: (count: number) => `${count} left`,
		weekly: (bought: number, limit: number) => `${bought} of ${limit} this week`,

		use: 'Use it',
		refund: 'Refund',
		give: 'Given',
		decline: 'Not today',
		wasDeclined: 'Not today. You can ask again later.',
		wants: (name: string) => `${name} wants to use this`,
	},

	fun: {
		got: (coins: string) => `You got ${coins}!`,
		reached: (goal: string) => `You all did it! ${goal}`,
		mute: 'Sound is on',
		unmute: 'Sound is off',
		goal: 'Group goal',
		soFar: (earned: number, amount: number) => `${earned.toLocaleString('en')} of ${amount.toLocaleString('en')}, earned together`,
		done: 'You all did it!',
		leaderboard: 'Earned this week',
		/** After an amount that everyone on a step earned. */
		each: 'each',
	},

	goal: {
		title: 'Group goal',
		none: 'Pick a reward that everyone earns together.',
		soFar: (title: string, earned: number, amount: number) => `${title}, ${earned.toLocaleString('en')} of ${amount.toLocaleString('en')}`,
		reached: (title: string) => `${title}. You all did it!`,
		what: 'Everything anyone earns from tasks counts toward it. Nobody spends their own.',
		next: 'Set a new goal',
		remove: 'Remove the goal',
		name: 'Reward',
		amount: 'How much to earn together',
	},

	extras: {
		title: 'Extras',
		has: (currency: string) => `${capital(currency)}, golden tasks, streaks`,
		currency: 'What people earn',
		celebrates: { title: 'Celebrate', means: 'An animation and a sound when someone gets paid. Each device can turn its sound off.' },
		hasGolden: { title: 'Golden tasks', means: 'Once a day, a random unclaimed task pays double.' },
		hasStreaks: { title: 'Streaks', means: 'Counts days in a row with a finished task. One missed day a week is forgiven.' },
		hasLeaderboard: { title: 'Leaderboard', means: 'Shows everyone who earned the most this week.' },
	},

	settings: {
		title: 'Settings',
		has: 'Usual reward, time zone, your data',
		reward: 'Usual reward',
		checked: 'A leader checks tasks before they pay',
		timeZone: 'Time zone',
	},

	templates: {
		title: 'Repeating tasks',
		count: (count: number) => (count === 0 ? 'None yet' : count === 1 ? '1 task' : `${count} tasks`),
		none: 'Nothing repeats yet',
		how: 'When you add a task, choose how often it repeats.',
		edit: 'Edit the repeating task',
		editMeans: 'Changes apply the next time it shows up.',
		remove: 'Stop repeating it',
		removeTitle: (title: string) => `Stop repeating ${title}?`,
		removeMeans: "It won't show up again, and you can't undo that. If one is on the board now, it stays there.",
	},

	history: {
		title: 'History',
		has: 'What everyone did, and when',
		nothing: 'What happens in the group shows up here.',
		about: ({ is, title, person }: HistoryEntry) => {
			if (is === 'settings') return 'Settings';
			if (is === 'extras') return 'Extras';
			return title ?? (is === 'adjusted' ? 'From a leader' : (person ?? 'Shared device'));
		},
		was: (name: string) => `Called ${name} before`,
		now: 'and now',
		older: 'Show older',
		day: (date: Date) => date.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
		entry: (is: Exclude<HistoryEntry['is'], 'missed'>, name: string, helpers: string[], by: string | null, date: Date) => {
			const who = by ?? name;
			const what = {
				suggested: `${who} suggested it`,
				added: `${who} added it`,
				edited: `${who} changed it`,
				deleted: `${who} deleted it`,
				sentBack: by ? `${by} sent it back to ${name}` : `${name} sent it back`,
				repeatAdded: `${who} set it to repeat`,
				repeatEdited: `${who} changed it for every time it repeats`,
				repeatDeleted: `${who} stopped repeating it`,
				itemAdded: `${who} added it to the store`,
				itemEdited: `${who} changed it in the store`,
				itemDeleted: `${who} took it out of the store`,
				declined: by ? `${by} told ${name} not today` : `${name} kept the ticket`,
				personAdded: by ? `${by} added them to the group` : 'Joined by setting up the group',
				personEdited: by ? `${by} changed their name or picture` : 'Changed their own name or picture',
				madeLeader: `${who} made them a leader`,
				madeMember: by ? `${by} made them a member` : 'Stopped being a leader',
				personRemoved: `${who} removed them from the group`,
				pinSet: by ? `${by} set their PIN` : 'Set their own PIN',
				pinRemoved: by ? `${by} removed their PIN` : 'Removed their own PIN',
				invited: by ? `${by} made an invite` : 'Made an invite for another device',
				connected: name ? `${name} connected it` : 'Connected as a shared device',
				disconnected: by ? `${by} disconnected ${name ? `${name}'s` : 'this shared'} device` : `${name} disconnected it`,
				settings: `${who} changed them`,
				extras: `${who} changed them`,
				goalSet: `${who} made it the group goal`,
				goalEdited: `${who} changed the group goal`,
				goalReached: 'The group reached it',
				goalEnded: `${who} ended the group goal`,
				claimed: `${name} claimed it`,
				returned: `${name} gave it back`,
				ranOut: `${name} ran out of time`,
				assigned: by ? `${by} gave it to ${name}` : `${name} took it`,
				freed: by ? `${by} took it back from ${name}` : `${name} gave it back`,
				joined: by ? `${by} added ${name} to the team` : `${name} joined the team`,
				left: by ? `${by} took ${name} off the team` : `${name} left the team`,
				paid: helpers.length > 0 ? `${name} did it with ${list(helpers)}` : `${name} did it`,
				bought: `${name} bought it`,
				given: `${name} used the ticket`,
				refunded: `${name} got a refund`,
				adjusted: name,
			}[is];
			const whoElse = helpers.length > 0 && `${list(helpers)} ${helpers.length === 1 ? 'was' : 'were'} helping`;
			const more: Partial<Record<HistoryEntry['is'], string | false | null>> = {
				returned: whoElse,
				ranOut: whoElse,
				freed: whoElse,
				paid: by && `Checked by ${by}`,
				given: by && `Given by ${by}`,
				refunded: by && `Refunded by ${by}`,
				adjusted: by && `Changed by ${by}`,
			};
			return `${what}, ${date.toLocaleTimeString('en', { timeStyle: 'short' })}${more[is] ? `. ${more[is]}` : ''}`;
		},
		missed: (name: string | null) => (name ? `${name} missed it` : 'Nobody did it'),
	},

	repeat: {
		title: 'Repeat',
		never: "Doesn't repeat",
		day: 'Every day',
		week: 'On days of the week',
		month: 'Every month',
		days: 'Days',
		howOften: 'How often',
		everyWeeks: (weeks: number) => (weeks === 1 ? 'Every week' : `Every ${weeks} weeks`),
		dayOfMonth: 'Day of the month',
		at: 'Shows up at',
		due: 'Due by (optional)',
		dueTooEarly: 'It has to be due after it shows up.',
		missed: 'If nobody claims it',
		replace: 'The next one replaces it',
		addUp: 'Let them add up',
	},

	board: {
		needsYou: 'Needs you',
		mine: 'Mine',
		open: 'Up for grabs',
		nothingOpen: 'Nothing else right now.',
		allDone: 'All done!',
		goPlay: 'Nothing left to grab. Go play!',
		allClear: 'All clear!',
		addSome: 'Nothing on the board. Add a task when something needs doing.',
		suggested: 'Your ideas',
		beingDone: 'Being done',
		comingUp: 'Coming up',
		showsUp: (date: Date) => `Shows up ${dayAndTime(date)}`,

		golden: 'Golden task: pays double',
		claim: 'Claim',
		edit: 'Edit',
		done: 'Done',
		giveBack: 'Give back',
		addPeople: 'Add people',
		changeTeam: 'Team',
		leave: 'Leave',
		approve: 'Approve',
		sendBack: 'Send back',
		addIt: 'Add it',
		noThanks: 'No thanks',
		change: 'Change',

		waiting: 'Waiting for a leader',
		doneBy: (names: string[]) => `Done by ${list(names)}`,
		doing: (names: string[]) => `${list(names)} ${names.length === 1 ? 'is' : 'are'} on it`,
		together: (names: string[]) => `With ${list(names)}.`,
		helping: (name: string, others: string[]) => `Helping ${name}${others.length > 0 ? `, with ${list(others)}` : ''}.`,
		suggestedBy: (name: string) => `${name}'s idea`,
		reservedFor: (name: string) => `For ${name}`,
		wasSentBack: (note: string) => (note ? `Not finished yet: ${note}` : 'Not finished yet.'),
		runsOut: (date: Date) => `Finish by ${date.toLocaleString('en', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`,
		due: (date: Date) => `Due ${dayAndTime(date)}`,
		wasDue: (date: Date) => `Was due ${dayAndTime(date)}`,
		late: 'Overdue',
		limit: (duration: string) => `${duration} to finish`,
		whatIsLeft: "What's left to do? (optional)",
		whoInstead: 'Who should do it?',
		backToBoard: 'Put it back on the board',
	},

	task: {
		add: 'Add a task',
		edit: 'Edit the task',
		remove: 'Delete the task',
		removeTitle: (title: string) => `Delete ${title}?`,
		removeMeans: "It leaves the board for everyone, and you can't undo that.",
		name: 'Task',
		again: 'Tasks you added before',
		reward: 'Reward',
		more: 'More options',
		note: 'Note',
		due: 'Due',
		limit: 'Time to finish it after claiming',
		noLimit: 'No limit',
		who: "Who it's for",
		anyone: 'Anyone',
		checked: 'A leader checks it before it pays',
		golden: 'Make it golden, so it pays double',
		suggest: 'Suggest a task',
		suggestWhat: 'A leader decides the reward and adds it.',
	},

	team: {
		title: 'Teamwork',
		ways: {
			alone: 'One person does it',
			split: 'A team splits the reward',
			each: 'Everyone on a team gets the whole reward',
		},
		card: { split: 'Teamwork: split the reward', each: 'Teamwork: everyone gets it all' },
		means: {
			split: 'Everyone on the team can add others, and say that it is done.',
			each: 'Everyone on the team can add others, and each of them gets all of it.',
		},
		uneven: "If it doesn't split evenly",
		rests: {
			up: 'Round up, so everyone gets the same',
			claimant: 'The rest goes to whoever claimed it',
			people: 'The rest goes to people you pick',
			everyone: 'Everyone gets all of the rest',
			nobody: 'Nobody gets the rest',
		},
		restMeans: {
			up: 'For example, 3 people who split 11 get 4 each.',
			claimant: 'For example, 3 people who split 11 get 5, 3, and 3.',
			people: "It passes over anyone who didn't help. If none of them did, it goes to whoever claimed it.",
			everyone: 'For example, 3 people who split 11 get 5 each.',
			nobody: 'For example, 3 people who split 11 get 3 each.',
		},
		whoGetsRest: 'Who gets the rest',
		who: 'Who is doing it? Everyone you pick is on the team.',
		whoHelps: 'Who is doing it with you?',
		whoElse: 'Who else is doing it?',
	},

	pin: {
		title: (name: string) => `PIN for ${name}`,
		what: 'A shared device asks for it. Leaders must have one to use a shared device.',
		enter: 'Your PIN',
		new: 'New 4-digit PIN',
		set: 'Set a PIN',
		change: 'Change your PIN',
		replace: 'Change the PIN',
		remove: 'Remove the PIN',
		now: 'Your PIN now',
		yours: 'Your own PIN',
		ownFirst: 'Choose your own PIN first',
		ownFirstWhy: "You'll need it each time you change someone else's.",
		forgot: 'Forgot yours? Ask a leader to change it.',
		forgotLeader: 'Forgot yours? Another leader can change it.',
		forgotAlone: 'Forgot yours? Open chored.app in a private window, and set up your group again with the same Cloudflare account. That removes your PIN.',
	},

	invite: {
		title: (name: string) => `Invite ${name}`,
		what: (name: string) => `Scan this with ${name}'s device, or send the link.`,
		sharedTitle: 'Add a shared device',
		sharedWhat: 'Scan this with the device that everyone will use, or open the link there.',
		code: 'A code to scan',
		copy: 'Copy the link',
		copied: 'Copied',
		share: 'Send the link',
		limits: 'It works once, and only for a day.',
	},

	devices: {
		title: 'Devices',
		count: (count: number) => `${count} connected`,
		everyone: 'Everyone',
		name: (owner: string, about: string) => `${owner}: ${about}`,
		isThis: 'This device',
		seen: (date: Date) => `Last used ${date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}`,
		disconnect: 'Disconnect',
		disconnectTitle: 'Disconnect this device?',
		disconnectMeans: 'It will need a new invite.',
		disconnectThisMeans: 'You are using it now. It will need a new invite.',
		addShared: 'Add a shared device',
	},

	trouble: {
		offline: "Your group didn't answer. Check your connection and try again.",
		key: "This device isn't connected anymore.",
		notAllowed: "You can't do that anymore. Something changed since this page opened.",
		input: "That didn't work. Check what you entered and try again.",
		route: "Your group runs an older version that can't do this. A leader can update it by setting up again.",
		wrongPin: "That's not the PIN.",
		pinWait: (until: Date) => `Too many wrong PINs. Try again at ${until.toLocaleTimeString('en', { timeStyle: 'short' })}, or ask a leader to reset it.`,
		needsPin: 'Leaders need a PIN here. Set one on your own device first.',
		taken: (by: string) => `${by} got that one first.`,
		changed: 'That just changed. This is how it looks now.',
		coins: "There isn't enough for that.",
		soldOut: 'Someone just got the last one.',
		weekLimit: "That's all for this week. It starts over on Sunday.",
		blocked: "This device doesn't let Chored show notifications. Allow them for chored.app in its settings, and try again.",
		noPush: "This browser couldn't turn notifications on. Check your connection and try again, or use another browser.",
		notInstalled: 'First put Chored on your home screen, and open it from there. An iPhone or iPad only allows notifications that way.',
		lastLeader: 'A group needs at least one leader. Make someone else a leader first.',
	},
};
