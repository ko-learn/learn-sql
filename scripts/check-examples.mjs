// Runs the code examples in the lessons and compares each result with the ```text block that follows it.
//
// Usage:
//   npm run check:examples                               check every chapter
//   npm run check:examples -- <file|dir> ...             check selected chapters
//   npm run check:examples -- --show <file>              also print the output of every runnable block
//   npm run check:examples -- --update <file>            write the actual output into the ```text blocks
//
// Conventions:
//   ```bash                    runs in a Bash sandbox; files, the current directory and git history persist within a chapter
//   ```sql                     runs against an in-memory SQLite database that lives for the whole chapter
//   ```sql title="error"       must fail; its ```text block holds "Error: <message>"
//   ```js                      a complete Node.js program (ES module), run with `node`
//   ```<lang> title="<file>"   a file written into the sandbox. A file title starts with / or ~/, or its last
//                              segment contains a dot (server.js, .gitignore, /etc/nginx/conf.d/toko.conf).
//                              server.js and *-server.js files are also started in the background.
//   ```<lang> title="<label>"  any other title (title="Ubuntu", title="Docker") is shown but never run
//   A ```text block right after a runnable block holds its expected output. When the output cannot be
//   reproduced (progress lines, random values), put a sentence between the two blocks to skip the comparison.
//
// Every chapter gets a fresh sandbox. Absolute paths such as /etc/nginx, /var/www and /home/kamu are mapped
// into the sandbox, and the reverse mapping is applied to the output.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, mkdtempSync, statSync, rmSync, existsSync, realpathSync, openSync, closeSync, copyFileSync, utimesSync } from 'node:fs';
import { join, relative, dirname, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const isWin = process.platform === 'win32';
const args = process.argv.slice(2);
const show = args.includes('--show');
const update = args.includes('--update');
const targets = args.filter((a) => !a.startsWith('--'));
const docsRoot = 'src/content/docs';
const sandboxPrefix = `check-examples-${basename(process.cwd()).replace(/[^\w-]/g, '')}-`;

// ---------- lock: one check at a time on this machine (the examples of every learn-* site share fixed ports) ----------
const lockFile = join(tmpdir(), 'learn-check-examples.lock');
let heartbeat = null;
async function acquireLock() {
	const start = Date.now();
	let announced = false;
	for (;;) {
		try {
			closeSync(openSync(lockFile, 'wx'));
			heartbeat = setInterval(() => { try { utimesSync(lockFile, new Date(), new Date()); } catch {} }, 15_000);
			heartbeat.unref();
			return;
		} catch {
			// A lock that has not been touched for a minute belongs to a run that was killed.
			try { if (Date.now() - statSync(lockFile).mtimeMs > 60_000) rmSync(lockFile, { force: true }); } catch {}
			if (!announced) { console.log(`waiting for another check-examples run (lock: ${lockFile})...`); announced = true; }
			if (Date.now() - start > 60 * 60_000) throw new Error(`timed out waiting for ${lockFile}`);
			await sleep(500);
		}
	}
}
const releaseLock = () => { clearInterval(heartbeat); rmSync(lockFile, { force: true }); };

// Called with the lock held: anything still using this repository's sandbox prefix was left by a killed run.
function cleanupStale() {
	if (isWin) {
		spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
			`Get-CimInstance Win32_Process -Filter "Name='nginx.exe' OR Name='node.exe'" | Where-Object { $_.CommandLine -like '*${sandboxPrefix}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
			{ stdio: 'ignore', timeout: 60_000 });
	} else {
		spawnSync('pkill', ['-f', sandboxPrefix], { stdio: 'ignore' });
	}
	const tmp = realpathSync.native(tmpdir());
	for (const n of readdirSync(tmp)) if (n.startsWith(sandboxPrefix)) try { rmSync(join(tmp, n), { recursive: true, force: true }); } catch {}
}

// ---------- tools ----------
function findBash() {
	if (!isWin) return 'bash';
	if (process.env.CHECK_BASH) return process.env.CHECK_BASH;
	const candidates = [];
	const where = spawnSync('where', ['git'], { encoding: 'utf8' });
	for (const line of (where.stdout || '').split(/\r?\n/).filter(Boolean)) {
		candidates.push(join(line.replace(/\\(cmd|mingw64\\bin|bin)\\git\.exe$/i, ''), 'bin', 'bash.exe'));
	}
	candidates.push('C:\\Program Files\\Git\\bin\\bash.exe', join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe'));
	const found = candidates.find((c) => existsSync(c));
	if (!found) throw new Error('Git Bash not found; set CHECK_BASH to the full path of bash.exe');
	return found;
}
function findNginx() {
	if (process.env.NGINX_BIN) return process.env.NGINX_BIN;
	const r = spawnSync(isWin ? 'where' : 'which', ['nginx'], { encoding: 'utf8' });
	const first = (r.stdout || '').split(/\r?\n/).find(Boolean);
	if (first) return first.trim();
	if (isWin && existsSync('C:\\laragon\\bin\\nginx')) {
		for (const d of readdirSync('C:\\laragon\\bin\\nginx').sort().reverse()) {
			const p = join('C:\\laragon\\bin\\nginx', d, 'nginx.exe');
			if (existsSync(p)) return p;
		}
	}
	return null;
}
const mixed = (p) => p.replace(/\\/g, '/');
function pathForms(p) {
	const forms = new Set([p, mixed(p)]);
	const m = mixed(p).match(/^([A-Za-z]):\/(.*)$/);
	if (m) {
		for (const d of [m[1].toLowerCase(), m[1].toUpperCase()]) {
			forms.add(`${d}:/${m[2]}`);
			forms.add(`${d}:\\${m[2].replace(/\//g, '\\')}`);
		}
		forms.add(`/${m[1].toLowerCase()}/${m[2]}`);
	}
	return [...forms];
}

// ---------- fenced blocks ----------
const fence = /^```(\w*)([^\n]*)\n([\s\S]*?)^```[ \t]*$/gm;
function parseBlocks(src) {
	return [...src.matchAll(fence)].map((m) => {
		const meta = m[2].trim();
		const title = (meta.match(/title="([^"]*)"/) || [])[1] ?? null;
		const bodyStart = m.index + 3 + m[1].length + m[2].length + 1;
		return { lang: m[1], meta, title, body: m[3], start: m.index, end: m.index + m[0].length, bodyStart, bodyEnd: bodyStart + m[3].length };
	});
}
function isFileTitle(t) {
	if (t === null || t === 'error' || /\s/.test(t)) return false;
	if (/^(\/|~\/|\.\/)/.test(t)) return true;
	return t.split('/').pop().includes('.');
}
const isServerFile = (t) => /(^|[\/-])server\.m?js$/.test(t);

// ---------- output clean-up ----------
// The lessons target Linux, so Windows error texts from the sandbox are rewritten to their Linux equivalents.
const WIN_ERRORS = [
	[/\(2: The system cannot find the file specified\)/g, '(2: No such file or directory)'],
	[/\(3: The system cannot find the path specified\)/g, '(2: No such file or directory)'],
	[/\(5: Access is denied\)/g, '(13: Permission denied)'],
	[/\(10061: No connection could be made because the target machine actively refused it\)/g, '(111: Connection refused)'],
	[/\(10060: [^)]*\)/g, '(110: Connection timed out)'],
	[/\(10013: [^)]*\)/g, '(98: Address already in use)'],
	// nginx for Windows names the system call CreateFile(); on Linux it is open().
	[/\bCreateFile\(\) "/g, 'open() "'],
];
function expandTabs(line) {
	let out = '';
	for (const ch of line) out += ch === '\t' ? ' '.repeat(8 - (out.length % 8)) : ch;
	return out;
}
function clean(text) {
	// A bare \r returns the cursor to the start of the line, so a terminal shows only the text written last (git's progress lines).
	let t = text.replace(/\r\n/g, '\n').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
		.split('\n').map((l) => (l.includes('\r') ? l.split('\r').filter((p) => p.trim()).pop() ?? '' : l)).join('\n');
	for (const [re, to] of WIN_ERRORS) t = t.replace(re, to);
	return t.split('\n').map((l) => expandTabs(l).replace(/\s+$/, '')).join('\n').replace(/^\n+|\n+$/g, '');
}
function normalize(text) {
	return clean(text)
		.split('\n')
		.map((l) =>
			l
				.replace(/^(Date|Last-Modified|Expires): \w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/i, '$1: <time>')
				.replace(/^ETag: .+$/i, 'ETag: <etag>')
				.replace(/^Connection: (close|keep-alive)$/i, 'Connection: <keep-alive|close>')
				.replace(/\bnginx\/\d+\.\d+\.\d+/g, 'nginx/<version>')
				.replace(/\bcurl\/\d+\.\d+\.\d+(-DEV)?/g, 'curl/<version>')
				.replace(/\bNode\.js v\d+\.\d+\.\d+/g, 'Node.js v<version>')
				.replace(/ after \d+ ms/g, ' after <n> ms')
				.replace(/\[\d{2}\/\w{3}\/\d{4}:\d{2}:\d{2}:\d{2} [+-]\d{4}\]/g, '[<time>]')
				.replace(/"time":"\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})"/g, '"time":"<time>"')
				.replace(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} \[(\w+)\] \d+#\d+: (\*\d+ )?/, '<time> [$1] <pid>: '),
		)
		.join('\n');
}

// ---------- SQL (node:sqlite) ----------
let sqliteModule = null;
async function openDb() {
	sqliteModule ??= await import('node:sqlite');
	return new sqliteModule.DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
}
function splitSql(sql) {
	const text = sql.split('\n').filter((l) => !/^\s*\.\w/.test(l)).join('\n');
	const out = [];
	let cur = '', i = 0;
	while (i < text.length) {
		const c = text[i];
		if (c === "'" || c === '"' || c === '`') {
			const end = text.indexOf(c, i + 1);
			const j = end === -1 ? text.length : end + 1;
			cur += text.slice(i, j); i = j;
			continue;
		}
		if (c === '-' && text[i + 1] === '-') {
			const j = text.indexOf('\n', i);
			const k = j === -1 ? text.length : j;
			cur += text.slice(i, k); i = k; continue;
		}
		if (c === '/' && text[i + 1] === '*') {
			const j = text.indexOf('*/', i + 2);
			const k = j === -1 ? text.length : j + 2;
			cur += text.slice(i, k); i = k; continue;
		}
		cur += c; i++;
		if (c === ';') {
			const stripped = cur.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
			const isTrigger = /^CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(stripped);
			if (!isTrigger || /\bEND\s*;$/i.test(stripped)) {
				if (stripped !== ';') out.push(cur.trim());
				cur = '';
			}
		}
	}
	if (cur.replace(/--[^\n]*/g, '').trim()) out.push(cur.trim());
	return out;
}
function fmtValue(v) {
	if (v === null || v === undefined) return 'NULL';
	if (typeof v === 'bigint') return v.toString();
	if (typeof v === 'number') {
		if (!Number.isFinite(v)) return v > 0 ? 'Inf' : v < 0 ? '-Inf' : 'NaN';
		let s = Number(v.toPrecision(15)).toString();
		if (!/[.eE]/.test(s)) s += '.0';
		return s;
	}
	if (v instanceof Uint8Array) return Buffer.from(v).toString('hex').toUpperCase();
	return String(v);
}
const width = (s) => [...s].length;
// Same layout as `.mode table` in the sqlite3 shell: centred headers, left-aligned values.
function fmtTable(cols, rows) {
	const data = rows.map((r) => cols.map((c) => fmtValue(r[c])));
	const w = cols.map((c, i) => Math.max(width(c), ...data.map((d) => width(d[i]))));
	const line = '+' + w.map((n) => '-'.repeat(n + 2)).join('+') + '+';
	const head = '| ' + cols.map((c, i) => {
		const pad = w[i] - width(c);
		return ' '.repeat(Math.floor(pad / 2)) + c + ' '.repeat(Math.floor((pad + 1) / 2));
	}).join(' | ') + ' |';
	const body = data.map((d) => '| ' + d.map((v, i) => v + ' '.repeat(w[i] - width(v))).join(' | ') + ' |');
	return [line, head, line, ...body, line].join('\n');
}
function fmtQueryPlan(rows) {
	const out = ['QUERY PLAN'];
	const walk = (parent, prefix) => {
		const kids = rows.filter((r) => Number(r.parent) === parent);
		kids.forEach((r, i) => {
			const last = i === kids.length - 1;
			out.push(prefix + (last ? '`--' : '|--') + r.detail);
			walk(Number(r.id), prefix + (last ? '   ' : '|  '));
		});
	};
	walk(0, '');
	return out.join('\n');
}
function runSql(db, body, readFile) {
	const outputs = [];
	let sql;
	try {
		// `.read <file>` loads a script, like the sqlite3 shell; other dot-commands are display settings and are ignored.
		sql = body.replace(/^\s*\.read\s+(\S+)\s*$/gm, (_, name) => readFile(name));
	} catch (e) {
		return { out: `Error: ${e.message}`, error: true };
	}
	for (const stmtSql of splitSql(sql)) {
		try {
			const st = db.prepare(stmtSql);
			st.setReadBigInts(true);
			const cols = st.columns().map((c) => c.name);
			if (cols.length) {
				const rows = st.all();
				if (/^\s*EXPLAIN\s+QUERY\s+PLAN\b/i.test(stmtSql)) outputs.push(fmtQueryPlan(rows));
				else if (rows.length) outputs.push(fmtTable(cols, rows));
			} else st.run();
		} catch (e) {
			outputs.push(`Error: ${e.message}`);
			return { out: outputs.join('\n\n'), error: true };
		}
	}
	return { out: outputs.join('\n\n'), error: false };
}

// ---------- process helpers ----------
function killTree(pid) {
	if (!pid) return;
	if (isWin) spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' });
	else try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch {} }
}
function runProcess(cmd, argv, opts, timeoutMs) {
	return new Promise((done) => {
		const child = spawn(cmd, argv, { ...opts, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !isWin });
		let stdout = '', stderr = '', timedOut = false;
		child.stdout.on('data', (d) => (stdout += d));
		child.stderr.on('data', (d) => (stderr += d));
		const timer = setTimeout(() => { timedOut = true; killTree(child.pid); }, timeoutMs);
		child.on('close', (code) => { clearTimeout(timer); done({ code, stdout, stderr, timedOut }); });
		child.on('error', (e) => { clearTimeout(timer); done({ code: -1, stdout, stderr: stderr + e.message, timedOut }); });
	});
}
function startBackground(cmd, argv, opts) {
	const child = spawn(cmd, argv, { ...opts, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !isWin });
	const proc = { child, output: '', exited: false };
	child.stdout.on('data', (d) => (proc.output += d));
	child.stderr.on('data', (d) => (proc.output += d));
	child.on('exit', () => (proc.exited = true));
	child.on('error', (e) => { proc.output += e.message; proc.exited = true; });
	return proc;
}
async function stopBackground(proc) {
	if (!proc || proc.exited) return;
	killTree(proc.child.pid);
	for (let i = 0; i < 50 && !proc.exited; i++) await sleep(100);
}

