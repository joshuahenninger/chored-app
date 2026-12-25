# Chored

Chored is a web app that makes doing tasks fun. People in a group claim tasks from a shared board, earn a made-up currency, and spend it in a store that their leaders stock.

Each group's data lives in its leader's own free Cloudflare account. The people who make Chored can't see it.

Chored is not ready to use yet. Setting up a group, inviting people, connecting devices, doing tasks for coins, repeating tasks, the store, the extras that make it fun, updates, and downloading everything work. It still has to go live. [SPEC.md](SPEC.md) says what version 1 does and the order it was built in.

## Work on Chored

You need Node 22.19 or later. The browser test also needs Chrome.

```sh
npm install
npm test              # types, and the installer against a stand-in for Cloudflare
npm run test:browser  # drives the built page in Chrome
```

`npm run dev` serves the page at `http://localhost:8788` and runs the installer beside it. Setting up a group there installs a real Worker, so use a Cloudflare account that you made for testing. It needs an OAuth client in that account:

1. Create a client with the token authentication method `none`, with the `workers-scripts.write` scope.
2. Set its redirect address to `http://localhost:8788/`, and its allowed origin to `http://localhost:8788`.
3. Put its ID in `.env.development.local` as `VITE_CLIENT_ID=...`.

## Publish Chored

The live site is `https://chored.app`. `.env.production` has the ID of its OAuth client and the address of its installer, which are both public.

1. If anything in `group/`, `installer/`, or `shared/` changed, publish the installer first: `node tools/publishInstaller.ts <file with an API token>`. The token needs **Workers Scripts Edit** and **Account Settings Read** in Chored's own Cloudflare account. New groups and updates get the group Worker that is inside the installer.
2. Push to `main`. GitHub Actions runs the tests and publishes the page to the same Cloudflare account, as the Worker in `wrangler.jsonc`. It uses the repo's secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. That token needs the same two permissions, plus **Workers Routes Edit** and **Zone Read** for `chored.app`.

The DNS for `chored.app` is in that account too. A redirect rule there sends `www.chored.app` to `chored.app`.
