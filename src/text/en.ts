// Every word the app shows, in English.

export const en = {
	tagline: 'Do things. Earn coins. Spend them on something good.',

	save: 'Save',
	close: 'Close',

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
	},

	working: {
		signIn: 'Finishing your sign-in…',
		install: 'Installing your group…',
		address: "Waiting for your group's address to work. This can take a few minutes…",
		open: 'Opening your group…',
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
		someoneNew: "I'm not here",
	},

	person: {
		name: 'First name or nickname',
		face: 'Face',
		faceNumber: (number: number) => `Face ${number}`,
		moreFaces: 'More faces',
		leader: 'Leader',
		leaderMeans: 'Can add people, approve tasks, and run the store',
	},

	faces: {
		title: "Who's here?",
		hello: (name: string) => `Hi, ${name}`,
	},

	home: {
		hello: (name: string) => `Hi, ${name}`,
		nothingYet: 'There are no tasks yet.',
		done: "I'm done",
	},

	people: {
		title: 'People',
		add: 'Add a person',
		leader: 'Leader',
		member: 'Member',
		invite: 'Invite',
		edit: 'Edit',
		editTitle: (name: string) => `Edit ${name}`,
		pin: 'PIN',
	},

	pin: {
		title: (name: string) => `PIN for ${name}`,
		what: 'A shared device asks for it. Leaders must have one to use a shared device.',
		enter: 'Your PIN',
		new: 'New 4-digit PIN',
		set: 'Set a PIN',
		change: 'Change your PIN',
		remove: 'Remove the PIN',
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
		everyone: 'Everyone',
		name: (owner: string, about: string) => `${owner}: ${about}`,
		isThis: 'This device',
		seen: (date: Date) => `Last used ${date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}`,
		disconnect: 'Disconnect',
		confirm: (owner: string, about: string) => `Disconnect this device? (${owner}: ${about}) It will need a new invite.`,
		confirmThis: 'Disconnect the device you are using now? It will need a new invite.',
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
		lastLeader: 'A group needs at least one leader. Make someone else a leader first.',
	},
};
