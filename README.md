# monopaque

A private, local-first notebook for thinking.

Write as much or as little as you want, a single line or many pages. Later, connect your thoughts, lay them side by side on a desk, follow an idea back to where it started, and watch your beliefs change over time.

monopaque is a **desktop app** for macOS, Windows and Linux. Your notebook is a folder of plain files on your computer. There is also a web version to try it: https://blazingdrako.github.io/monopaque/

## What it does

- **Write.** Open it and write. Nothing to fill in first. `⌘/Ctrl + Enter` keeps the page. Paste or drop pictures; links stay clickable.
- **Stream.** Everything you've written, newest first, with search and filters (Spark, Thread, Belief, Question, Source).
- **Pages.** Keep editing any page. Select text to *lift* it into its own thought (linked back to where it came from) or take the passage to a desk. Connect pages with labelled links: *supports, contradicts, grew from, led to, answers…*
- **Beliefs.** Record how sure you are, and every time that changes, why.
- **Desk.** A table for thinking. Gather pages and passages from anywhere, drag them around, draw connections, group and fold them (Full / Short / Gist), and *follow a thread* outward one step at a time. Open any card's original page with the passage highlighted and its links in the margin.
- **Map.** Your whole notebook as a constellation.
- **Make it yours.** Moss, Ink and Plum palettes in light and dark; blank, lined or dotted paper; Book, Clean or Typewriter fonts; page width; text size; creamy typing sounds.

## Private by design

There is no account, no server, no analytics and no tracking. Fonts and sounds ship with the app, so it never needs the internet.

**In the desktop app**, your notebook is a normal folder, `Documents/monopaque notebook`:

```
pages/        one Markdown file per page (a short header holds its kind, dates and belief history)
links.json    the connections between pages
desks/        one file per desk
attachments/  pictures you added
```

You can open the pages in any text editor, back the folder up with Time Machine, or keep it in iCloud Drive. If monopaque ever disappears, your writing doesn't. *Erase everything* moves the files into a hidden `.erased` folder rather than deleting them.

**In the web version**, everything is stored in your browser's IndexedDB on your own device. Because it lives in one browser, use *Settings → Export a backup* now and then. A backup can be restored into the desktop app.

## Build it yourself

The interface is plain HTML, CSS and JavaScript with no build step, in `web/`. The desktop app wraps it with [Tauri](https://tauri.app), which needs [Rust](https://rustup.rs).

```bash
git clone https://github.com/BlazingDrako/monopaque.git
cd monopaque
cargo install tauri-cli --version "^2" --locked
cargo tauri dev        # run it
cargo tauri build      # make monopaque.app and a .dmg in src-tauri/target/release/bundle
```

To run only the web version: `python3 -m http.server 8000 --directory web`, then open http://localhost:8000.

## Project layout

```
web/                    the interface (also published as the web version)
  index.html            entry point
  js/app.js             shell and routing
  js/store.js           pages, links, desks and pictures in memory
  js/backend.js         where they are saved: files on disk (app) or IndexedDB (web)
  js/settings.js        palettes, fonts and preferences
  js/sound.js           typing sounds
  js/views/             Write, Stream, Page, Desk, Map, Settings
  vendor/               Preact and htm
  fonts/, sounds/       bundled assets (see CREDITS.md)
src-tauri/              the desktop app (Rust): window, notebook folder, file access
design/                 the app icon source (dark by default, light variant, Icon Composer file)
```

## Roadmap

- Optional, fully private AI "librarian": search by meaning, suggest connections. Off by default, and removable entirely.
- Import photographed paper journal pages (with text recognition).
- Quick capture from anywhere with a global shortcut.
- Signed automatic updates from GitHub releases.
- Sync between your own devices without a third-party server.

## License

monopaque is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License v3.0 or later**. See [LICENSE](LICENSE). Third-party work and credits are listed in [CREDITS.md](CREDITS.md).
