# Chored spec, version 1

Approved December 24, 2026.

Chored is a web app that makes doing tasks fun. People in a group claim tasks from a shared board and earn a made-up currency, and they spend it in a store that their leaders stock. It starts as a family chores app and should also suit games and work.

Each group owns its data. It lives in the group leader's own free Cloudflare account, and the people who make Chored can't see it.

## Decisions so far

| Decision | Choice |
|---|---|
| App | A static page in Chored's own Cloudflare account, at chored.app |
| Group data and rules | A Worker with its own storage, in the group leader's Cloudflare account |
| Leader setup | Sign in to Cloudflare and approve once. Chored installs the Worker |
| Members | Join from an invite link, with no account |
| Devices | Personal devices, plus shared ones where people tap their face to switch |
| Leaders | A group can have more than one |
| Who enforces the rules | The group's Worker. Only leaders can approve tasks, grant coins, or change the store |
| Getting paid | Each task or template chooses whether a leader checks it first. Checking is the default |
| Teamwork | Each task or template chooses whether a team can do it, and whether they split the reward or each get all of it. Everyone on the team can add people and finish it. One person is the default |
| Missed tasks | A new scheduled task replaces the old one if nobody claimed it. A template can let them add up instead |
| Store | Buying is instant and gives the member a reward ticket to use later. A leader hands over the reward or refunds it |
| Fun | A celebration when coins land, a currency each group names, bonus tasks, a group goal, streaks, and a leaderboard |
| Notifications | Only what is about a person, plus the golden task of the day. Off until someone turns them on, on each device |
| Leaving | **Download everything** saves the group's data as one JSON file |

## The board

The board is the home screen. Everyone in the group sees the same one, and it updates live.

- **Up for grabs** lists unclaimed tasks, with golden ones first. Each shows its name, its reward, and when it's due.
- **Mine** lists what this person claimed, and what they help someone else with.
- **Being done** shows who is working on what.
- A task that is past its due time says **Overdue** until someone does it. It still pays the same.
- The person's face, coins, and streak are at the top, and the group goal is under them. Tapping the face opens what belongs to that person and device: their picture, their PIN, notifications, the sound, the home screen steps, and signing out.

A leader also sees **Needs you**, with tasks to check and tickets to hand over, and **Coming up**, with the next repeating tasks and when they show up. A task that is still on the board isn't in **Coming up** too. The pencil on one changes how it repeats, or stops it.

## Creating a task

1. A leader selects **+**, and types a name. Names used before show as they type, and choosing one fills in the rest.
2. They set the reward. It starts at the last reward used for that name, or the group's usual one.
3. They select **Add**. To make it a repeating task, they set **Repeat** first.

**More options** has a note, a due time, a time limit, who it's for, whether a team can do it, and whether a leader checks it.

Deleting a task asks first, and so does stopping one that repeats.

The group remembers the options of every task it has had, so nobody has to save one to use it again. A template is a task that repeats. It is made with the same form, so there is no separate one to learn.

Members can suggest a task. A leader sets the reward and adds it.

A leader can edit or delete a task until someone claims it.

## Getting paid

1. A member claims a task and selects **Done**.
2. If a leader checks it, the coins show as "on the way" and the task joins the leaders' list.
3. A leader approves it with a tap, or sends it back with a note. The coins arrive on approval.
4. If nobody checks it, the coins arrive at once. A leader's own tasks also pay at once, because they could approve them anyway.

The group's default is in settings. A task or template can change it under **More options**.

## Teamwork

A task is for one person unless a leader sets **Teamwork** under **More options**.

1. Someone claims the task, as usual.
2. They select **Add people** and pick who is doing it with them. Everyone on the team can add more people until it is done. Nobody can add themselves.
3. Anyone on the team selects **Done**, and that finishes it for everyone.
4. Everyone on the team is paid at the same moment.

A leader picks how a team is paid:

- **A team splits the reward.** Everyone gets the same whole number of coins. When that leaves some over, the leader's choice decides who gets the rest.
- **Everyone on a team gets the whole reward.** The more people are added, the more it pays, so a leader should check it.

This is what 3 people get when they split 11 coins, which leaves 2 over:

| The rest | They get |
|---|---|
| Rounds up, so everyone gets the same. This is the default | 4, 4, 4 |
| Goes to the person who claimed it | 5, 3, 3 |
| Goes to people the leader picked, such as the last two | 3, 4, 4 |
| Goes to everyone, all of it | 5, 5, 5 |
| Goes to nobody | 3, 3, 3 |

- Picked people take turns, one coin at a time, in the order that they were added. Anyone who didn't help is passed over. If none of them helped, the rest goes to the person who claimed it.
- A golden task doubles before it is split.
- The group goal counts what everyone got, which can be more or less than the reward.
- One person who does a team task alone gets the whole reward.
- A team task that is for one person waits for that person to claim it. They can add anyone.
- Anyone on a team can leave until the task is done. The others keep it, and it returns to the board when the last one leaves.
- When the person who claimed it leaves, the next person on the team takes their place. That person gets the rest, when that is how the team is paid.
- The person who claimed it can take others off the team. Everyone else can only add people and leave.
- A leader can change who is on a team until it is paid, also after it is done.
- Sending a task back, or running out of time, is for the whole team.

## Scheduled tasks

- A template adds its task every day, on chosen days of every one to four weeks, or on a day of the month. In a shorter month, that is the last day.
- It has the time that the task shows up, and may have a time that it is due the same day.
- The group's Worker adds the task even when nobody has the app open.
- When the next one is due, an unclaimed old one leaves the board and is recorded as missed. Leaders can see what was missed.
- A template can let missed tasks add up instead, for things like "Read 20 minutes."
- A claimed task stays with the person who claimed it.
- Missing a task never costs coins.
- An edit to a template applies the next time its task shows up.

## History

The group records everything that happens, with who did it and when. That covers tasks from being added to being paid or missed, and changes to templates, people, devices, and settings.

An entry keeps the names, the reward, and the task's other details as they were at that moment. Renaming a task or removing a person later never changes it. Entries are never changed or deleted.

Only leaders see **History**. It is where they find out what someone did, such as on a device that was left open, so that they can put it right. It shows these things for everyone, with who, when, how many coins, and which leader was involved:

- Who claimed a task, gave it back, or ran out of time, and when a leader gave a task to someone or put it back on the board.
- Who was added to a team, who left it, and who was taken off it, and by whom.
- Finished and missed tasks. A finished one is listed at the time it was done. A task that a team did has an entry for each person, with their own coins and who they did it with.
- Purchases, used, declined and refunded tickets, and coins that a leader gave or took.
- Tasks, repeating tasks, store items, and group goals that someone suggested, added, changed, or deleted, with what each one paid or cost. A change also shows the old name and amount when those are different.
- Who was added, edited, or removed, who became a leader or stopped being one, and whose PIN was set or removed, but never the PIN.
- Invites, and devices that were connected or disconnected.
- Changes to the settings and the extras.

It leaves out what shows up some other way, such as a finished task that a leader still has to check, or a repeating task that adds its next one.

## Store

1. A member buys an item. The coins leave at once, and a reward ticket goes in their pocket.
2. When they select **Use it**, the ticket joins the leaders' list.
3. A leader selects **Given**, says "not today" so the ticket goes back in the pocket, or refunds the coins.

The store is a shelf under a striped awning, with a big picture of each item. The price is the button that buys it, and it asks first. An item that costs more than someone has shows how close they are instead.

Leaders add the items and set the prices. An item can have a limited stock, a limit on how many each person can buy a week, or both. A week starts on Sunday.

