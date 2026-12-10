# __PROJECT_NAME__ (mobile)

Expo (React Native) app. Run the commands from the repository root.

- `pnpm dev` starts the API, the web app and Metro. For the QR code (Expo Go) and the keys `a` (Android emulator), `i` (iOS simulator) and `w` (web), run `pnpm --filter mobile dev` in its own terminal.
- `pnpm test`, `pnpm lint`, `pnpm typecheck` include this app. `pnpm build` bundles it for Android and iOS.

## Address of the API

Copy `.env.example` to `.env` here and set `EXPO_PUBLIC_API_URL`:

| Where the app runs | Value |
|---|---|
| iOS simulator | empty (`http://localhost:3001`) |
| Android emulator | `http://10.0.2.2:3001` |
| Phone with Expo Go | `http://<LAN IP of your computer>:3001` |
| Web (`w`) | empty, and set `CORS_ORIGINS=http://localhost:8081` in the root `.env` |

A phone also needs the API to listen on your network. NestJS does; FastAPI listens on `127.0.0.1` only, so on a network you trust add `--host 0.0.0.0` to the `dev` script in `apps/api/package.json`.

Restart `pnpm dev` after changing it. With the API in Docker Compose the port is published on `127.0.0.1` only, so a phone has to use the API started by `pnpm dev`.

Change `ios.bundleIdentifier` and `android.package` in `app.json` before the first release: a store never lets them change.

## Builds with EAS

`eas.json` has the profiles `development`, `preview` (install files for testers) and `production` (for the stores). Nothing builds or submits on its own.

One-time setup, done by you, with an Expo account (and the Apple Developer and Google Play accounts for the stores):

1. Set `EXPO_PUBLIC_API_URL` of `preview` and `production` in `eas.json`, and your own bundle id in `app.json`.
2. In this directory, run `npx eas-cli@__EAS_CLI_VERSION__ login`, then `npx eas-cli@__EAS_CLI_VERSION__ build --platform all --profile preview`. This first run links the project (`projectId` in `app.json`, commit it) and creates the signing credentials, which a run in CI cannot do. Repeat it with `--profile production`.
3. With `.github/workflows/mobile-release.yml`: on GitHub create the environments `mobile-preview` and `mobile-prod`, limit **both** to your main branch and set required reviewers on `mobile-prod`. Then add the access token from your Expo account as the secret `EXPO_TOKEN` of each environment, never as a repository secret. The token is not limited to one profile, so a branch that can use either environment can start any build.

With that workflow, `gh workflow run mobile-release.yml -f profile=preview` (or `production`, which waits for the reviewer). Submitting to a store is a separate step you run yourself.

The `development` profile needs a development client first: `npx expo install expo-dev-client`.__MOBILE_README_SENTRY__
