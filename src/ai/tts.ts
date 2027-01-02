/**
 * The services that can speak an explanation. Each takes a sentence, which may start with a mood
 * such as "[calm]", and returns the sound with the time each word starts.
 * A new service also needs its host in the CSP `connect-src`.
 */
import { getSetting, setSetting } from '../storage/db';
import { auraSample } from './aura';
import { cached, forget } from './cache';
import { report } from './trace';

export interface Speech { audio: Blob; words: [number, string][]; fresh?: boolean }
export type Synth<T = Speech> = (text: string) => Promise<T>;
export class VoiceBusy extends Error {
  constructor(public retryAt: number) { super('The voice service limit is reached'); }
}

/** The ways of saying a line that the script writer may ask for. */
export const MOODS = ['curious', 'excited', 'calm', 'serious', 'warm'] as const;
const TAGGED = /^\[(\w+)\] /;
/** The sentence without its mood, for a voice that cannot act it. */
export const plain = (text: string) => text.replace(TAGGED, '');

/** Where the voice part of public/unfold-helper.py listens. A hosted server is set at build time, and also goes in the CSP. */
export const VOICE_URL: string = import.meta.env?.VITE_VOICE_URL || 'http://127.0.0.1:5050';

export const VOICES: [id: string, name: string][] = [
  ['en-US-AvaNeural', 'Ava (US)'], ['en-US-AndrewNeural', 'Andrew (US)'],
  ['en-IN-NeerjaNeural', 'Neerja (India)'], ['en-GB-SoniaNeural', 'Sonia (UK)'],
];

const audioOf = (parts: string[]) => new Blob(parts.map((p) => Uint8Array.from(atob(p), (c) => c.charCodeAt(0))), { type: 'audio/mpeg' });

/** Set once the helper has answered here. Only then is it looked for unasked, on the board. */
export const HELPED = 'unfold.helped';
const helped = () => { try { localStorage.setItem(HELPED, '1'); } catch { /* no storage: it is simply not remembered */ } };

export async function edge(text: string, voice: string): Promise<Speech> {
  const res = await fetch(`${VOICE_URL}/speak`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: plain(text), voice }), signal: AbortSignal.timeout(25_000),
  }).catch(() => { throw new Error('The voice helper is not running. Set it up in Settings, Explanation voice'); });
  if (res.status === 429) throw new VoiceBusy(Date.now() + Number(res.headers.get('retry-after') || 30) * 1000);
  if (!res.ok) throw new Error(`The voice server could not speak that (${res.status})`);
  const { audio, words } = await res.json();
  helped();
  return { audio: audioOf([audio]), words };
}

/** A request to a service that takes the person's own key, with its refusals put in plain words. */
async function call(name: string, url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(40_000) })
    .catch(() => { throw new Error(`${name} could not be reached`); });
  if (res.ok) return res;
  const why = await res.text().catch(() => '');
  if (res.status === 429) throw new VoiceBusy(Date.now() + Number(res.headers.get('retry-after') || 30) * 1000);
  // The screen gets one line. The service's whole answer is kept with the other problems.
  report('Explain', `${name} refused with ${res.status}`, why || res.statusText);
  throw new Error(refusal(name, res.status, why));
}

/** Why a service said no, in one short line picked by its status code. */
export function refusal(name: string, status: number, body: string): string {
  if (/quota_exceeded/.test(body)) return `No ${name} credit left`;
  // ElevenLabs asks for payment when a free plan uses a voice it may not, whatever credit is left.
  if (status === 402) return /paid_plan|"payment_required"/.test(body) ? `This voice needs a paid ${name} plan` : `No ${name} credit left`;
  const lacks = /missing the permission (\w+)/.exec(body)?.[1];
  if (lacks) return `The ${name} key lacks ${lacks}`;
  if (status === 401 || status === 403) return `${name} did not accept the key`;
  if (status === 404 || /voice_not_found/.test(body)) return `${name} has no such voice`;
  return `${name} error ${status}`;
}

export type ServiceId = 'eleven' | 'deepgram';
/** A voice offered in settings. `preview` is a ready-made recording, free to play. */
export interface Voice { id: string; name: string; note: string; preview?: string; words?: Speech['words'] }
export interface Choice { key: string; voice: string; model: string }