- A ticket keeps the item's name and price from when it was bought, even if a leader changes or deletes the item.
- A refund puts the item back in stock, and it no longer counts toward the week.
- A leader's own ticket needs no one else to hand it over.
- Leaders can give a person coins or take some back, with a reason. Nobody can end up below zero.

## Group tab

Everyone has the **Board** and **Store** tabs. Leaders also have **Group**. The **Group** tab is a short list of the people, and then of what they can set up: repeating tasks, the group goal, devices, extras, and settings. **History** is there too. Each line says how things are now, and opens a screen of its own. A person's screen has everything a leader can do for them: invite a device, give or take coins, set a PIN, edit them, or remove them.

## Pictures

- People, tasks, and store items can each have a picture. It is an emoji or a photo, and a person's emoji sits on a color they pick.
- Everyone can change their own picture and color, on any device. That includes a shared one, because whoever taps a face there can already spend its coins. Leaders can change anyone's, and see in **History** when someone changed their own.
- The picker has common emoji first, and then every emoji by category. It takes any other one that someone types, such as one with a skin tone.
- Each emoji has many words that find it. A search takes words in any order, other forms of a word, and small misspellings.
- A task or an item gets a matching emoji from its name, until someone picks a different one.
- Only leaders can add photos. A member can keep a photo that a leader gave them, or pick an emoji instead. The page crops a photo to a small square before it sends it, which also removes where it was taken.

## Fun

Version 1 has all of these. A leader can turn each extra off.

- **Celebration.** Coins land with an animation and a sound, also for coins that arrived while the page was closed. As many coins fall as the person earned, up to 150. When the group reaches its goal, everyone else sees as many as the goal took. It respects a device's reduced motion setting, and each device can mute it.
- **Currency.** Each group picks a name and an icon. A new group starts with Chored coins.
- **Bonus tasks.** Once a day at most, a random unclaimed task turns golden and pays double, at a random time between 9:00 and 17:00. A leader can also make one golden. It stays golden until it is paid.
- **Group goal.** A leader names a shared reward and an amount. Every coin anyone earns from a task counts toward it from the moment it is set, and nobody's own coins are spent. Coins that a leader gives don't count.
- **Streaks.** A day counts when a person finishes at least one task. It counts for the day that **Done** was selected, for everyone on the team, so a slow check never breaks a streak. One missed day is forgiven, and then the next seven days have to go by before another one is. A task that is sent back stops counting.
- **Leaderboard.** Coins earned from tasks this week, starting over on Sunday. It ranks earnings and not balances, so spending never lowers anyone's place. The top three stand on a podium. People who earned the same share a step, and the next place skips ahead, so two who tie for first are followed by a third. It starts off, because the youngest usually loses at home.

## Notifications

A phone can buzz while Chored is closed. Each device has its own switch behind the person's face, and it starts off. Turning it on sends one right away, so people can see that it works.

| Who | Hears about |
|---|---|
| Leaders | A task to check, a suggested task, and a ticket that someone wants to use |
| The person | Coins they got, a task that was sent back or given to them, the answer to their ticket, a claimed task that is almost due, and a time limit that is almost up |
| Everyone | The group goal is reached, and the day's random task turned golden |

- Nobody hears about what they did themselves, and nobody hears about every new task. A repeating task that is for one person stays quiet too, because it can show up at any hour.
- Someone hears when they are added to a team. Everyone on it hears about their own coins, a task that was sent back, a due time, and a time limit.
- The warnings about a due time and a time limit come when a quarter of the time is left, and at most an hour before the end. The time counts from when the person got the task. When the time limit ends first, only that one comes.
- Nobody is reminded of a task that nobody claimed.
- A golden task that is for one person is news only for that person.
- A shared device can't turn them on, because whoever walks past would read them.
- An iPhone or iPad only allows them for an app on its home screen, so the switch there says to do that first.
- When a device's address stops working, the group stops using it. The device gets a new one the next time someone opens Chored there.

