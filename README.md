# monopaque

A private, local-first notebook for thinking.

Write as much or as little as you want, a single line or many pages. Later, connect your thoughts, lay them side by side on a desk, follow an idea back to where it started, and watch your beliefs change over time.

**Use it:** https://blazingdrako.github.io/monopaque/

## What it does

- **Write.** Open it and write. Nothing to fill in first. `⌘/Ctrl + Enter` keeps the page. Paste or drop pictures; links stay clickable.
- **Stream.** Everything you've written, newest first, with search and filters (Spark, Thread, Belief, Question, Source).
- **Pages.** Keep editing any page. Select text to *lift* it into its own thought (linked back to where it came from) or take the passage to a desk. Connect pages with labelled links: *supports, contradicts, grew from, led to, answers…*
- **Beliefs.** Record how sure you are, and every time that changes, why.
- **Desk.** A table for thinking. Gather pages and passages from anywhere, drag them around, draw connections, group and fold them (Full / Short / Gist), and *follow a thread* outward one step at a time. Open any card's original page with the passage highlighted and its links in the margin.
- **Map.** Your whole notebook as a constellation.
- **Make it yours.** Moss, Ink and Plum palettes in light and dark; blank, lined or dotted paper; Book, Clean or Typewriter fonts; page width; text size; creamy typing sounds.

## Private by design

Everything you write is stored in your browser's IndexedDB on your own device. There is no account, no server, no analytics and no tracking. Fonts and sounds ship with the app, so it makes no third-party requests. It works offline after the first visit, and you can install it as an app from your browser.

Because your notebook lives in one browser on one device, **use Settings → Export a backup** now and then. Restore it anywhere with *Restore a backup*.

## Run it yourself

It is plain HTML, CSS and JavaScript with no build step.

```bash
git clone https://github.com/BlazingDrako/monopaque.git
cd monopaque
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Project layout

```
index.html          entry point
css/                styles and local font faces
js/app.js           shell and routing
js/store.js         IndexedDB storage (pages, links, desks, pictures)
js/settings.js      palettes, fonts and preferences
js/sound.js         typing sounds
js/views/           Write, Stream, Page, Desk, Map, Settings
vendor/             Preact and htm
fonts/, sounds/     bundled assets (see CREDITS.md)
sw.js               offline support
```

## Roadmap

- Optional, fully private AI "librarian": search by meaning, suggest connections. Off by default, and removable entirely.
- Import photographed paper journal pages (with text recognition).
- Sync between your own devices without a third-party server.
- Desktop app.

## License

monopaque is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License v3.0 or later**. See [LICENSE](LICENSE). Third-party work and credits are listed in [CREDITS.md](CREDITS.md).
