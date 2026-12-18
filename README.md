# My Journal — global plugin for Thymer

Adds two commands to the Command Palette (Ctrl/Cmd+P), each opening a view grouped by day, newest day first:

- **My Journal: Log**: the top-level lines of the Journal pages that start with a time, sorted by time within each day.
- **My Journal: On my mind**: every line tagged `#on-my-mind`, on any page. The day is the date on the line or, if there is none, the day of the Journal page.

Click a row (or press Enter on it) to open the source page at that line. The plugin is read-only: it never changes your pages.

## Installation from URL

As a workspace administrator: **Plugins → Add plugin → Install from URL** and paste:

```
https://github.com/han-rucan/thymer-plugin-my-journal
```

## Manual installation

1. In Thymer: Command Palette → **Plugins** → **Add Plugin** → **Create a Plugin** (global plugin).
2. In **Custom Code**, delete the whole template that is already there (`class Plugin … onLoad() { … }`) and paste `plugin.js` in its place. Do not paste it inside `onLoad()`. Then paste `plugin.json` into **Configuration** and choose **Preview → Save**.

## Tests

```bash
node --test
```

They cover the pure logic (parsing and grouping of lines). The views depend on Thymer's SDK: test them in the app.

## License

MIT, see [LICENSE](LICENSE).
