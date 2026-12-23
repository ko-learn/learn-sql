// Lints lesson files for the learn-* sites: structure, word count, register, links, and leftover Indonesian.
// Usage: node lint-lesson.mjs <repoDir> [file.mdx ...]   (files relative to repoDir or absolute)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve, isAbsolute } from 'node:path';

const repo = resolve(process.argv[2] ?? '.');
const docs = join(repo, 'src', 'content', 'docs');
let files = process.argv.slice(3).map((f) => (isAbsolute(f) ? f : join(repo, f)));
if (!files.length) {
	const walk = (d) => readdirSync(d).sort().forEach((n) => { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : p.endsWith('.mdx') && files.push(p); });
	walk(docs);
}

// Words that give away untranslated Indonesian. None of them is an English word.
const INDONESIAN = ['yang', 'dan', 'untuk', 'dengan', 'nggak', 'tidak', 'adalah', 'kamu', 'kalau', 'supaya', 'karena', 'sudah', 'belum', 'juga', 'bisa', 'akan', 'dari', 'pada', 'dalam', 'ini', 'itu', 'atau', 'tapi', 'cuma', 'jadi', 'saja', 'aja', 'udah', 'bikin', 'pakai', 'biar', 'kayak', 'sebuah', 'setiap', 'semua', 'seperti', 'bagian', 'langkah', 'contoh', 'bab', 'ringkasan', 'siapkan', 'hasil', 'berikut', 'kita', 'saya', 'mereka', 'kami', 'tentang', 'sebelum', 'sesudah', 'lagi', 'masih', 'harus', 'perlu', 'boleh', 'mau', 'lebih', 'paling', 'sangat', 'banyak', 'sedikit', 'baru', 'lama', 'cara', 'bukan', 'ada', 'apa', 'siapa', 'mana', 'bagaimana', 'kenapa', 'ketika', 'saat', 'waktu', 'hanya', 'sekarang', 'nanti', 'tadi', 'lalu', 'kemudian', 'sehingga', 'maka', 'oleh', 'agar', 'bahwa', 'yaitu', 'ialah', 'misalnya'];
const BANNED_STYLE = ['delve', 'leverage', 'utilize', 'seamless', 'robust', 'tapestry', 'game-changer', 'crucial', 'vital', 'pivotal', 'landscape', 'navigate', 'underscore', 'testament', 'moreover', 'furthermore', 'consequently', 'commence', 'remediate', 'demonstrate', 'in conclusion', "let's dive", 'dive into', 'it is important to note', "today's digital age", 'unlock the power'];
const COMPONENTS = ['Aside', 'Card', 'CardGrid', 'LinkCard', 'Steps', 'Tabs', 'TabItem', 'FileTree', 'Badge', 'Icon'];

