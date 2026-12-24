# Chored: agent guide

`SPEC.md` says what the app does, why, and what to build next. `README.md` has the commands.

- `src/` is the page. It is a static site.
  - `setup.ts` decides which screen to show, and carries a setup or an invite through. `cloudflare.ts` signs in to Cloudflare. `group.ts` talks to the group's Worker, and `invite.ts` makes and reads invite links.
  - `App.tsx` has the screens before someone is in a group, and `GroupPage.tsx` has the ones after.
  - `text/en.ts` has every word the screens show. Never put text in a screen.
- `group/` is the Worker that each group runs in its leader's account. It enforces every rule, so check the person there and never only in the page.
  - `group.ts` has the rules. Each entry in `ROUTES` says who may use it. `records.ts` has the tables, and `input.ts` checks what a request sent.
  - Hash first, and then check and save without an `await` between them. That is what keeps two requests at once from both winning.
- `installer/` is the Worker that puts it there. Cloudflare's API refuses calls from web pages, so the page can't do it alone. Never store or log the token it is given.
- `shared/` is what they send each other.
- `test/fakeCloudflare.ts` runs the real installer and the real group Worker in Cloudflare's local runtime.

Groups update only when their leader sets up again. The page must keep working with the group Workers that are already out there.

This repo may become public. Never commit a key, an email address, or a real group's address.