// ---------- chapter sandbox ----------
let SANDBOX_BASE = null;
const BASE_TIME = 1767578400; // Mon 5 Jan 2026 09:00 +0700; every git call moves the clock forward one minute
const NGINX_PATH_DIRECTIVES = /^(\s*)(root|alias|include|access_log|error_log|ssl_certificate|ssl_certificate_key|ssl_trusted_certificate|ssl_dhparam|ssl_password_file|auth_basic_user_file|proxy_cache_path|fastcgi_cache_path|pid|ssl_client_certificate|ssl_crl|load_module)\b(.*)$/;
// The stock nginx.conf of the Debian/Ubuntu package.
const DEFAULT_NGINX_CONF = `user www-data;
worker_processes auto;
pid /run/nginx.pid;
error_log /var/log/nginx/error.log;
include /etc/nginx/modules-enabled/*.conf;

events {
	worker_connections 768;
}

http {
	sendfile on;
	tcp_nopush on;
	types_hash_max_size 2048;

	include /etc/nginx/mime.types;
	default_type application/octet-stream;

	ssl_protocols TLSv1.2 TLSv1.3;
	ssl_prefer_server_ciphers off;

	access_log /var/log/nginx/access.log;

	gzip on;

	include /etc/nginx/conf.d/*.conf;
	include /etc/nginx/sites-enabled/*;
}
`;

