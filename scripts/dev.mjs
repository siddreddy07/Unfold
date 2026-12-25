/**
 * Starts everything Unfold uses on this computer: the app, the voice, the captions helper and, if
 * you want it, OpenCode. `npm run dev`, or `npm run dev -- --help`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Command, Option } from 'commander';

const windows = process.platform === 'win32';
const PYTHON = windows ? 'python' : 'python3';
/** Remembered choices and the OpenCode password. Ignored by git. */
const STORE = '.unfold', SAVED = join(STORE, 'dev.json');
const VOICE = 5050, CAPTIONS = 5051, OPENCODE = 4096;

const options = new Command()
  .name('npm run dev --')
  .description('Start Unfold and the helpers it uses on this computer.')
  .addOption(new Option('--ai <name>', 'the AI you will use in the app').choices(['opencode', 'other']))
  .option('--ask', 'ask which AI again')
  .option('--port <number>', 'port for the app', '5173')
  .option('--no-voice', 'do not start the voice for explanations')
  .option('--no-captions', 'do not start the YouTube captions helper for teachers')
  .option('--new-password', 'make a new OpenCode password')
  .parse()
  .opts();

const colour = (code, text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = (t) => colour(1, t), dim = (t) => colour(2, t), blue = (t) => colour('94', t), red = (t) => colour('91', t);
const line = (name, text) => console.log(`  ${blue(name.padEnd(10))}${text}`);

mkdirSync(STORE, { recursive: true });
let saved = {};
try { saved = JSON.parse(readFileSync(SAVED, 'utf8')); } catch { /* first run */ }
const remember = (patch) => writeFileSync(SAVED, JSON.stringify(Object.assign(saved, patch), null, 2));

/** Which AI: the flag, else what was said before, else a question. */
async function chooseAi() {
  if (options.ai) { remember({ ai: options.ai }); return options.ai; }
  if (saved.ai && !options.ask) return saved.ai;
  if (!process.stdin.isTTY) return 'other';
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  console.log(`\n${bold('Which AI will you use?')}`);
  console.log(`  1  OpenCode   ${dim('free models, runs on this computer')}`);
  console.log(`  2  Another    ${dim('Groq, Gemini, Claude, OpenAI or OpenRouter: needs only your key')}`);
  const ai = (await ask.question('Choose 1 or 2: ')).trim() === '1' ? 'opencode' : 'other';
  ask.close();
  remember({ ai });
  return ai;
}

const inUse = (port) => new Promise((done) => {
  // By name, so both IPv4 and IPv6 are tried: Vite listens on either.
  const socket = connect({ port, host: 'localhost' });
  socket.once('connect', () => { socket.destroy(); done(true); });
  socket.once('error', () => done(false));
});

const children = [];
function stop(code = 0) {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    // On Windows a child can have children of its own, which `kill` would leave running.
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    else child.kill();
  }
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

/** Runs a helper quietly. What it says is shown only if it dies. */
function helper(name, command, args, extra = {}) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...extra });
  let said = '';
  const hear = (chunk) => {
    said = (said + chunk).slice(-800);
    // The helpers mark their failures, so those are shown as they happen.
    for (const text of String(chunk).split('\n')) if (/^\[(voice|captions)\]/.test(text)) console.log(red(`  ${text.trim()}`));
  };
  child.stdout.on('data', hear);
  child.stderr.on('data', hear);
  child.on('error', (error) => console.log(red(`  ${name} could not start: ${error.message}`)));
  child.on('exit', (code) => { if (code) console.log(red(`  ${name} stopped.\n${said.trim()}`)); });
  children.push(child);
}

const has = (module) => spawnSync(PYTHON, ['-c', `import ${module}`], { stdio: 'ignore' }).status === 0;

async function python(name, port, script, module, pip) {
  if (await inUse(port)) return line(name, `already running on port ${port}`);
  if (!has(module)) return line(name, red(`not started. Install it first: pip install ${pip}`));
  helper(name, PYTHON, [script, '--port', String(port)]);
  line(name, `on port ${port}`);
}

async function opencode(origin) {
  const running = await inUse(OPENCODE);
  if (running) {
    line('OpenCode', 'already running on port 4096, with the password it was started with');
    return line('', dim('Close that window and run this again to use the saved password instead.'));
  }
  const file = join(STORE, 'opencode-password');
  const fresh = options.newPassword || !existsSync(file);
  if (fresh) writeFileSync(file, randomBytes(24).toString('base64url'), { mode: 0o600 });
  const password = readFileSync(file, 'utf8').trim();
  // An empty folder, so OpenCode has no project of yours in front of it.
  const folder = join(tmpdir(), 'unfold-opencode');
  mkdirSync(folder, { recursive: true });
  // Through the shell on Windows, where opencode is a .cmd file. Nothing typed by anyone is in the command.
  helper('OpenCode', `opencode serve --port ${OPENCODE} --cors ${origin}`, [], { cwd: folder, shell: true, env: { ...process.env, OPENCODE_SERVER_PASSWORD: password } });
  line('OpenCode', `on port ${OPENCODE}`);
  if (fresh || !saved.shown) {
    line('', `Paste this password once, in voice settings: ${bold(password)}`);
    remember({ shown: true });
  } else line('', dim(`Same password as before. It is in ${file}`));
}

const ai = await chooseAi();
const app = `http://localhost:${options.port}`;
console.log(`\n${bold('Unfold')}`);
if (options.voice) await python('Voice', VOICE, 'scripts/voice-server.py', 'edge_tts', 'edge-tts');
if (options.captions) await python('Captions', CAPTIONS, 'scripts/transcript-server.py', 'youtube_transcript_api', 'youtube-transcript-api');
if (ai === 'opencode') await opencode(app);
else line('AI', 'add your key in voice settings, inside the app');
line('App', bold(app));
console.log(dim('  Ctrl C stops everything started here.\n'));

if (await inUse(Number(options.port))) {
  console.log(`  The app is already running there. ${children.length ? 'The helpers started here stay up until Ctrl C.' : 'Nothing else to start.'}\n`);
} else {
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', options.port, '--strictPort'], { stdio: 'inherit' });
  children.push(vite);
  vite.on('exit', (code) => stop(code ?? 0));
}
