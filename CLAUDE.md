# learn-sql

An Indonesian-language website for learning SQL, built with Astro and Starlight as a portfolio project and deployed to GitHub Pages.

@AGENTS.md

## Language policy

- Repository documentation (README.md, CLAUDE.md, AGENTS.md) and commit messages are written in formal English.
- The lesson content in `src/content/docs/**/*.mdx` is written in Indonesian. Do not translate it.

## Content: original writing

- The topics follow a standard introductory curriculum, but every explanation, scenario, and code example must be original. Other websites may be consulted only to determine topic coverage; all prose and code must be written from scratch.
- The site does not cite sources, give credit, or link to other tutorials. This is a decision by the project owner. Links to official documentation or download pages are acceptable when a reader needs them. If a lesson could only be written by adapting existing material, consult the project owner first.
- The tone is casual and addresses the reader as "kamu". Technical terms remain in English. Lessons are concise: approximately 300–600 words per chapter, excluding code.
- The casual register is moderate, comparable to a friendly technical blog. Light colloquial words are acceptable (nggak, udah, aja, cuma, pakai, bikin, kayak, biar, buat). Verbs keep their standard forms (mengecek, menyalin, menjalankan) rather than colloquial ng-/ny- prefixes or the -in suffix (ngecek, nyalin, jalanin). Use "saat" or "waktu" rather than "pas". Avoid the particles sih, deh, dong, tuh, and lho, as well as em dashes, en dashes, and decorative bold.

## Chapters

- Each chapter is a single `.mdx` file in `src/content/docs/<section>/`. Each section folder automatically becomes a sidebar group (see `astro.config.mjs`). The order of chapters within a group is set by `sidebar.order` in the frontmatter.
- Chapter structure: an opening of one or two sentences, followed by one `##` heading per concept containing a short explanation, a runnable code block, and a ```text block with its exact output. Common pitfalls go in an `<Aside>`. Each chapter ends with `## Ringkasan`, a summary of three to five points.
- Where it helps, a chapter includes one `<Aside type="tip" title="Kalau dikerjakan AI agent">` with concrete checks a reader should perform when an AI coding agent does this kind of work for them. Every check must be specific, such as a command to run or a line to inspect.

## Checking the examples

`npm run check:examples` runs the examples in every chapter and compares each result with the ```text block that follows it. Run it after adding or changing an example, until it reports `fail=0`. Pass file or folder paths to check selected chapters. Add `--show` to print the output of every runnable block, or `--update` to write the actual output into the ```text blocks; review every change that `--update` prints.

Block conventions:

- ```bash without a title: runs in Bash. Files, the current directory, and anything stored on disk (such as git history) persist from one block to the next within a chapter. Shell variables do not.
- ```sql without a title: runs against an in-memory SQLite database that lives for the whole chapter. ```sql title="error" must fail, and its ```text block holds `Error: <message>`.
- ```js without a title: a complete Node.js program (ES module), run with `node` from the current directory.
- ```<lang> title="<file>": a file written into the sandbox before later blocks run. A title is treated as a file when it starts with `/` or `~/`, or when its last segment contains a dot (`server.js`, `.gitignore`, `/etc/nginx/conf.d/toko.conf`). Files named `server.js` or `*-server.js` are also started in the background; their first line of output can be compared with a following ```text block.
- ```<lang> title="<label>": any other title, such as `title="Ubuntu"` or `title="Docker"`, is displayed but never run. Labels must not contain a dot or a slash.
- A ```text block directly after a runnable block holds its expected output. If the real output cannot be reproduced by the checker (download progress, random values), put a sentence between the two blocks; the comparison is then skipped. Use this only when necessary.

Sandbox details:

- Each chapter runs in a fresh sandbox, so a chapter must create everything it needs; a setup block at the start of a chapter is fine.
- The shell starts in `/home/kamu`. Absolute paths under `/etc`, `/var`, `/srv`, `/opt`, `/run`, and `/home/kamu` are mapped into the sandbox and mapped back in the output.
- SQL blocks run in an in-memory SQLite database that lives for the whole chapter. Results are formatted like `.mode table` in the sqlite3 shell, with `NULL` shown as `NULL`; a statement that returns no rows prints nothing.
- Dot-commands are ignored, except `.read <file>`, which loads a file from the current directory or from `public/`. The dataset `public/toko.sql` is copied into the home folder of every chapter, so a chapter that needs the store data starts with `.read toko.sql`.
- Errors are printed as `Error: <message>`. Foreign key enforcement is off unless a chapter runs `PRAGMA foreign_keys = ON;`, as in the sqlite3 shell.
- `public/toko.sql` is shared by every chapter. Do not change it without checking every chapter again.

## Appearance

- The site uses the default Starlight theme. Do not add custom CSS, custom fonts, or Expressive Code theme overrides unless the project owner requests them.

## Links and deployment

- The site is served under `base: '/learn-sql'`. Internal links in the content must be relative to the current page URL so that they work with the base path: from `index.mdx`, use `mulai/pengenalan/`; from a chapter page, use `../../query/<chapter>/`. Absolute links such as `/mulai/...` return 404 on GitHub Pages.
- The GitHub repository must be named `learn-sql` to match `base`. If the repository is renamed, `base` must be updated accordingly.
- Every push to `main` triggers an automatic deployment through `.github/workflows/deploy.yml`.