class Chapter {
	constructor(nginxBin, bashBin) {
		this.root = mkdtempSync(join(SANDBOX_BASE, 'ch-'));
		this.fs = join(this.root, 'fs');
		this.home = join(this.fs, 'home', 'kamu');
		this.state = join(this.root, 'state');
		this.prefix = join(this.root, 'prefix');
		for (const d of [this.home, this.state, join(this.prefix, 'temp'), join(this.fs, 'var', 'www'), join(this.fs, 'var', 'log', 'nginx'), join(this.fs, 'run'), join(this.fs, 'tmp')]) mkdirSync(d, { recursive: true });
		writeFileSync(join(this.state, 'tick'), '0');
		writeFileSync(join(this.state, 'cwd'), mixed(this.home));
		writeFileSync(join(this.state, 'gitconfig'), '[user]\n\tname = Rani\n\temail = rani@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n\tpager = cat\n[log]\n\tdecorate = short\n[safe]\n\tdirectory = *\n');
		writeFileSync(join(this.home, '.curlrc'), '--silent\n--show-error\n');
		writeFileSync(join(this.home, '_curlrc'), '--silent\n--show-error\n');
		// Data files that readers download from the site (public/*.sql and similar) start in the home folder.
		if (existsSync('public')) for (const n of readdirSync('public')) if (/\.(sql|csv|json|txt)$/.test(n)) copyFileSync(join('public', n), join(this.home, n));
		this.nginxBin = nginxBin;
		this.bashBin = bashBin;
		this.db = null;
		this.servers = new Map();
		this.nginx = null;
		this.reverse = [
			...pathForms(this.prefix).map((f) => [f, '/var/lib/nginx']),
			...pathForms(this.fs).map((f) => [f, '']),
		].sort((a, b) => b[0].length - a[0].length);
	}
	physical(p) { return mixed(this.fs) + p; }
	cwd() { return this.toNative(readFileSync(join(this.state, 'cwd'), 'utf8').trim()); }
	toNative(p) {
		if (!isWin) return p;
		const m = p.match(/^\/([a-zA-Z])\/(.*)$/);
		if (m) return `${m[1].toUpperCase()}:\\${m[2].replace(/\//g, '\\')}`;
		return p.replace(/\//g, '\\');
	}
	unmap(text) {
		let t = text;
		for (const [from, to] of this.reverse) t = t.split(from).join(to);
		return t;
	}
	mapPathsInText(text) {
		return text.replace(/(^|[\s'"=(])(\/(?:etc|var|usr\/share|srv|opt|run|home\/kamu)(?=[/\s'";)]|$)[^\s'";)]*)/gm, (m, pre, p) => pre + this.physical(p));
	}
	mapNginxConf(text, isMain) {
		let lines = text.split('\n').map((l) => {
			const m = l.match(NGINX_PATH_DIRECTIVES);
			return m ? m[1] + m[2] + this.mapPathsInText(m[3]) : l;
		});
		if (isMain) {
			lines = lines.filter((l) => !/^\s*(user|pid|daemon)\s+[^;]+;/.test(l));
			// nginx for Windows: one worker per generation keeps reloads predictable.
			if (isWin) lines = lines.map((l) => l.replace(/^(\s*)worker_processes\s+[^;]+;/, '$1worker_processes 1;'));
			lines.unshift('daemon off;', `pid ${mixed(this.prefix)}/nginx.pid;`);
			const t = (n) => `${mixed(this.prefix)}/temp/${n}`;
			const temps = `client_body_temp_path ${t('client_body')}; proxy_temp_path ${t('proxy')}; fastcgi_temp_path ${t('fastcgi')}; uwsgi_temp_path ${t('uwsgi')}; scgi_temp_path ${t('scgi')};`;
			const idx = lines.findIndex((l) => /^\s*http\s*\{/.test(l));
			if (idx !== -1) lines.splice(idx + 1, 0, '\t' + temps);
		}
		// nginx for Windows lets `include dir/*;` match "." and "..", so such a glob is replaced with a generated
		// file that includes every regular file in the directory (regenerated before every nginx command).
		if (isWin) lines = lines.map((l) => {
			const m = l.match(/^(\s*)include\s+(\S+)\/\*(\.conf)?;\s*$/);
			if (!m) return l;
			const inc = `${mixed(this.prefix)}/inc/${(m[2] + (m[3] || '')).replace(/[^\w]+/g, '_').slice(-60)}.inc`;
			const globs = join(this.state, 'globs.txt');
			// "|" separates the fields: with a tab, bash's read would merge the empty extension field.
			const row = `${m[2]}|${m[3] || ''}|${inc}\n`;
			const current = existsSync(globs) ? readFileSync(globs, 'utf8') : '';
			if (!current.includes(row)) writeFileSync(globs, current + row);
			return `${m[1]}include ${inc};`;
		});
		return lines.join('\n');
	}
	regenerateGlobs() {
		const globs = join(this.state, 'globs.txt');
		if (!existsSync(globs)) return;
		for (const row of readFileSync(globs, 'utf8').split('\n').filter(Boolean)) {
			const [dir, ext, inc] = row.split('|');
			mkdirSync(dirname(this.toNative(inc)), { recursive: true });
			const nativeDir = this.toNative(dir);
			const files = existsSync(nativeDir) ? readdirSync(nativeDir).filter((n) => !n.startsWith('.') && n.endsWith(ext) && statSync(join(nativeDir, n)).isFile()).sort() : [];
			writeFileSync(this.toNative(inc), files.map((n) => `include ${dir}/${n};\n`).join(''));
		}
	}
	writeFile(title, body, lang) {
		let target;
		if (title.startsWith('/')) target = this.physical(title);
		else if (title.startsWith('~/')) target = join(this.home, title.slice(2));
		else target = join(this.cwd(), title);
		target = this.toNative(target);
		mkdirSync(dirname(target), { recursive: true });
		const isNginx = lang === 'nginx' || /^\/etc\/nginx\//.test(title);
		writeFileSync(target, isNginx ? this.mapNginxConf(body, title === '/etc/nginx/nginx.conf') : body);
		return target;
	}
	// ---- nginx ----
	nginxArgs() {
		return ['-p', mixed(this.prefix) + '/', '-e', mixed(this.fs) + '/var/log/nginx/error.log', '-c', mixed(this.fs) + '/etc/nginx/nginx.conf'];
	}
	async startNginx() {
		if (!this.nginxBin) throw new Error('nginx not found; install it or set NGINX_BIN');
		const conf = join(this.fs, 'etc', 'nginx');
		// Mirror the layout of the Debian/Ubuntu package, without its default site.
		for (const d of ['conf.d', 'modules-available', 'modules-enabled', 'sites-available', 'sites-enabled', 'snippets']) mkdirSync(join(conf, d), { recursive: true });
		const stock = [join(dirname(this.nginxBin), 'conf'), '/etc/nginx'].find((p) => existsSync(join(p, 'mime.types')));
		if (stock) for (const n of readdirSync(stock)) if (n !== 'nginx.conf' && statSync(join(stock, n)).isFile()) copyFileSync(join(stock, n), join(conf, n));
		writeFileSync(join(conf, 'proxy_params'), 'proxy_set_header Host $http_host;\nproxy_set_header X-Real-IP $remote_addr;\nproxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\nproxy_set_header X-Forwarded-Proto $scheme;\n');
		if (!existsSync(join(conf, 'nginx.conf'))) this.writeFile('/etc/nginx/nginx.conf', DEFAULT_NGINX_CONF, 'nginx');
		this.regenerateGlobs();
		this.nginx = startBackground(this.nginxBin, this.nginxArgs(), { cwd: this.prefix });
		await sleep(700);
		if (this.nginx.exited) throw new Error('nginx failed to start:\n' + this.unmap(this.nginx.output));
	}
	async stopNginx() {
		if (!this.nginx) return;
		spawnSync(this.nginxBin, [...this.nginxArgs(), '-s', 'stop'], { stdio: 'ignore', cwd: this.prefix, timeout: 10_000 });
		for (let i = 0; i < 50 && !this.nginx.exited; i++) await sleep(100);
		await stopBackground(this.nginx);
		this.nginx = null;
		// Workers left behind by reloads do not belong to the master's process tree on Windows; stop them by
		// their command line, which names this chapter's sandbox.
		if (isWin) spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
			`Get-CimInstance Win32_Process -Filter "Name='nginx.exe'" | Where-Object { $_.CommandLine -like '*${mixed(this.root)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
			{ stdio: 'ignore', timeout: 60_000 });
	}
	// ---- bash ----
	prelude() {
		const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
		const st = (n) => q(mixed(join(this.state, n)));
		const nginxCmd = this.nginxBin ? `${q(mixed(this.nginxBin))} ${this.nginxArgs().map(q).join(' ')}` : 'echo "nginx is not installed" >&2; false';
		return `exec 2>&1
export LC_ALL=C LANG=C TZ=Asia/Jakarta COLUMNS=80
export HOME=${q(mixed(this.home))}
export GIT_CONFIG_NOSYSTEM= GIT_CONFIG_SYSTEM=${st('gitconfig')} GIT_CONFIG_GLOBAL="$HOME/.gitconfig"
export GIT_CEILING_DIRECTORIES=${q(mixed(dirname(this.root)))}
export GIT_EDITOR=true GIT_PAGER=cat PAGER=cat GIT_TERMINAL_PROMPT=0 MSYS_NO_PATHCONV=1 NODE_NO_WARNINGS=1 NO_COLOR=1
export CURL_HOME="$HOME"
# kubectl reads only the sandbox's own (empty) configuration, so a check never reaches a real cluster.
export KUBECONFIG="$HOME/.kube/config"
shopt -s expand_aliases
alias ls='ls -C -T 0'
git() {
	local n; n=$(( $(cat ${st('tick')}) + 1 )); echo "$n" > ${st('tick')}
	local d="@$(( ${BASE_TIME} + n * 60 )) +0700"
	GIT_AUTHOR_DATE="$d" GIT_COMMITTER_DATE="$d" command git "$@"
}
sudo() { "$@"; }
curl() {
	# The Windows curl cannot write to /dev/null; NUL is its equivalent.
	local a=() x
	for x in "$@"; do [ "$x" = /dev/null ] && x=NUL; a+=("$x"); done
	command curl "\${a[@]}"
}
__regen_globs() {
	[ -f ${st('globs.txt')} ] || return 0
	local dir ext inc f
	while IFS='|' read -r dir ext inc; do
		mkdir -p "$(dirname "$inc")"; : > "$inc"
		for f in "$dir"/*"$ext"; do [ -f "$f" ] && printf 'include %s;\\n' "$f" >> "$inc"; done
	done < ${st('globs.txt')}
}
__nginx_ports() {
	${nginxCmd} -T 2>/dev/null | sed -nE 's/^[[:space:]]*listen[[:space:]]+([^[:space:];]+).*/\\1/p' | while read -r a; do
		case "$a" in unix:*) continue;; esac
		local p="$a"
		case "$a" in *:*) p="\${a##*:}";; esac
		case "$p" in ''|*[!0-9]*) p=80;; esac
		echo "$p"
	done | sort -un
}
nginx() {
	__regen_globs
	${nginxCmd} "$@"; local s=$? p new
	case " $* " in
		*" -s reload "*)
			sleep 1
			# nginx for Windows: an old worker sleeps in select() until a connection arrives, and may answer one
			# more request with the old configuration. One connection to each port wakes it so it can exit.
			new=$(__nginx_ports)
			for p in $( { cat ${st('nginx-ports')} 2>/dev/null; echo "$new"; } | sort -un ); do
				(exec 3<>/dev/tcp/127.0.0.1/$p) 2>/dev/null
			done
			sleep 0.3
			echo "$new" > ${st('nginx-ports')}
			;;
		*" -s reopen "*) sleep 1;;
	esac
	return $s
}
systemctl() {
	case "$1 $2" in
		"reload nginx") nginx -s reload ;;
		"restart nginx") nginx -s reload ;;
		*) echo "systemctl $* is not supported by the example checker" ;;
	esac
}
`;
	}
	async runBash(body) {
		const cwdFile = `'${mixed(join(this.state, 'cwd'))}'`;
		const script = `${this.prelude()}
