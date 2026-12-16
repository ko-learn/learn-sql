# Learn SQL

A website for learning SQL in Indonesian, using SQLite. Each chapter provides a concise explanation, queries against a small store dataset (`public/shop.sql`) together with their expected results, and a summary.

Built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build). The site is published at https://ko-learn.github.io/learn-sql/.

## Running locally

```bash
npm install
npm run dev             # http://localhost:4321/learn-sql/
npm run build           # output in dist/
npm run preview
npm run check:examples  # runs the examples in the lessons and compares their output
```

`check:examples` requires Node.js 22.13 or later, because it runs the queries with the built-in `node:sqlite` module.

## Content structure

The lessons are located in `src/content/docs/`, with one folder per section:

| Folder | Topics |
|---|---|
| `getting-started/` | Introduction to SQL, Setup, Your First Table |
| `query/` | SELECT and WHERE, Sorting and Limiting, Functions and Expressions, NULL, CASE WHEN |
| `data/` | INSERT, UPDATE, DELETE, Constraints |
| `relations/` | Designing Tables, JOIN, Views |
| `aggregation/` | GROUP BY, Subqueries and CTEs |
| `advanced/` | Window Functions, Indexes and Performance, Transactions |
| `practical/` | SQL in Application Code, Migrations |

The order of chapters in the sidebar is controlled by `sidebar.order` in each file's frontmatter.

## Deploying to GitHub Pages

1. Push this repository to GitHub under the name **`learn-sql`**. The name must match `base` in `astro.config.mjs`.
2. In the repository settings, go to **Settings â†’ Pages â†’ Build and deployment** and set **Source** to **GitHub Actions**.
3. Every push to the `main` branch runs `.github/workflows/deploy.yml`, and the site is published at `https://<owner>.github.io/learn-sql/`.

If the repository is renamed, update `base` in `astro.config.mjs` accordingly.
