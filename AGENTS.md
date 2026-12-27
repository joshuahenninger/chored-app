# Chored: agent guide

`SPEC.md` says what the app does, why, and what to build next. `README.md` has the commands.

- `src/` is the page. It is a static site.
  - `setup.ts` decides which screen to show, and carries a setup or an invite through. `cloudflare.ts` signs in to Cloudflare. `group.ts` talks to the group's Worker, and `invite.ts` makes and reads invite links.
  - `live.ts` keeps the page up to date while it is open.
  - `App.tsx` has the screens before someone is in a group, and `GroupPage.tsx` has the ones after. `Board.tsx` is the home screen, `StorePage.tsx` has the store and a person's tickets, `HistoryPage.tsx` shows leaders what happened, `Fun.tsx` has the celebration and the other extras, and `ManagePage.tsx` is the leaders' **Group** tab. That tab is a list of `Row.tsx`, and each row opens a screen of its own. `PersonScreen.tsx` is the one for a person, and `PinSheet.tsx` changes a PIN, there and for people themselves. `Teamwork.tsx` has what a team needs: how it is paid, who is on it, and who gets what. The device's own Back closes a screen, so open one with `go` in `usePlace`.
  - `Frame.tsx` is the header and footer around every screen that has no tabs. `Buddies.tsx` draws the two coin characters, and the blank coin that the money in `Coins.tsx` is stamped on. `Logo.tsx` draws the name, with those two in it. The icons in `public/` and the files in `docs/logo/` show the same drawings, so change them together. `Symbol.tsx` draws the line icons.
  - `styles.css` starts with the colors. Blue is for anything someone can use, yellow is for coins, and red is only for treats. Every color has a dark version.
  - Ask before something that is hard to take back with `Question` in `forms.tsx`, or with `AskFirst` when a button is all that leads to it. Never use `confirm`, `alert`, or a `datalist`, because the browser draws those in its own font.
  - `installed.ts` works out how this browser can put Chored on a home screen, and `HomeScreen.tsx` shows it.
  - `notify.ts` turns notifications on and off for a device, and `NotifySwitch.tsx` shows the switch. `public/sw.js` shows them while the page is closed. It must show something for every message, because an iPhone stops delivering to an app that stays silent.
  - `Face.tsx` shows pictures, and `Picker.tsx` chooses them. A picture is an emoji, or `pic:` and the id of a photo.
  - `text/emoji.ts` has the common emoji, the words that find them, and the search. `text/allEmoji.ts` has every emoji by category. `node tools/emoji.ts` writes it, so never edit it by hand. When a word finds nothing, add it to a common emoji. `text/en.ts` has every other word the screens show, except the few in `shared/words.ts` that notifications use too. Never put text in a screen.
- `group/` is the Worker that each group runs in its leader's account. It enforces every rule, so check the person there and never only in the page.
  - `group.ts` has the rules. Each entry in `ROUTES` says who may use it. `tasks.ts` has the board, `store.ts` has the items and tickets, `coins.ts` has the coins, `fun.ts` has the extras, `pictures.ts` has the photos, `records.ts` has the people and devices, and `input.ts` checks what a request sent.
  - `schedule.ts` works out when a repeating task is next, and `templates.ts` adds it to the board. `tables.ts` adds columns to a table that a group already has.
  - `history.ts` records everything that happens. Record every new kind of change there, with names and amounts as they are at that moment. Never edit an entry or rename a kind, because later features read the old ones. When everyone on a team should hear about something, add an entry for each of them. `SHOWN` picks what leaders see, and every kind needs a line there.
  - `notifier.ts` decides who hears about what and has the words. It listens to `history.ts`, so a new kind of change buzzes nobody until it has a case there. `push.ts` encrypts and signs. Send only from the group's alarm, because the free plan gives each request little processor time.
  - `export.ts` makes the file for **Download everything**. Add every new table to it, or leave the table out on purpose. Never put a PIN, a secret, or an invite in it.
  - Every change shows the whole group again to every open page, and the free plan limits how many rows are read a day. Never read all of a table that keeps growing. Keep a total or a short list as things happen.
  - Hash first, and then check and save without an `await` between them. That is what keeps two requests at once from both winning.
- `installer/` is the Worker that puts it there. Cloudflare's API refuses calls from web pages, so the page can't do it alone. Never store or log the token it is given.
- `tools/publishInstaller.ts` puts the installer in Chored's Cloudflare account. GitHub Actions runs it before it publishes the page. Keep that order, or leaders are offered an update that changes nothing.
- `shared/` is what they send each other. `team.ts` works out what each person on a team gets. The page shows it and the group pays it, so never work it out anywhere else.
- `test/fakeCloudflare.ts` runs the real installer and the real group Worker in Cloudflare's local runtime. `test/pushService.ts` stands in for the push services, and opens every message the way a browser does.

Groups update only when their leader sets up again. The page must keep working with the group Workers that are already out there. Raise `ABILITY` in `shared/api.ts` with every change to the group Worker, and leaders are offered an update. Raise `NEEDED` in `src/setup.ts` only when the page can't work with an older group, because that locks everyone out until a leader updates. Add a new column with `addColumns`, for the groups that already have the table.

The privacy page in `text/en.ts` makes promises. When you change what is stored, who can see it, or what the page contacts, check that they are still true.

This repo may become public. Never commit a key, an email address, or a real group's address.
