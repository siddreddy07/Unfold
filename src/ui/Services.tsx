import { useEffect, useState } from 'react';
import { loadConfig, PROVIDERS, usableKey } from '../ai/providers';
import { report } from '../ai/trace';
import { HELPED } from '../ai/tts';
import { copyStart, forget, status } from './Helper';
import { Icon, ProviderMark, Tip } from './Icons';
import './services.css';

/** `command` says the start command would bring it back. */
/** `spare` is something not needed for drawing or explaining, so its being off is not a fault. */
interface Service { name: string; up: boolean; says: string; command?: boolean; spare?: boolean; icon?: 'sound' | 'captions'; mark?: string }

/** Who draws. OpenCode has to be running; with anyone else, all there is to have is the key. */
async function drawing(): Promise<Service> {
  const { provider, keys } = await loadConfig();
  const key = keys[provider]?.trim(), mark = PROVIDERS[provider].name, name = `Drawing with ${mark}`;
  if (!usableKey(provider, key)) return { name, mark, up: false, says: 'no key, add it in Settings' };
  if (provider !== 'opencode') return { name, mark, up: true, says: 'key set' };
  const up = await fetch(`${PROVIDERS.opencode.base}/api/model`, { headers: { authorization: `Basic ${btoa(`opencode:${key}`)}` }, signal: AbortSignal.timeout(5000) })
    .then((res) => res.ok, () => false);
  return { name, mark, up, says: up ? 'running' : 'off', command: !up };
}

async function look(): Promise<Service[]> {
  forget('voice');
  forget('captions');
  const [voice, captions, draw] = await Promise.all([status('voice'), status('captions'), drawing()]);
  const helper = (name: string, icon: 'sound' | 'captions', on: boolean): Service => ({ name, icon, up: on, says: on ? 'running' : 'off', command: !on });
  return [helper('Voice', 'sound', voice.is === 'on'), captions.is === 'on'
    ? helper('YouTube words', 'captions', true)
    : { name: 'YouTube words', icon: 'captions', up: false, spare: true, says: 'off, only needed for Creases' }, draw];
}

/**
 * On the board, for someone who has set up: three small icons, each with a green or red dot, and one copy
 * button while the start command would bring something back. Looked at when the board opens and on coming back to
 * it. No timer asks.
 */
export function Services() {
  const [all, setAll] = useState<Service[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // Someone who never set it up is not asked for it: no refused connections, no permission prompt.
    if (!localStorage.getItem(HELPED) || !localStorage.getItem('unfold.toured')) return;
    let gone = false;
    const check = () => void look().then((all) => { if (!gone) setAll(all); }).catch((error) => report('App', 'checking what is running', error));
    check();
    addEventListener('focus', check);
    return () => { gone = true; removeEventListener('focus', check); };
  }, []);

  if (!all.length) return null;
  const copy = () => void copyStart()
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })
    .catch((error) => report('App', 'copying a setup command', error));
  return (
    <div className="running" role="group" aria-label="What is running" onMouseDown={(e) => e.preventDefault()}>
      {copied && <span className="running-copied" role="status">Copied. Run it, keep it open.</span>}
      {all.map((s) => {
        const says = `${s.name}: ${s.says}`;
        return (
          <span key={s.name} className="running-one" role="img" tabIndex={0} aria-label={says} data-up={s.up || undefined} data-spare={s.spare || undefined}>
            {s.mark ? <ProviderMark name={s.mark} size={15} /> : <Icon name={s.icon!} size={15} />}
            <i aria-hidden="true" />
            <Tip name={says} />
          </span>
        );
      })}
      {/* Said once for all of them: the one command starts whatever of the helper is off. */}
      {all.some((s) => s.command) && (
        <button type="button" aria-label="Copy start command" onClick={copy}>
          <Icon name={copied ? 'check' : 'copy'} size={15} />
          <Tip name="Copy start command" />
        </button>
      )}
    </div>
  );
}
