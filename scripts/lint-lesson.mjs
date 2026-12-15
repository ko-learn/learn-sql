// Lints lesson files for the learn-* sites: structure, word count, register and links.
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

const FORBIDDEN = ['tidak', 'adalah', 'merupakan', 'tersebut', 'apabila', 'namun', 'sedangkan', 'pas', 'sih', 'deh', 'dong', 'tuh', 'lho', 'gw', 'gue', 'lu', 'lo', 'coy', 'bro', 'yuk', 'banget', 'gimana', 'kenapa sih',
	'ngecek', 'ngatur', 'ngubah', 'nyalin', 'nyimpen', 'nyimpan', 'nyari', 'ngasih', 'ngirim', 'ngambil', 'nunggu', 'minjem', 'nyoba', 'ngerti', 'ngomong', 'ngetik', 'ngejalanin', 'ngerjain', 'nulis', 'nambah', 'ngapus', 'ngehapus', 'nyambung', 'ngebaca', 'baca-baca',
	'jalanin', 'balikin', 'pakein', 'bikinin', 'benerin', 'masukin', 'keluarin', 'tambahin', 'hapusin', 'cobain', 'kasih tau', 'ngasih tau', 'dibikinin', 'dijalanin', 'dibalikin', 'dimasukin', 'ditambahin', 'diubahin'];
const PARTICLES = /\b(kan|nah|kok)\b/gi;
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
	if (!isIndex && (words < 300 || words > 600)) issues.push(`prose has ${words} words (needs 300-600)`);

	if (!isIndex) {
		const m = body.match(/^## Ringkasan\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m);
		if (!m) issues.push('missing "## Ringkasan"');
		else {
			const bullets = m[1].split('\n').filter((l) => /^- /.test(l)).length;
			if (bullets < 3 || bullets > 5) issues.push(`Ringkasan has ${bullets} bullets (needs 3-5)`);
		}
	}

	// Lint prose text with inline code removed entirely.
	const lintText = stripCode(body).replace(/`[^`\n]*`/g, ' ').replace(/^import\s.*$/gm, '').replace(/\]\([^)]*\)/g, ']').replace(/(href|link)="[^"]*"/g, '');
	const lines = lintText.split('\n');
	lines.forEach((line, i) => {
		if (/[—–]/.test(line)) issues.push(`dash (—/–) in prose: "${line.trim().slice(0, 80)}"`);
		for (const w of FORBIDDEN) {
			const re = new RegExp(`(^|[^\\p{L}])${w.replace(/ /g, '\\s+')}(?=$|[^\\p{L}])`, 'iu');
			if (re.test(line)) issues.push(`forbidden word "${w}": "${line.trim().slice(0, 90)}"`);
		}
	});
	const particles = (lintText.match(PARTICLES) || []).length;
	if (particles > 2) warns.push(`${particles} particles (kan/nah/kok); keep it to 1-2`);
	const bolds = (lintText.match(/\*\*[^*\n]+\*\*/g) || []).length;
	if (bolds > 4) warns.push(`${bolds} bold spans; bold is only for newly defined terms`);

	for (const c of COMPONENTS) {
		if (new RegExp(`<${c}[\\s>/]`).test(body) && !new RegExp(`import\\s*\\{[^}]*\\b${c}\\b[^}]*\\}\\s*from\\s*'@astrojs/starlight/components'`).test(body)) issues.push(`<${c}> used without import`);
	}

	// Links: relative to the page URL, and the target page must exist.
	const pageUrl = isIndex ? '/' : '/' + rel.replace(/(index)?\.mdx$/, '').replace(/\/?$/, '/');
	// Code blocks and inline code are examples, not links of the page.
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
