/**
 * What a video is, before anything expensive is asked: title and channel from YouTube's oEmbed,
 * length from the embedded player. No key and nothing downloaded.
 */
import { MAX_SECONDS, PipelineError, type Video } from './types';

const PLAYER = 'https://www.youtube-nocookie.com';
const WAIT = 15_000;
const UNSEEN = 'That video cannot be opened: it is private, removed, or does not allow embedding. Choose another one.';

export interface PlayerFacts { seconds: number; live: boolean; playable: boolean }
export interface Info { duration?: number; videoData?: { isLive?: boolean; isPlayable?: boolean }; playerState?: number }

/** What the player has said so far, or null while it has not said enough. */
export function playerFacts(info: Info, failed: boolean): PlayerFacts | null {
  const live = !!info.videoData?.isLive, playable = !failed && info.videoData?.isPlayable !== false;
  const seconds = Math.ceil(info.duration ?? 0);
  return !playable || live || seconds > 0 ? { seconds, live, playable } : null;
}

/** Refuses what may not be learned from. A length of nothing is a stream, or one not out yet. */
export function checkFacts({ seconds, live, playable }: PlayerFacts) {
  if (!playable) throw new PipelineError(UNSEEN);
  if (live || !seconds) throw new PipelineError('That video is live, not out yet, or its length cannot be read. Choose a finished one.');
  if (seconds > MAX_SECONDS) throw new PipelineError(`That video is longer than ${MAX_SECONDS / 60} minutes. Choose a shorter one.`);
}

/**
 * Loads the player out of sight and listens to what it reports. These are the messages YouTube's
 * IFrame Player API is built on; its script is not loaded, so no outside code runs beside the keys.
 */
function ask(id: string, signal: AbortSignal): Promise<PlayerFacts> {
  return new Promise((done, stop) => {
    const frame = document.createElement('iframe');
    frame.title = 'Checking the video';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:200px;border:0';
    frame.src = `${PLAYER}/embed/${id}?enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;

    let info: Info = {}, failed = false, hello = 0;
    const finish = (then: () => void) => {
      clearInterval(hello);
      clearTimeout(deadline);
      removeEventListener('message', hear);
      signal.removeEventListener('abort', aborted);
      frame.remove();
      then();
    };
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || e.origin !== PLAYER || typeof e.data !== 'string') return;
      let said: { event?: string; info?: unknown };
      try {
        said = JSON.parse(e.data) as typeof said;
      } catch {
        return;
      }
      if (said.event === 'onError') failed = true;
      else if (said.info && typeof said.info === 'object') info = { ...info, ...(said.info as Info) };
      const facts = playerFacts(info, failed);
      if (facts) finish(() => done(facts));
    };
    const aborted = () => finish(() => stop(signal.reason));
    // A stream never gets a length, so what was heard by the end still counts.
    const deadline = setTimeout(() => finish(() => (info.videoData
      ? done({ seconds: 0, live: false, playable: !failed })
      : stop(new PipelineError('YouTube did not answer. Check your internet connection and try again.')))), WAIT);
    addEventListener('message', hear);
    signal.addEventListener('abort', aborted, { once: true });
    frame.onload = () => {
      hello = window.setInterval(() => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), PLAYER), 250);
    };
    document.body.append(frame);
  });
}

export async function lookUp(id: string, url: string, signal: AbortSignal, player = ask): Promise<Video> {
  const page = `https://www.youtube.com/watch?v=${id}`;
  let res: Response;
  try {
    res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(page)}`, { signal });
  } catch {
    signal.throwIfAborted();
    throw new PipelineError('YouTube could not be reached. Check your internet connection and try again.');
  }
  if (res.status === 429) throw new PipelineError('YouTube asks us to slow down. Try again in a few minutes.');
  if (!res.ok) throw new PipelineError(res.status >= 500 ? 'YouTube is having trouble. Try again in a minute.' : UNSEEN);
  const said = (await res.json()) as { title?: string; author_name?: string };
  signal.throwIfAborted();
  const facts = await player(id, signal);
  checkFacts(facts);
  return { id, url, title: said.title ?? '', channel: said.author_name ?? '', seconds: facts.seconds };
}