## People and devices

- A personal invite signs one person in on one device. The leader shows it as a code to scan, or sends it as a link.
- A leader can set up a shared device, such as a tablet on the fridge. It shows everyone's faces, and people tap theirs.
- On a shared device, members can have a 4-digit PIN, and leaders must have one. The group's Worker checks PINs. After five wrong guesses in a row a person has to wait a minute, and each wrong guess after that doubles the wait, up to an hour.
- A shared device goes back to the faces after two minutes without a touch, or when the person selects **Sign out**.
- Everyone can sign out, on any device, so that another member or leader can sign in. On a device that isn't their own, that goes right back to the faces.
- Someone can also sign out on their own device, to let others use it for a while. It stays in the group and works like a shared device until they are back, and their PIN makes it theirs again. Signing out asks them to choose a PIN first if they have none. Their notifications still come to it, but whoever borrows it can't change anything about the device.
- People choose their own PIN on their own device. A leader can set or remove anyone's PIN from any device. Members can't choose one on a shared device, because anyone could tap a face that has no PIN and lock its owner out.
- Changing or removing a PIN takes the PIN of whoever does it, so nobody can do it from a device that someone else left open. People enter their current PIN to change their own, and leaders enter their own PIN to change someone else's. A leader without a PIN has to choose one first. Wrong guesses here count together with the ones on the faces screen.
- Someone who forgets their PIN asks a leader to change it. When a group's only leader forgets theirs, setting up again removes it.
- A leader can disconnect a device.
- A leader can remove a person, but not themselves. That disconnects the person's devices, and any task they have goes back to the board unpaid. A task they had with others stays with the others. Their coin entries stay on record.
- A leader can make another person a leader. That takes the leader's own PIN if they have one, because a new leader could change the PIN of whoever left the device open. A group always has at least one.

## Claims

- A member can give a claimed task back at any time. It returns to the board, and nothing is lost.
- A leader can free or reassign a claimed task.
- A task can have a time limit under **More options**. When it runs out, the task returns to the board. There is no limit unless someone sets one.

## Setup

1. A page in Chored explains what Cloudflare is and what its approval screen will ask for.
2. The leader signs in to Cloudflare, or creates a free account, and selects **Authorize**. Chored asks only for **Workers Scripts Write**.
3. An installer that Chored runs puts the Worker in the leader's account. It never stores the leader's permission or sees the leader key, and the page cancels that permission right after the install.
4. The page waits until public DNS has the group's address before it opens it.

The leader key works once. The leader uses it to say who they are, and their device gets its own secret.

Setting up again on the same account keeps the data and makes a new leader key. This is how a leader who lost a device or forgot their PIN gets back in, and it removes the PIN they had. Every other device stays connected, so the leader should disconnect the lost one. An update keeps the PIN, and the device stays connected as it was.

- The permission covers every Worker in the account while it lasts. Someone who already uses Cloudflare should make a separate account for Chored.
- Cloudflare requires a verified domain before anyone outside our own account can approve the app.

## Look

- Chored is a game first. It has chunky buttons that sink when pressed, round letters, and as few words as possible.
- Blue is for anything someone can use, yellow is for coins, and red is only for treats, such as the sticker on a golden task.
- Chored's characters are two coins with faces, a big gold one and a little silver one. They have no arms or legs, and in the app they are always together. They bump into each other when coins land, run along the group goal, hop while something loads, and nap when the board is empty. They never carry news that the words next to them don't.
- The name is the logo. Its C hugs the big coin, and the little coin is the period at the end. The letters are white on blue and on dark, and blue on white and on light colors. The C with its coin is the icon, and it stands in for the name where the name doesn't fit. `docs/logo` has both as files, with versions in one color for printing.
- A coin with a face is a character, and a coin with a symbol is money. Chored's money has a raised C and rim in gold. A group's own coin replaces it in every amount, and never replaces the characters.

