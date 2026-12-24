// Every word the app shows, in English.

export const en = {
	tagline: 'Do things. Earn coins. Spend them on something good.',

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
		lockedOut: 'Someone set up this group again on another device, so this one was signed out. To use this device instead, set it up again here.',
	},

	unreachable: {
		title: "Your group isn't answering",
		what: "Nothing is lost. Its address may need more time, or your connection may be down.",
		again: 'Try again',
	},

	group: {
		title: 'Your group is ready',
		what: "It's running in your own Cloudflare account. Nobody is in it yet.",
		since: (date: Date) => `Set up on ${date.toLocaleDateString('en', { dateStyle: 'long' })}`,
	},
};