cd "$(cat ${cwdFile})" || exit 99
${this.mapPathsInText(body)}
pwd > ${cwdFile}
`;
		const scriptPath = join(this.state, 'block.sh');
		writeFileSync(scriptPath, script);
		const r = await runProcess(this.bashBin, [mixed(scriptPath)], { cwd: this.home, env: { ...process.env, MSYS_NO_PATHCONV: '1' } }, 90_000);
		let out = r.stdout + r.stderr;
		if (r.timedOut) out += '\n[timed out after 90s]';
		return this.unmap(out);
	}
	// ---- js ----
	nodeEnv() {
		return { ...process.env, NODE_NO_WARNINGS: '1', NO_COLOR: '1', FORCE_COLOR: '0', TZ: 'Asia/Jakarta', HOME: this.home };
	}
	async runJs(body) {
		const cwd = this.cwd();
		const file = join(cwd, '__contoh.mjs');
		writeFileSync(file, body);
		const r = await runProcess(process.execPath, [file], { cwd, env: this.nodeEnv() }, 30_000);
		rmSync(file, { force: true });
		const extra = r.timedOut ? '\n[timed out after 30s]' : '';
		return { stdout: this.unmap(r.stdout) + extra, both: this.unmap(r.stdout + r.stderr) + extra };
	}
	async startServer(target) {
		await stopBackground(this.servers.get(target));
		const proc = startBackground(process.execPath, [target], { cwd: dirname(target), env: this.nodeEnv() });
		this.servers.set(target, proc);
		for (let i = 0; i < 50 && !proc.output.includes('\n') && !proc.exited; i++) await sleep(100);
		return this.unmap(proc.output);
	}
	async close() {
		for (const p of this.servers.values()) await stopBackground(p);
		await this.stopNginx();
		this.db?.close();
		try { rmSync(this.root, { recursive: true, force: true }); } catch {}
	}
}

// ---------- main ----------
function collectFiles(paths) {
	const files = [];
	const walk = (p) => {
		if (statSync(p).isDirectory()) readdirSync(p).sort().forEach((n) => walk(join(p, n)));
		else if (p.endsWith('.mdx') || p.endsWith('.md')) files.push(p);
	};
	(paths.length ? paths : [docsRoot]).forEach(walk);
	return files;
}

async function checkFile(f, tools, totals) {
	const src = readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
	const blocks = parseBlocks(src);
	if (!blocks.some((b) => ['bash', 'sql', 'js'].includes(b.lang) || isFileTitle(b.title))) return;
	const runsBash = (b) => b.lang === 'bash' && b.title === null;
	if (blocks.some(runsBash)) tools.bash ??= findBash();
	const needsNginx = blocks.some((b) => b.lang === 'nginx' || (runsBash(b) && /(?<![=\/\w.:-])nginx\b(?![:.\/\w-])/.test(b.body)));
	if (needsNginx && tools.nginx === undefined) tools.nginx = findNginx();
	const ch = new Chapter(tools.nginx ?? null, tools.bash ?? null);
	const name = relative(docsRoot, f).replace(/\\/g, '/');
	const edits = [];
	try {
		if (needsNginx) await ch.startNginx();
		for (let i = 0; i < blocks.length; i++) {
			const b = blocks[i];
			if (b.lang === 'text') continue;
			const where = `${name} block #${i} (${b.lang}${b.title ? ` title="${b.title}"` : ''})`;
			const next = blocks[i + 1];
			const expectedBlock = next?.lang === 'text' && src.slice(b.end, next.start).trim() === '' ? next : null;
			const report = (accept) => {
				const actual = accept[accept.length - 1];
				if (show) console.log(`--- ${where}\n${clean(actual)}\n`);
				if (!expectedBlock) { totals.ok++; return; }
				const exp = normalize(expectedBlock.body);
				if (accept.some((a) => normalize(a) === exp)) { totals.ok++; return; }
				if (update) {
					edits.push({ start: expectedBlock.bodyStart, end: expectedBlock.bodyEnd, text: clean(actual) + '\n' });
					totals.updated++;
					console.log(`UPDATE ${where}\n--- old\n${clean(expectedBlock.body)}\n--- new\n${clean(actual)}\n`);
				} else {
					totals.fail++;
					console.log(`FAIL ${where}: output differs\n--- expected\n${clean(expectedBlock.body)}\n--- got\n${clean(actual)}\n`);
				}
			};
			if (isFileTitle(b.title)) {
				const target = ch.writeFile(b.title, b.body, b.lang);
				totals.written++;
				if (isServerFile(b.title)) {
					const startup = await ch.startServer(target);
					if (expectedBlock || show) report([startup]);
				}
				continue;
			}
			if (b.title !== null && b.title !== 'error') { if (['bash', 'sql', 'js'].includes(b.lang)) totals.skipped++; continue; }
			if (b.lang === 'sql') {
				ch.db ??= await openDb();
				const r = runSql(ch.db, b.body, (file) => {
					const found = [join(ch.cwd(), file), resolve('public', file)].find((p) => existsSync(p));
					if (!found) throw new Error(`cannot open "${file}"`);
					return readFileSync(found, 'utf8');
				});
				const wantError = b.title === 'error';
				if (r.error !== wantError) {
					totals.fail++;
					console.log(`FAIL ${where}: ${wantError ? 'expected an error, but every statement succeeded' : 'unexpected error'}\n${r.out}\n`);
					continue;
				}
				report([r.out]);
			} else if (b.lang === 'bash' && b.title === null) {
				report([await ch.runBash(b.body)]);
			} else if (b.lang === 'js' && b.title === null) {
				const r = await ch.runJs(b.body);
				report([r.stdout, r.both]);
			}
		}
	} catch (e) {
		totals.fail++;
		console.log(`FAIL ${name}: ${e.message}`);
	} finally {
		await ch.close();
	}
	if (edits.length) {
		let out = src;
		for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
		writeFileSync(f, out);
	}
}

async function main() {
	await acquireLock();
	cleanupStale();
	SANDBOX_BASE = mkdtempSync(join(realpathSync.native(tmpdir()), sandboxPrefix));
	const totals = { ok: 0, skipped: 0, written: 0, updated: 0, fail: 0 };
	const files = collectFiles(targets);
	const tools = {};
	for (const f of files) await checkFile(f, tools, totals);
	console.log(`\nfiles=${files.length} ok=${totals.ok} skipped=${totals.skipped} written=${totals.written}${update ? ` updated=${totals.updated}` : ''} fail=${totals.fail}`);
	return totals.fail;
}

let code = 1;
try {
	code = (await main()) ? 1 : 0;
} catch (e) {
	console.error(e.stack || e.message);
} finally {
	releaseLock();
	if (SANDBOX_BASE) try { rmSync(SANDBOX_BASE, { recursive: true, force: true }); } catch {}
}
process.exit(code);
