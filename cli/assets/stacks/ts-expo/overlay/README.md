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
