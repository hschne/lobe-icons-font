# Contributing

Run `mise install && mise run check` to build the font and generate site assets.

`Release icons` checks npm daily and publishes the font and Pages site when the
SVG package changes. Existing glyph slots stay reserved in `codepoints.json`.

`Release health` emails after repeated failures and after the next release ships.
Set `RELEASE_ALERT_FROM` to a verified Resend sender. The key and recipient go in
the `RESEND_API_KEY` and `RELEASE_ALERT_TO` Actions secrets.
