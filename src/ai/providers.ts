import { answer } from './tidy';
import { getSetting, removeSetting, setSetting } from '../storage/db';
import { cached } from './cache';
import { report } from './trace';

export type ProviderId = 'groq' | 'opencode' | 'gemini' | 'openrouter' | 'claude' | 'openai';

interface Provider {
  name: string;
  model: string;
  /** OpenAI-style base address. Claude uses its own SDK instead. */
  base?: string;
  keys: string;
  note: string;
  extra?: Record<string, unknown>;
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  groq: { name: 'Groq', model: 'openai/gpt-oss-120b', base: 'https://api.groq.com/openai/v1', keys: 'console.groq.com/keys', note: 'Very fast. Has a free tier with tight limits.', extra: { reasoning_effort: 'low', include_reasoning: false } },
  opencode: { name: 'OpenCode', model: 'hy4-flash-free', base: 'http://127.0.0.1:4096', keys: 'the server you start', note: 'Free models, no account. Needs OpenCode running on this computer, and takes a few seconds. Some free models keep what you send.' },
  gemini: { name: 'Gemini', model: 'gemini-3.5-flash-lite', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'aistudio.google.com/apikey', note: 'Has a free tier. On it, Google uses what you send to improve its products.', extra: { reasoning_effort: 'low' } },
  openrouter: { name: 'OpenRouter', model: 'google/gemma-4-26b-a4b-it:free', base: 'https://openrouter.ai/api/v1', keys: 'openrouter.ai/keys', note: 'Models ending in :free cost nothing, with about 50 requests a day. Free models may log what you send.' },
  claude: { name: 'Claude', model: 'claude-haiku-5-5', keys: 'console.anthropic.com', note: 'Paid.' },
  openai: { name: 'OpenAI', model: 'gpt-6-luna', base: 'https://api.openai.com/v1', keys: 'platform.openai.com/api-keys', note: 'Paid.', extra: { reasoning_effort: 'low' } },
};
export const IDS = Object.keys(PROVIDERS) as ProviderId[];

/** Dollars per million tokens, in and out, for the models chosen by default. */
const PRICES: Record<string, [number, number]> = {
  'openai/gpt-oss-120b': [0.33, 0.71], 'openai/gpt-oss-20b': [0.17, 0.36], 'gemini-3.5-flash-lite': [0.3, 2.5], 'claude-haiku-5-5': [0.1, 0.5], 'gpt-6-luna': [0.1, 0.5],
};
export function cost(e: { model: string; tokensIn: number; tokensOut: number }): number | null {
  const price = /[:-]free$|^big-pickle$/.test(e.model) ? [0, 0] : PRICES[e.model];
  return price ? (e.tokensIn * price[0] + e.tokensOut * price[1]) / 1e6 : null;
}

/**
 * A whole key, not a stray letter, a space or half a paste. Real API keys are far longer than this;
 * the OpenCode server password may be shorter.
 */
export function usableKey(id: string, key = ''): boolean {
  const k = key.trim();
  return k.length >= (id === 'opencode' ? 8 : 16) && !/\s/.test(k);
}
/** The saved keys, with what has been typed laid over them where it is whole. */
export function withTyped<K extends string>(saved: Partial<Record<K, string>>, typed: Partial<Record<K, string>>): Partial<Record<K, string>> {
  const whole = Object.entries(typed as Record<string, string>).filter(([id, key]) => usableKey(id, key)).map(([id, key]) => [id, key.trim()]);
  return { ...saved, ...Object.fromEntries(whole) };
}

export interface Block { until: number; why: string }
export interface AiConfig {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** Providers that would fail right now, so we can say so before anyone starts talking. */
  blocks: Partial<Record<ProviderId, Block>>;
}

export async function loadConfig(): Promise<AiConfig> {
  const [saved, old, provider, models, blocks] = await Promise.all([
    getSetting<AiConfig['keys']>('keys', {}), getSetting('apiKey', ''), getSetting<ProviderId | ''>('provider', ''),
    getSetting<AiConfig['models']>('models', {}), getSetting<AiConfig['blocks']>('blocks', {}),
  ]);
  // A Claude key saved before there was a choice of providers.
  const keys = old && !saved.claude ? { ...saved, claude: old } : saved;
  const live = Object.fromEntries(Object.entries(blocks).filter(([, b]) => b.until > Date.now())) as AiConfig['blocks'];
  return { provider: provider || IDS.find((id) => keys[id]) || 'groq', keys, models, blocks: live };
}

