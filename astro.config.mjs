// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { readFileSync } from 'node:fs';

const section = (label, directory) => ({ label, items: [{ autogenerate: { directory } }] });

export default defineConfig({
	// GitHub Actions sets the owner; locally it falls back to a placeholder.
	site: `https://${(process.env.GITHUB_REPOSITORY_OWNER ?? 'username').toLowerCase()}.github.io`,
	// Must match the repository name (project page: <owner>.github.io/learn-sql).
	base: '/learn-sql',
	integrations: [
		starlight({
			title: 'Learn SQL',
			description: 'Learn SQL from scratch with SQLite: queries, relations, aggregation, indexes, and transactions.',
			defaultLocale: 'root',
			locales: { root: { label: 'English', lang: 'en' } },
			lastUpdated: false,
			editLink: { baseUrl: 'https://github.com/ko-learn/learn-sql/edit/main/' },
			customCss: ['./src/styles/fonts.css', './src/styles/custom.css'],
			components: { Footer: './src/components/Footer.astro', ThemeSelect: './src/components/ThemeSelect.astro' },
				head: [{ tag: 'meta', attrs: { name: 'theme-color', content: 'hsl(203 70% 48%)' } }, { tag: 'meta', attrs: { property: 'og:image', content: 'https://ko-learn.github.io/learn-sql/og.png' } }, { tag: 'meta', attrs: { name: 'twitter:image', content: 'https://ko-learn.github.io/learn-sql/og.png' } }, { tag: 'script', content: "(function(){try{var f=localStorage.getItem('reading-font');if(f==='inter'||f==='plex'||f==='serif')document.documentElement.dataset.font=f;}catch(e){}})();" }, { tag: 'script', content: readFileSync(new URL('./src/progress.js', import.meta.url), 'utf8') }],
			sidebar: [
				section('Getting started', 'getting-started'),
				section('Queries', 'query'),
				section('Changing data', 'data'),
				section('Relations', 'relations'),
				section('Aggregation', 'aggregation'),
				section('Advanced', 'advanced'),
				section('Practice', 'practical'),
			],
		}),
	],
});
