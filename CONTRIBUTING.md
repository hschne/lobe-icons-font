# Contributing

## Setup

```bash
mise install
mise run check
```

Without mise:

```bash
npm ci
npm run check
```

Tool versions live in `.node-version`, `.ruby-version`, and `package.json`.

## Updating icons

Dependabot proposes updates to `@lobehub/icons-static-svg`. CI builds the font and
Jekyll site and checks existing codepoints against the base branch. The merge
workflow merges only successful Dependabot SVG update PRs at the checked commit.
It dispatches `Release icons` on `main`; the scheduled run also picks up merges
and retries failed releases. Neither release path resolves a new npm version.

Do not reassign existing codepoints. New icons append. Removed icons keep their
slot in `codepoints.json` but are omitted from the font and cheat sheet. The
release workflow commits new codepoints before publishing, and increments the
font's minor version independently of the SVG package version. A failed release
can retry the same version.

## Release health email

`Release health` checks completed releases and polls hourly. It alerts after an
SVG update PR is at least 24 hours old and failing CI, after a repeated release
failure, or if a merged update hasn't shipped in 48 hours. The workflow records
an incident in a public bot-authored issue. It sends one recovery email when a
new font actually ships and no blocker remains. A green no-op doesn't count.

Configure these repository Actions settings:

- Secret `RESEND_API_KEY`: a Resend sending key.
- Secret `RELEASE_ALERT_TO`: the recipient address.
- Variable `RELEASE_ALERT_FROM`: a sender on a verified Resend domain, for example
  `Release monitor <releases@example.com>`.

Leave built-in Actions emails disabled if you only want these filtered alerts.
This monitor cannot report a GitHub Actions outage while Actions itself is down.

## Generated files

`codepoints.json` is tracked; `dist/lobe-icons.ttf` and the generated site assets
are not. `npm run check` builds the font and site assets and runs the Node tests.