export async function saveConfig(c: AiConfig) {
  await removeSetting('apiKey');
  await setSetting('keys', c.keys);
  await setSetting('provider', c.provider);
  await setSetting('models', c.models);
  await setSetting('blocks', c.blocks);
}

export async function setBlock(id: ProviderId, block: Block) {
  await setSetting('blocks', { ...(await getSetting<AiConfig['blocks']>('blocks', {})), [id]: block });
}

export type Problem = 'limit' | 'key' | 'credit' | 'model' | 'network' | 'server' | 'other';
export class AiError extends Error {
  constructor(public problem: Problem, message: string, public retryAt = 0) { super(message); }
}

/** When a rate limit lifts, from whatever the provider told us. */
export function retryAt(header: string | null, body: string, now = Date.now()): number {
  if (header && /^\d+(\.\d+)?$/.test(header)) return now + Number(header) * 1000;
  const epoch = /X-RateLimit-Reset"?\s*:\s*"?(\d{13})/i.exec(body);
  if (epoch && Number(epoch[1]) > now) return Number(epoch[1]);
  const wait = /(?:try again in|retryDelay"?\s*:\s*")\s*(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?/i.exec(body);
  const ms = wait ? (Number(wait[1] ?? 0) * 3600 + Number(wait[2] ?? 0) * 60 + Number(wait[3] ?? 0)) * 1000 : 0;
  if (ms) return now + ms;
  return now + (/per.?day|daily|\bRPD\b|\bTPD\b/i.test(body) ? 3_600_000 : 60_000);
}

function failure(name: string, model: string, status: number, header: string | null, body: string): AiError {
  if (status === 429) return new AiError('limit', `${name} limit reached`, retryAt(header, body));
  if (status === 401 || status === 403 || /api.?key not valid|invalid.{0,10}api.?key/i.test(body)) return new AiError('key', `${name} refused the API key`);
  if (status === 402 || /insufficient.{0,10}(quota|credit)|credit balance/i.test(body)) return new AiError('credit', `The ${name} account has no credit`);
  if (status === 404 || /model.{0,40}(not found|does not exist|decommissioned)|not a valid model/i.test(body)) return new AiError('model', `${name} does not offer ${model}. Pick another model`);
  if (status === 413 || /too (long|large)|context.length/i.test(body)) return new AiError('other', 'That was too much to send at once. Say less, or use a smaller board');
  if (status >= 500) return new AiError('server', `${name} is having trouble (${status})`);
  return new AiError('other', `${name} returned an error (${status})`);
}

const unreachable = (name: string) => new AiError('network', navigator.onLine ? `Could not reach ${name}` : 'You are offline');

export interface Ask { id: ProviderId; key: string; model: string; system: string; user: string; signal: AbortSignal; onText(delta: string): void;
  /** Worth more thought: a drawing, where Groq's least left boxes and steps out. */
  careful?: boolean }
export interface Usage { tokensIn: number; tokensOut: number }

export function stream(ask: Ask): Promise<Usage> {
  return ask.id === 'claude' ? claude(ask) : ask.id === 'opencode' ? opencode(ask) : compatible(ask);
}

/** How long to wait with nothing arriving. OpenCode sends its whole reply in one piece, and free models can be slow. */
export const patienceFor = (id: ProviderId) => (id === 'opencode' ? 180_000 : 20_000);

/** Setting OpenCode up for a site: nothing from the code is needed, so anyone using the web can do it. */
export function opencodeSetup(origin: string) {
  const install = 'npm i -g @opencode/cli';
  const serve = `opencode serve --port 4096 --cors ${origin}`;
  const prompt = `Set up OpenCode on this computer for the Unfold whiteboard. 1) If OpenCode is not installed, run: ${install} (it needs Node.js).  2) Make an empty folder, and in it start the server and leave it running: ${serve}  3) It prints "server password". Show me that password, so I can paste it into Unfold's settings.`;
  return { install, serve, prompt };
}

/** One call to the OpenCode server on this computer. Its password is the "key". */
async function local(path: string, password: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(PROVIDERS.opencode.base + path, {
    ...init, headers: { authorization: `Basic ${btoa(`opencode:${password}`)}`, 'content-type': 'application/json' },
  }).catch((error) => {
    if (init.signal?.aborted) throw error;
    throw new AiError('network', 'OpenCode is not running. Start it with the command in settings');
  });
  const body = await res.text();
  if (res.status === 401) throw new AiError('key', 'OpenCode refused the password');
  // OpenCode reports a used-up free allowance as "service unavailable".
  if (/usage limit|free.?limit/i.test(body) && !res.ok) throw new AiError('limit', 'OpenCode free limit reached', Date.now() + 600_000);
  if (!res.ok) throw failure('OpenCode', 'that model', res.status, null, body);
  return body ? JSON.parse(body) : null;
}

/**
 * Nothing can run on the computer: every tool is off but reading, which still needs an approval nothing
 * here gives. One is left because the free models refuse a request with none. Each tool left on is sent
 * with every request: all of them came to about 13,000 tokens, this one to a few hundred.
 */
const ONE_TOOL = [{ action: '*', resource: '*', effect: 'deny' }, { action: 'read', resource: '*', effect: 'ask' }];
/** The least thinking to ask of a model, most wanted first. Left alone, some think for thousands of tokens. */
const THINKING = ['low', 'minimal', 'none'];
/** The level to ask of this model, if it has levels. Asked of the local server, so it costs nothing. */
async function thinking(providerID: string, id: string, key: string, signal: AbortSignal): Promise<string | undefined> {
  try {
    // Kept a few minutes, so a row of requests asks once. Its own time limit, as others may be waiting on it too.
    const models = await cached('OpenCode', `models ${key}`, 5 * 60_000, async () => (await local('/api/model', key, { signal: AbortSignal.timeout(10_000) })).data as { id: string; providerID: string; variants?: { id: string }[] }[]);
    const offered = models.find((m) => m.providerID === providerID && m.id === id)?.variants?.map((v) => v.id) ?? [];
    return THINKING.find((level) => offered.includes(level));
  } catch (error) {
    // The request can still be made; it only thinks as much as the model likes.
    if (!signal.aborted) report('App', 'asking OpenCode how little a model can think', error);
    return undefined;
  }
}

async function opencode({ key, model, system, user, signal, onText }: Ask): Promise<Usage> {
  const [providerID, ...rest] = model.includes('/') ? model.split('/') : ['opencode', model];
  const id = rest.join('/'), variant = await thinking(providerID, id, key, signal);
  const session = (await local('/api/session', key, {
    method: 'POST', signal,
    body: JSON.stringify({ title: 'Unfold drawing', model: { providerID, id, ...(variant && { variant }) }, permissions: ONE_TOOL }),
  })).data;
  try {
    // A normal OpenCode turn: the one kind of request for which it records the tokens used.
    await local(`/api/session/${session.id}/prompt`, key, { method: 'POST', signal, body: JSON.stringify({ text: `Answer straight away in plain text. Do not use any tools.\n\n${system}\n\n${user}` }) });
    await local(`/api/experimental/session/${session.id}/wait`, key, { method: 'POST', signal, body: '{}' });
    const messages: any[] = (await local(`/api/session/${session.id}/message?order=asc`, key, { signal })).data;
    const failed = messages.find((m) => m.error)?.error;
    if (failed?.type === 'provider.free-limit') throw new AiError('limit', 'OpenCode free limit reached', Date.now() + (failed.retryAfterMs ?? 600_000));
    if (failed) throw new AiError('other', `OpenCode could not answer: ${String(failed.message).slice(0, 120)}`);
    const replies = messages.filter((m) => m.type === 'assistant');
    onText(answer(replies.flatMap((m) => m.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n')));
    const sum = (of: (t: any) => number) => replies.reduce((n, m) => n + (m.tokens ? of(m.tokens) : 0), 0);
    return {
      tokensIn: sum((t) => t.input + (t.cache?.read ?? 0) + (t.cache?.write ?? 0)),
      tokensOut: sum((t) => t.output + (t.reasoning ?? 0)),
    };
  } finally {
    // Also stops a turn that was cancelled part way.
    void local(`/api/session/${session.id}`, key, { method: 'DELETE' }).catch(() => {});
  }
}

async function claude({ key, model, system, user, signal, onText }: Ask): Promise<Usage> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // The key is the user's own, kept in this browser and sent only to Anthropic.
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 0 });
  try {
    const run = client.messages.stream({
      model, max_tokens: 1500, system, messages: [{ role: 'user', content: user }],
      ...(model === PROVIDERS.claude.model ? { thinking: { type: 'disabled' as const }, output_config: { effort: 'low' as const } } : {}),
    }, { signal });
    run.on('text', onText);
    const message = await run.finalMessage();
    if (message.stop_reason === 'refusal') throw new AiError('other', 'Claude would not draw that');
    return { tokensIn: message.usage.input_tokens, tokensOut: message.usage.output_tokens };
  } catch (error) {
    if (error instanceof AiError || signal.aborted) throw error;
    if (error instanceof Anthropic.APIConnectionError) throw unreachable('Claude');
    if (error instanceof Anthropic.APIError) throw failure('Claude', model, error.status ?? 500, error.headers?.get('retry-after') ?? null, error.message);
    throw error;
  }
}

async function compatible({ id, key, model, system, user, signal, onText, careful }: Ask): Promise<Usage> {
  const { name, base, extra } = PROVIDERS[id];
  const post = (more: Record<string, unknown>) => fetch(`${base}/chat/completions`, {
    method: 'POST', signal,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model, stream: true, stream_options: { include_usage: true },
      [id === 'openai' ? 'max_completion_tokens' : 'max_tokens']: 2500,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      ...more,
    }),
  }).catch((error) => { throw signal.aborted ? error : unreachable(name); });

  let res = await post({ ...extra, ...(careful && id === 'groq' && { reasoning_effort: 'medium' }) });
  // Another model of the same provider may not take the speed settings.
  if (res.status === 400 && extra && /reasoning/i.test(await res.clone().text())) res = await post({});
  if (!res.ok || !res.body) throw failure(name, model, res.status, res.headers.get('retry-after'), await res.text());

  const usage = { tokensIn: 0, tokensOut: 0 };
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read().catch((error) => { throw signal.aborted ? error : unreachable(name); });
    if (done) return usage;
    const lines = (pending + value).split('\n');
    pending = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!data || data === '[DONE]') continue;
      let event;
      try { event = JSON.parse(data); } catch { continue; }
      // Some providers report a failure inside an otherwise good stream.
      if (event.error) throw failure(name, model, Number(event.error.code) || 500, null, JSON.stringify(event.error));
      const delta = event.choices?.[0]?.delta?.content;
      if (delta) onText(delta);
      const used = event.usage ?? event.x_groq?.usage;
      if (used) Object.assign(usage, { tokensIn: used.prompt_tokens ?? 0, tokensOut: used.completion_tokens ?? 0 });
    }
  }
}

