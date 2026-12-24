# Chored

Chored is a web app that makes doing tasks fun. People in a group claim tasks from a shared board, earn a made-up currency, and spend it in a store that their leaders stock.

Each group's data lives in its leader's own free Cloudflare account. The people who make Chored can't see it.

Chored is not ready to use yet. Setting up a group, inviting people, connecting devices, doing tasks for coins, repeating tasks, the store, and the extras that make it fun work. Updates, downloading everything, and the privacy page are next. [SPEC.md](SPEC.md) says what version 1 will do and the order it is being built in.

## Work on Chored

You need Node 22.18 or later. The browser test also needs Chrome.

```sh
npm install
npm test              # types, and the installer against a stand-in for Cloudflare
npm run test:browser  # drives the built page in Chrome
```

`npm run dev` serves the page at `http://localhost:8788` and runs the installer beside it. Setting up a group there installs a real Worker, so use a Cloudflare account that you made for testing. It needs an OAuth client in that account:

1. Create a client with the token authentication method `none`, with the `workers-scripts.write` scope.
2. Set its redirect address to `http://localhost:8788/`, and its allowed origin to `http://localhost:8788`.
3. Put its ID in `.env.development.local` as `VITE_CLIENT_ID=...`.

`npm run build` needs `VITE_CLIENT_ID` and `VITE_INSTALLER` for the live site. They go in `.env.production`, which waits for the site to have a domain.
