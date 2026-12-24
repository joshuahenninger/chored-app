# Chored: agent guide

`SPEC.md` says what the app does, why, and what to build next. `README.md` has the commands.

- `src/` is the page. It is a static site.
  - `setup.ts` decides which screen to show, and carries a setup or an invite through. `cloudflare.ts` signs in to Cloudflare. `group.ts` talks to the group's Worker, and `invite.ts` makes and reads invite links.
  - `live.ts` keeps the page up to date while it is open.
  - `App.tsx` has the screens before someone is in a group, and `GroupPage.tsx` has the ones after. `Board.tsx` is the home screen, `HistoryPage.tsx` has what was finished, and `ManagePage.tsx` is the leaders' **Group** tab.
  - `text/en.ts` has every word the screens show. Never put text in a screen.
- `group/` is the Worker that each group runs in its leader's account. It enforces every rule, so check the person there and never only in the page.
  - `group.ts` has the rules. Each entry in `ROUTES` says who may use it. `tasks.ts` has the board and the coins, `records.ts` has the people and devices, and `input.ts` checks what a request sent.
  - `schedule.ts` works out when a repeating task is next, and `templates.ts` adds it to the board. `tables.ts` adds columns to a table that a group already has.
  - `history.ts` records everything that happens. Record every new kind of change there, with names and amounts as they are at that moment. Never edit an entry or rename a kind, because later features read the old ones.
  - Hash first, and then check and save without an `await` between them. That is what keeps two requests at once from both winning.
- `installer/` is the Worker that puts it there. Cloudflare's API refuses calls from web pages, so the page can't do it alone. Never store or log the token it is given.
- `shared/` is what they send each other.
- `test/fakeCloudflare.ts` runs the real installer and the real group Worker in Cloudflare's local runtime.

Groups update only when their leader sets up again. The page must keep working with the group Workers that are already out there. When it can't, raise `ABILITY` in `shared/api.ts`, and the page asks for an update. Add a new column with `addColumns`, for the groups that already have the table.

This repo may become public. Never commit a key, an email address, or a real group's address.