/** Confirms a key works and lists the models it can use. */
export async function checkKey(id: ProviderId, key: string): Promise<string[]> {
  const { name, base, model } = PROVIDERS[id];
  if (id === 'claude') {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    try {
      const page = await new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 0 }).models.list({ limit: 100 });
      return page.data.map((m) => m.id);
    } catch (error) {
      if (error instanceof Anthropic.APIConnectionError) throw unreachable(name);
      if (error instanceof Anthropic.APIError) throw failure(name, model, error.status ?? 500, null, error.message);
      throw error;
    }
  }
  if (id === 'opencode') {
    const models: { id: string; providerID: string }[] = (await local('/api/model', key)).data;
    return models.map((m) => (m.providerID === 'opencode' ? m.id : `${m.providerID}/${m.id}`)).sort();
  }
  const get = async (url: string) => {
    const res = await fetch(url, { headers: { authorization: `Bearer ${key}` } }).catch(() => { throw unreachable(name); });
    if (!res.ok) throw failure(name, model, res.status, res.headers.get('retry-after'), await res.text());
    return res.json();
  };
  // OpenRouter lists models to anyone, so the key is checked on its own.
  if (id === 'openrouter') await get(`${base}/key`);
  const list: { id: string }[] = (await get(`${base}/models`)).data ?? [];
  return list.map((m) => m.id.replace(/^models\//, '')).sort();
}