interface Service {
  name: string;
  /** Where a key is made. */
  keys: string;
  /** Where its voices are listed, to copy an id from. */
  browse: string;
  /** The one model it speaks with. */
  model: string;
  /** The service's own name for a voice, asked for with its id. */
  named?(key: string, voice: string): Promise<string>;
  /** Voices offered without asking the service, for one that does not let a browser list them. */
  stock?: Voice[];
  /** A voice or two to choose from, asked of the service. Any other is pasted in by its id. */
  voices?(key: string): Promise<Voice[]>;
  /** The ready-made recording of any voice, pasted ones too. Free: nothing is spoken for it. */
  sample(key: string, voice: string): Promise<string>;
  speak(text: string, choice: Choice): Promise<Speech>;
  /** Whether this model can act a mood. */
  acts: boolean;
  /** What is left to spend: in words, and as a share of the plan. Not every service tells a browser. */
  left?(key: string): Promise<{ text: string; share?: number }>;
}

interface Alignment { characters: string[]; character_start_times_seconds: number[] }
/** ElevenLabs times every letter. Words are what lie between the spaces, tags left out. */
export function wordsOf({ characters, character_start_times_seconds: starts }: Alignment): Speech['words'] {
  const words: Speech['words'] = [];
  let word = '', from = 0, tag = false;
  [...characters, ' '].forEach((c, i) => {
    if (c === '[') tag = true;
    if (tag) { tag = c !== ']'; return; }
    if (!/\s/.test(c)) { if (!word) from = starts[i]; word += c; return; }
    if (word) words.push([from, word]);
    word = '';
  });
  return words;
}

const ELEVEN = 'https://api.elevenlabs.io', DEEPGRAM = 'https://api.deepgram.com';
/** How long an answer is good for. Credit moves as lessons are spoken; voices hardly ever change. */
export const CREDIT_LASTS = 60_000;
const VOICES_LAST = 10 * 60_000;
/** A voice's name and its ready-made recording, which come in one answer. */
const about = (key: string, voice: string) => cached('ElevenLabs', `voice ${voice} ${key}`, VOICES_LAST, async () => {
  const res = await call('ElevenLabs', `${ELEVEN}/v1/voices/${encodeURIComponent(voice)}`, { headers: { 'xi-api-key': key } });
  return await res.json() as { name: string; preview_url?: string };
});
/**
 * The two voices offered say the app's own sample line (`SAMPLE` in `ui/VoicePanel.tsx`), recorded once
 * into `public/samples`, with the second each word starts. Deepgram's own recordings are a mock support call.
 */
const aura = (name: string, note: string, starts: number[]): Voice => ({
  id: `aura-2-${name.toLowerCase()}-en`, name, note, preview: `/samples/deepgram-${name.toLowerCase()}.mp3`,
  words: 'Why does this matter Let us follow one request step by step'.split(' ').map((word, i) => [starts[i], word]),
});

