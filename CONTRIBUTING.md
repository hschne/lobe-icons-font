# Contributing

Run `mise install && mise run check` to build the font and generate site assets.

`Release icons` checks npm daily and publishes when `@lobehub/icons` has a new
version. The font is built from `@lobehub/icons-static-svg`. Existing glyph slots stay reserved in `codepoints.json`.

`Release health` emails once on the third consecutive failed release run.
Set `RELEASE_ALERT_FROM` to a verified Resend sender. The key and recipient go in
the `RESEND_API_KEY` and `RELEASE_ALERT_TO` Actions secrets.