function stripCode(src) {
	return src.replace(/^```[\s\S]*?^```[ \t]*$/gm, '');
}
function proseOf(body) {
	return stripCode(body)
		.split('\n')
		.filter((l) => !/^import\s/.test(l))
		.join('\n')
		.replace(/<[^>]+>/g, ' ')
		.replace(/`[^`\n]*`/g, (m) => m.replace(/[^\s]+/g, 'x')) // inline code counts as words but is not linted
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}
function wordCount(text) {
	return text.replace(/^#+\s.*$/gm, (h) => h.replace(/^#+/, '')).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
const wordRe = (w) => new RegExp(`(^|[^\\p{L}])${w.replace(/ /g, '\\s+')}(?=$|[^\\p{L}])`, 'iu');

let errors = 0;
for (const file of files) {
	const rel = relative(docs, file).replace(/\\/g, '/');
	const src = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
	const issues = [], warns = [];
	const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
	const isIndex = rel === 'index.mdx';
	if (!fm) issues.push('missing frontmatter');
	const front = fm ? fm[1] : '';
	const body = fm ? src.slice(fm[0].length) : src;
	if (!/^title:\s*\S/m.test(front)) issues.push('frontmatter: missing title');
	if (!/^description:\s*\S/m.test(front)) issues.push('frontmatter: missing description');
	if (!isIndex && !/^\s+order:\s*\d+/m.test(front)) issues.push('frontmatter: missing sidebar.order');

	const prose = proseOf(body);
	const words = wordCount(prose);
	if (!isIndex && (words < 300 || words > 1500)) issues.push(`prose has ${words} words (needs 300-1500)`);

	if (!isIndex) {
		const m = body.match(/^## Summary\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m);
		if (!m) issues.push('missing "## Summary"');
		else {
			const n = wordCount(m[1].replace(/`[^`\n]*`/g, 'x'));
			if (n < 30) issues.push(`Summary has ${n} words (needs 30 or more)`);
		}
	}

	// Lint prose text (frontmatter included) with inline code removed entirely.
	const lintText = (front + '\n' + stripCode(body)).replace(/`[^`\n]*`/g, ' ').replace(/^import\s.*$/gm, '').replace(/\]\([^)]*\)/g, ']').replace(/(href|link)="[^"]*"/g, '');
	lintText.split('\n').forEach((line) => {
		if (/[—–]/.test(line)) issues.push(`dash (—/–) in prose: "${line.trim().slice(0, 80)}"`);
		for (const w of INDONESIAN) if (wordRe(w).test(line)) issues.push(`Indonesian word "${w}": "${line.trim().slice(0, 90)}"`);
		for (const w of BANNED_STYLE) if (wordRe(w).test(line)) issues.push(`style: avoid "${w}": "${line.trim().slice(0, 90)}"`);
	});
	// Code blocks: comments, strings and output must be English as well.
	for (const block of body.matchAll(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/gm)) {
		for (const line of block[1].split('\n')) {
			for (const w of INDONESIAN) if (wordRe(w).test(line)) { issues.push(`Indonesian word "${w}" in code: "${line.trim().slice(0, 90)}"`); break; }
		}
	}
	const bolds = (lintText.match(/\*\*[^*\n]+\*\*/g) || []).length;
	if (bolds > 4) warns.push(`${bolds} bold spans; bold is only for newly defined terms`);

	for (const c of COMPONENTS) {
		if (new RegExp(`<${c}[\\s>/]`).test(body) && !new RegExp(`import\\s*\\{[^}]*\\b${c}\\b[^}]*\\}\\s*from\\s*'@astrojs/starlight/components'`).test(body)) issues.push(`<${c}> used without import`);
	}

	// Links: relative to the page URL, and the target page must exist.
	const pageUrl = isIndex ? '/' : '/' + rel.replace(/(index)?\.mdx$/, '').replace(/\/?$/, '/');
	const linkText = stripCode(body).replace(/`[^`\n]*`/g, ' ');
	const targets = [...linkText.matchAll(/\]\(([^)\s]+)\)/g), ...linkText.matchAll(/(?:href|link)[=:]\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
	for (const t of targets) {
		if (/^(https?:|mailto:|#)/.test(t)) {
			if (/^https?:/.test(t)) warns.push(`external link ${t} (the sites do not link to other tutorials)`);
			continue;
		}
		if (t.startsWith('/')) { issues.push(`absolute internal link ${t} (use a path relative to the page)`); continue; }
		if (/\.(svg|png|jpe?g|webp)(#.*)?$/.test(t)) { if (!existsSync(resolve(file, '..', t.split('#')[0]))) issues.push(`image not found: ${t}`); continue; }
		const url = new URL(t, 'http://x' + pageUrl).pathname;
		const slug = url.replace(/^\//, '').replace(/\/$/, '').split('#')[0];
		const exists = slug === '' ? existsSync(join(docs, 'index.mdx')) : existsSync(join(docs, slug + '.mdx')) || existsSync(join(docs, slug, 'index.mdx')) || existsSync(join(repo, 'public', slug));
		if (!exists) issues.push(`link target not found: ${t} -> ${url}`);
		if (!t.endsWith('/') && !t.includes('#') && !existsSync(join(repo, 'public', slug))) warns.push(`link ${t} should end with "/"`);
	}

	const fences = [...body.matchAll(/^```(\w*)/gm)].filter((_, i) => i % 2 === 0);
	if (fences.some((f) => f[1] === '')) warns.push('a code fence has no language');

	errors += issues.length;
	const status = issues.length ? 'FAIL' : 'ok  ';
	console.log(`${status} ${rel}  words=${words}${isIndex ? ' (index)' : ''}`);
	for (const s of issues) console.log(`     error: ${s}`);
	for (const s of warns) console.log(`     warn:  ${s}`);
}
console.log(`\n${files.length} files, ${errors} errors`);
process.exit(errors ? 1 : 0);