## Home screen

- Anyone on their own device can put Chored on its home screen. Where the browser can install it, one button does that. Elsewhere, the page shows the steps.
- An iPhone keeps a home screen app's storage apart from Safari's, so the app starts out not knowing the group. The person copies a link of their own first, and pastes it in the app. That link works once, and only makes another device for the same person.
- The first screen also takes a pasted invite, for anyone whose link opened in the wrong browser.

## Data

The group's Worker keeps everything in one SQLite database, and it makes every change one at a time.

```ts
interface Person { id: string; name: string; face: string; /* a digit that picks the color, and then a picture */ role: 'leader' | 'member'; pin?: string } // the PIN is stored hashed
interface Device { id: string; secret: string; person?: string; signedOut: boolean; acting?: string; about: string; push?: string } // a shared device has no person. While it is shared, or its person is signed out, it remembers who tapped. The secret is stored hashed. `push` is where its notifications go

interface Template { id: string; title: string; icon?: string; reward: number; checked: boolean; teamwork?: Teamwork; schedule: Schedule; missed: 'replace' | 'add' }

interface Happening { id: number; at: number; what: string; by?: string; person?: string; about?: string; amount?: number; details: object } // also keeps the names of both people

type Teamwork =
	| { is: 'each' }
	| { is: 'split'; rest: { is: 'up' } | { is: 'claimant' } | { is: 'people'; people: string[] } | { is: 'everyone' } | { is: 'nobody' } };

interface Task {
	id: string; // for a scheduled task, its template and due time, so it can't be added twice
	title: string;
	icon?: string; // an emoji, or the name of a photo
	reward: number;
	golden: boolean;
	checked: boolean;
	due?: string;
	teamwork?: Teamwork; // without it, only one person can do the task
	helpers?: string[]; // whoever the person in `by` added, in order
	state:
		| { is: 'open' }
		| { is: 'suggested'; by: string } // waiting for a leader to set its reward
		| { is: 'claimed'; by: string; until?: string; sentBack?: string }
		| { is: 'done'; by: string; at: string } // waiting for a leader
		| { is: 'paid'; by: string; at: string }
		| { is: 'missed'; at: string };
}

interface CoinEntry { id: string; person: string; amount: number; at: string; why: 'task' | 'purchase' | 'refund' | 'adjustment'; source?: string /* what it was for, and never the same twice. For a team, the task and the person */ }

interface Item { id: string; title: string; icon?: string; price: number; stock?: number; weekly?: number }

interface Goal { id: string; title: string; icon?: string; amount: number; earned: number; reached?: string; ended?: string }

interface Ticket { id: string; person: string; item: string; title: string; icon?: string; paid: number; state: 'pocket' | 'asked' | 'given' | 'refunded' }
```

- A balance is the sum of a person's coin entries. Entries are never changed or deleted. A correction is a new entry. Each entry also keeps the balance after it, so nothing has to add them all up.
- The reward is copied to the task when it is created, so changing a template never changes work in progress.
- The group has one time zone, which decides when a day starts. It comes from the first leader's device, and leaders can change it.

## Privacy and security

- Chored asks for a first name or nickname and a picture, which can be an emoji. It has no emails or birthdays.
- Photos are optional, and stay in the group's own storage. Each has a long random address that only the group's screens show, and anyone who has that address can open the photo. A person's photo is deleted when it is changed or the person is removed.
- An invite works once and expires after a day. The app then gives the device its own secret, which a leader can cancel.
- The group's Worker checks the person and their role on every request. Hiding a button is never the only protection.
- The page contacts only its own address, the installer, Cloudflare, and the group's Worker. It has no analytics or ads.
- Notifications go through the push service of the company that made the browser, such as Apple, Google, or Mozilla. The group encrypts each one for a single device, so that company sees only that the group sent one, and when. The group makes its own key for this and sends to no other addresses.
- The leader who owns the Cloudflare account can read and change everything in it. PINs are hashed, but there are only 10,000 of them, so that leader could work one out.
- A privacy page says all of this in plain words. It opens without a group, and the bottom of every screen links to it.

