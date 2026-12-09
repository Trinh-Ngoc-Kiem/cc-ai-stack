# Checklist for the code review

Walk each item over the code that exists; skip what does not apply.

1. **Access control.** Every route checks who is calling and whether they may touch this record (not only that they are logged in). Look for ids taken from the URL or body without an ownership check, admin routes without a role check, and GraphQL or bulk endpoints that skip the guard.
2. **Authentication and sessions.** Passwords hashed with bcrypt, argon2 or scrypt; JWT secret from the environment, algorithm pinned, expiry set; no secret fallback such as `|| 'secret'`; login and reset endpoints rate limited; cookies `HttpOnly`, `Secure`, `SameSite`.
3. **Injection.** Raw SQL or `$queryRaw` built by string concatenation; shell commands built from input; template or NoSQL operators passed through from the body; `eval`, `new Function`.
4. **Input validation.** Request bodies validated against a schema (DTO, zod); file upload size and type limits; path built from input (`../`); redirect targets taken from input.
5. **Output and browser.** `dangerouslySetInnerHTML`, `v-html`, `innerHTML` with user data; CORS `*` together with credentials; missing security headers (CSP, `X-Content-Type-Options`, HSTS behind TLS).
6. **Secrets and configuration.** Keys in source, tests, Dockerfiles, CI files or `NEXT_PUBLIC_*` variables; debug mode or stack traces returned to clients; default passwords in compose or seed files.
7. **Data exposure.** Responses returning whole entities (password hash, tokens, internal fields); personal data in logs; verbose errors.
8. **Server-side requests.** Fetching a URL supplied by the user without an allowlist (SSRF); webhooks without signature checks.
9. **Dependencies and supply chain.** Unpinned install scripts in CI, `curl | sh`, actions pinned to a branch instead of a version or SHA, lockfile missing.
10. **Infrastructure files.** Containers running as root, database or cache port published to the internet, no healthcheck or restart policy, backups missing.
