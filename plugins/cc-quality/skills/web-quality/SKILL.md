---
name: web-quality
description: Check the accessibility (axe) and performance (Lighthouse) of a running web frontend and write a report with findings and suggested fixes, without changing the project. Use when the user asks to check accessibility, a11y, WCAG, Lighthouse, page speed or Core Web Vitals of their site or app, or says "kiểm tra a11y", "kiểm tra hiệu năng trang web". Skips and says so when the project has no frontend. Not for adding a feature or fixing one issue (use dev-workflow or dev-bugfix).
---

# Web quality check

Report only. Do not edit source, add dependencies to the project or commit anything. A permanent accessibility test is a separate change that goes through `dev-workflow`.

## Step 1: Is there a frontend?

Read `.claude-stack/project.yaml` (`frontend.framework`) and look for the web app (`apps/web`, `src/` with a framework, an HTML entry). If there is none (API only, library, CLI), say so in one line and **stop**. Write no file.

## Step 2: Find or start the app

Ask for the URL of a running instance (staging or a production build is best; development-mode numbers mislead). If the user wants you to start it, read the profile in `CLAUDE.md` for the command, check the port is free first, and never start a second server on the user's build directory. Do not touch other people's tabs or servers. No reachable URL means stop and say what is needed.

Pick the pages: the home page plus up to four from the main flows (sign-in, the main list, a form). Do not log in with real accounts; use test accounts from the profile, or skip authenticated pages and say so.

## Step 3: Accessibility with axe

Run `@axe-core/playwright` on each page without installing anything into the project: use a temporary directory (the scratchpad), with the project's Playwright or `npx --yes -p playwright -p @axe-core/playwright`. Check at a mobile and a desktop width. Record rule id, impact, count, one selector and the help URL. Automated checks find only part of the problems; say that, and name manual checks worth doing (keyboard order, focus visibility, screen reader labels).

## Step 4: Performance with Lighthouse

If Chrome is available, run `npx --yes lighthouse <url> --only-categories=performance,accessibility,best-practices --output=json --chrome-flags="--headless"` per page. Report the scores, LCP, CLS, TBT and the top opportunities. If Chrome is missing, list it under "Not checked". Say whether the run was against a production build.

## Step 5: Report

Write `docs/web-quality-<YYYY-MM-DD>.md` in `ai.lang`: URL, date, tools and versions, a table per page, findings High / Medium / Low with a suggested fix each, and "Not checked". Offer to turn findings into tasks (`backlog`, `dev-bugfix`) and stop.

## Wrap up

End with the "Next step" block defined in the `cc` plugin's `next/references/transitions.md` if that plugin is available; otherwise one line naming the next step.