## Updates

The page changes when we publish it, but a group's Worker changes only when its leader approves an update.

- When an update is ready, leaders see a notice, and everyone can keep using the group.
- Only when the page needs something that the group's Worker can't do does it ask for the update instead of opening.
- An update takes one approval in Cloudflare. It keeps the data, and the leader's device stays connected as the same person.
- If the leader approves with a different Cloudflare account, the page says so.
- A page that was open during an update reloads itself once, to match.

## Download everything

A leader can save the whole group as one JSON file, from the **Group** tab. It has the settings, people, devices, tasks, repeating tasks, coins, store, tickets, goals, history, and photos. It leaves out PINs, device secrets, invites, and what notifications need. Chored can't load the file back in yet.

## Limits

- Cloudflare's free plan allows 100,000 requests, 5 million rows read, and 100,000 rows written a day for each account. Past any of them, the group gets errors until midnight UTC, not a bill.
- Showing the group reads about 400 rows after a year of five people doing five tasks a day. It must not grow with the number of tasks ever done.
- The free plan may allow each run of a Worker only 10 ms of processor time, and sealing a notification takes about 1 ms. The group sends them when it wakes itself up, eight at a time, so they never slow down or fail what someone tapped.
- An attack on one group's address affects only that group. An attack on the installer stops new setups, and existing groups keep working.
- Updates reach a group only when its leader approves them, so the page must keep working with older Workers for a while.

## What the install test showed

Run on December 23, 2026, against a new Cloudflare account.

| Check | Result |
|---|---|
| First install, after approval | About 6 seconds |
| Update, with one permission | About 1.5 seconds, and all 22 tasks were kept |
| Two browsers racing for 20 tasks | One winner each time, and both boards agreed |
| 20 claims on one task at once | One winner |
| New task on both boards | 72 ms (median) |
| Task scheduled a few seconds ahead | Appeared by itself |
| Adding a task without the leader key | Refused |

A page that opens a new address too early makes the router remember for up to 30 minutes that it doesn't exist. The page now checks Cloudflare's public DNS first. That DNS checks again each time it is asked, so asking early does no harm. On December 25, 2026, a group set up from chored.app in a brand-new account opened at an address that had never existed.

## Not in version 1

- A guide and commands for AI agents
- Photos as proof that a task is done
- Penalties
- Trading coins between members
- More than one group on a device
- App store apps
- Loading a downloaded file into a new group
- Languages other than English. All text goes in one file, so that others can be added.

## Build order

Each step ends with something to check before the next one starts.

1. **Install.** A brand-new Cloudflare account goes from the live page to an empty group, and the address check works.
2. **People and devices.** Invites, a shared device, PINs, and canceling a device work, and a member can't do anything only a leader may do.
3. **Tasks.** Creating, claiming, finishing, checking, and getting paid work on two phones at once.
4. **Templates and schedules.** Tasks appear on time with no app open, including across a daylight saving change.
5. **Store.** Buying, using, handing over, and refunding a ticket work, and nobody can spend coins they don't have.
6. **Fun.** The celebration, bonus tasks, group goal, streaks, and leaderboard work.
7. **Finishing.** This covers updates to a group's Worker, **Download everything**, the privacy page, and the home screen.

## Version 1 is done when

- A parent who has never heard of Cloudflare sets up a group without help.
- A child joins from a link and claims a first task in under a minute.
- A leader adds a repeat task in less than 10 seconds.
- Two people can never claim the same task, and nobody's balance goes below zero from buying.

## Open questions

- Whether the home screen steps and notifications work on a real iPhone. The home screen steps do on an Android phone.
- Whether the approval screen reads well enough with one permission and a page of explanation before it