export const SERVICES: Record<ServiceId, Service> = {
  eleven: {
    name: 'ElevenLabs',
    keys: 'elevenlabs.io/app/settings/api-keys',
    browse: 'elevenlabs.io/app/voice-library',
    model: 'eleven_v4',
    acts: true,
    voices: (key) => cached('ElevenLabs', `voices ${key}`, VOICES_LAST, async () => {
      const res = await call('ElevenLabs', `${ELEVEN}/v2/voices?page_size=50`, { headers: { 'xi-api-key': key } });
      interface Listed { voice_id: string; name: string; category?: string; preview_url?: string; labels?: { gender?: string } }
      const { voices } = await res.json() as { voices: Listed[] };
      // A woman's and a man's from the standard voices, which a free plan may use through the API.
      const standard = voices.filter((v) => v.category === 'premade'), from = standard.length ? standard : voices;
      const two = ['female', 'male'].flatMap((gender) => from.find((v) => v.labels?.gender === gender) ?? []);
      return (two.length ? two : from.slice(0, 2)).map((v) => {
        const [name, note = ''] = v.name.split(' - ');
        return { id: v.voice_id, name, note, preview: v.preview_url };
      });
    }),
    named: async (key, voice) => String((await about(key, voice)).name).split(' - ')[0],
    async sample(key, voice) {
      const { preview_url } = await about(key, voice);
      if (!preview_url) throw new Error('This voice has no free sample');
      return preview_url;
    },
    async speak(text, { key, voice, model }) {
      if (!voice) throw new Error('Choose an ElevenLabs voice first');
      const res = await call('ElevenLabs', `${ELEVEN}/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_64`, {
        method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
        // This model acts the mood written in the sentence.
        body: JSON.stringify({ text, model_id: model }),
      });
      // Credit has been spent, so what was known of it is old.
      forget('ElevenLabs', 'left');
      const { audio_base64, alignment } = await res.json() as { audio_base64: string; alignment?: Alignment | null };
      return { audio: audioOf([audio_base64]), words: alignment ? wordsOf(alignment) : [] };
    },
    left: (key) => cached('ElevenLabs', `left ${key}`, CREDIT_LASTS, async () => {
      const res = await call('ElevenLabs', `${ELEVEN}/v1/user/subscription`, { headers: { 'xi-api-key': key } });
      const { character_count: used, character_limit: limit } = await res.json();
      const rest = Math.max(0, limit - used);
      return { text: `${rest.toLocaleString('en')} of ${Number(limit).toLocaleString('en')} credits left`, share: limit ? rest / limit : 0 };
    }),
  },
  deepgram: {
    name: 'Deepgram',
    keys: 'console.deepgram.com',
    browse: 'developers.deepgram.com/docs/tts-models',
    stock: [
      aura('Thalia', 'Clear, confident, energetic', [0, 0.34, 0.5, 0.68, 1.86, 2.02, 2.16, 2.46, 2.7, 3.58, 3.7, 3.9]),
      aura('Apollo', 'Confident, comfortable, casual', [0, 0.34, 0.54, 0.76, 1.88, 2.02, 2.18, 2.58, 2.9, 3.34, 3.7, 3.98]),
    ],
    // The voice is the model here, so there is nothing else to pick.
    model: 'aura-2',
    acts: false,
    async sample(_key, voice) {
      const url = auraSample(voice);
      if (!url) throw new Error('This voice has no free sample');
      return url;
    },
    async speak(text, { key, voice }) {
      const res = await call('Deepgram', `${DEEPGRAM}/v1/speak?model=${encodeURIComponent(voice || 'aura-2-thalia-en')}&encoding=mp3`, {
        method: 'POST', headers: { authorization: `Token ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: plain(text) }),
      });
      // No word times are sent, so the player paces the captions over the length of the sound.
      return { audio: new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' }), words: [] };
    },
  },
};

/** A voice id the person chose to keep, to pick again. */
export interface Kept { id: string; name: string }
export const MAX_KEPT = 3;
/** A whole id, not a letter or two. */
export const usableVoice = (id: string) => /^[\w-]{8,64}$/.test(id);
/** Deepgram's ids carry the name. Any other is told apart by how it ends. */
export function keptName(id: string): string {
  const aura = /^aura(?:-2)?-([a-z]+)-[a-z]{2}$/.exec(id)?.[1];
  return aura ? aura[0].toUpperCase() + aura.slice(1) : `Voice ${id.slice(-4)}`;
}

export interface VoiceConfig {
  provider: 'edge' | ServiceId;
  keys: Partial<Record<ServiceId, string>>;
  voices: Partial<Record<ServiceId, string>>;
  mine?: Partial<Record<ServiceId, Kept[]>>;
}
export async function loadVoice(): Promise<VoiceConfig> {
  const saved = await getSetting<VoiceConfig>('voiceService', { provider: 'edge', keys: {}, voices: {} });
  // A service that is no longer offered may still be saved. The built-in voice takes its place.
  const keys = Object.fromEntries(Object.entries(saved.keys).filter(([id]) => id in SERVICES)) as VoiceConfig['keys'];
  return { ...saved, keys, provider: saved.provider in SERVICES ? saved.provider : 'edge' };
}
/** Sent on the window after the service changes, so the player follows a change made in settings. */
export const VOICE_CHANGED = 'unfold:voice';
export const saveVoice = async (config: VoiceConfig) => {
  await setSetting('voiceService', config);
  dispatchEvent(new CustomEvent(VOICE_CHANGED, { detail: config }));
};
export const choiceOf = (config: VoiceConfig, id: ServiceId): Choice => ({
  key: config.keys[id] ?? '', voice: config.voices[id] ?? '', model: SERVICES[id].model,
});
