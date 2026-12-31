import { useEffect, useRef, useState } from 'react';
import { narrator } from '../ai/explain';
import { usableKey, withTyped } from '../ai/providers';
import { choiceOf, CREDIT_LASTS, edge, keptName, loadVoice, MAX_KEPT, MOODS, saveVoice, SERVICES, usableVoice, VOICES, type Kept, type ServiceId, type Speech, type Voice, type VoiceConfig } from '../ai/tts';
import { report } from '../ai/trace';
import { chooseVoice, marks } from '../ai/voice';
import { getSetting, setSetting } from '../storage/db';
import { Helper } from './Helper';
import { Icon, ProviderMark, Ring, Tip } from './Icons';
import './voice-panel.css';

const IDS: VoiceConfig['provider'][] = ['edge', ...(Object.keys(SERVICES) as ServiceId[])];
const SAMPLE = 'Why does this matter? Let us follow one request, step by step.';
const NARRATION = { muted: false, rate: 1, voice: VOICES[0][0] };
const EDGE: Voice[] = VOICES.map(([id, label]) => {
  const [, name, note = ''] = /^(.*?)(?: \((.*)\))?$/.exec(label)!;
  return { id, name, note };
});

/**
 * One voice sample at a time, only ever from something free: a service's ready-made recording (an
 * address), or speech whose words are followed (the Edge helper on this computer, or a recording of the
 * sample line kept in the app). No credits are spent.
 */
function useSample(failed: (message: string) => void) {
  const [state, setState] = useState<'idle' | 'making' | 'playing'>('idle');
  const [at, setAt] = useState(-1);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stop = () => {
    const now = audio.current;
    audio.current = null;
    now?.pause();
    if (now?.src.startsWith('blob:')) URL.revokeObjectURL(now.src);
    setState('idle');
    setAt(-1);
  };
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps

  const play = async (make: () => Promise<Speech | string>) => {
    stop();
    failed('');
    const sound = (audio.current = new Audio());
    setState('making');
    try {
      const made = await make();
      if (audio.current !== sound) return;
      if (typeof made === 'string') sound.src = made;
      else {
        const starts = marks(SAMPLE, made.words);
        sound.src = URL.createObjectURL(made.audio);
        sound.ontimeupdate = () => setAt(starts.findLast(([time]) => time <= sound.currentTime)?.[1] ?? 0);
      }
      sound.onended = stop;
      await sound.play();
      if (audio.current === sound) setState('playing');
    } catch (error) {
      if (audio.current !== sound) return;
      stop();
      report('Explain', 'playing a voice sample', error);
      failed(`${(error as Error).message}.`);
    }
  };
  return { state, at, play, stop };
}

/** A recording of the sample line that ships with the app. */
async function recorded(url: string, words: Speech['words']): Promise<Speech> {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error('That sample could not be loaded');
  return { audio: await reply.blob(), words };
}

/** Who speaks the explanations: the built-in voices, or a service with the person's own key. */
export function VoicePanel() {
  const [config, setConfig] = useState<VoiceConfig>();
  /** As last saved: the service in use is not always the one being looked at. */
  const [saved, setSaved] = useState<VoiceConfig>();
  const [edgeVoice, setEdgeVoice] = useState(VOICES[0][0]);
  /** The built-in voice as last saved, which is the one that speaks. */
  const [savedEdge, setSavedEdge] = useState(VOICES[0][0]);
  const [voices, setVoices] = useState<Voice[]>([]);
  /** The key may speak but not list voices, so an id has to be pasted. */
  const [unlisted, setUnlisted] = useState(false);
  const [status, setStatus] = useState('');
  const [left, setLeft] = useState<{ text: string; share?: number }>();
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const sample = useSample(setStatus);
  useEffect(() => {
    void loadVoice().then((c) => { setConfig(c); setSaved(c); });
    void getSetting('narration', NARRATION).then((s) => { if (VOICES.some(([v]) => v === s.voice)) { setEdgeVoice(s.voice); setSavedEdge(s.voice); } });
  }, []);

  const id = config && config.provider !== 'edge' ? config.provider : null;
  const service = id && SERVICES[id];
  const own = id ? choiceOf(config!, id) : null;

  /** The voices on offer and what the account has left. Both are free to ask, and a refusal is only shown. */
  const look = async (which: ServiceId, key: string, stale: () => boolean) => {
    const s = SERVICES[which];
    try {
      const found = await s.voices?.(key);
      if (found && !stale()) {
        setVoices(found);
        // The first will do until another is chosen.
        setConfig((now) => now && (now.voices[which] || !found.length ? now : { ...now, voices: { ...now.voices, [which]: found[0].id } }));
      }
    } catch (error) {
      if (!stale()) setUnlisted(true);
      report('Explain', `asking ${s.name} for its voices`, error);
      setStatus(`${(error as Error).message}.`);
    }
    await s.left?.(key).then((now) => stale() || setLeft(now)).catch((error) => report('Explain', `asking ${s.name} what is left`, error));
  };
  // Asked as soon as a whole key is pasted, after a short wait.
  const key = own?.key.trim() ?? '';
  useEffect(() => {
    setLeft(undefined);
    setVoices([]);
    setUnlisted(false);
    setStatus('');
    if (!id || !usableKey(id, key)) return;
    let old = false;
    const wait = setTimeout(() => void look(id, key, () => old), 500);
    return () => { old = true; clearTimeout(wait); };
  }, [id, key]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the tab is open the ring is kept true: the answer is asked for again once it has gone old.
  useEffect(() => {
    const left = id ? SERVICES[id].left : undefined;
    if (!left || !usableKey(id!, key)) return;
    let gone = false;
    // After one refusal it stops, so a key that may not ask does not fill the list of problems.
    const again = setInterval(() => void left(key).then((now) => gone || setLeft(now)).catch((error) => {
      clearInterval(again);
      report('Explain', 'asking what credit is left', error);
    }), CREDIT_LASTS + 1000);
    // An answer that arrives after the tab or key has changed is for the old one.
    return () => { gone = true; clearInterval(again); };
  }, [id, key]);

  if (!config || !saved) return null;
  const change = (patch: Partial<VoiceConfig>) => { sample.stop(); setConfig({ ...config, ...patch }); setStatus(''); };
  const name = service ? service.name : 'Edge';
  const listed: Voice[] = !service ? EDGE : service.stock ?? voices;
  const mine = (id && config.mine?.[id]) || [];
  // Saved ids can be picked like any other voice. One already offered is not shown twice.
  const saves = mine.filter((m) => !listed.some((v) => v.id === m.id));
  const offered: Voice[] = [...listed, ...saves.map((m) => ({ ...m, note: 'Saved by you' }))];
  const picked = own ? own.voice || (service!.stock?.[0].id ?? '') : edgeVoice;
  const chosen = offered.find((v) => v.id === picked);
  const pasted = chosen ? '' : picked;
  /** The voice that speaks now, marked on the service in use. With none chosen it is the first offered. */
  const speaking = config.provider !== saved.provider ? '' : id ? saved.voices[id] || listed[0]?.id : savedEdge;
  const pick = (voice: string) => {
    if (id) return change({ voices: { ...config.voices, [id]: voice } });
    sample.stop();
    setEdgeVoice(voice);
  };
  /** The saved ids are kept at once, without saving or switching anything else. */
  const keepList = async (list: Kept[], dropped?: string) => {
    if (!id) return;
    const lists = { ...saved.mine, [id]: list };
    // A removed voice is not left chosen.
    const without = (voices: VoiceConfig['voices']) => (dropped && voices[id] === dropped ? { ...voices, [id]: listed[0]?.id ?? '' } : voices);
    const next = { ...saved, mine: lists, voices: without(saved.voices) };
    try {
      await saveVoice(next);
      setSaved(next);
      setConfig((now) => now && { ...now, mine: lists, voices: without(now.voices) });
    } catch (error) {
      report('Explain', 'saving a voice id', error);
      setStatus(`${(error as Error).message}.`);
    }
  };
  const canKeep = !!id && usableVoice(pasted) && mine.length < MAX_KEPT;
  const keep = async () => {
    if (!canKeep) return;
    let voiceName = keptName(pasted), unnamed = false;
    if (service!.named && whole) {
      try { voiceName = await service!.named(key, pasted); } catch (error) { report('Explain', 'naming a saved voice', error); unnamed = true; }
    }
    await keepList([...mine, { id: pasted, name: voiceName }]);
    setStatus(unnamed ? `Voice saved. ${name} could not name it, so check the ID.` : 'Voice saved.');
  };

  const whole = !!id && usableKey(id, key);
  /** How to hear the chosen voice without spending anything, where there is a way. */
  const hear: (() => Promise<Speech | string>) | null = !service ? () => edge(SAMPLE, picked)
    : chosen?.words ? () => recorded(chosen.preview!, chosen.words!)
    : chosen?.preview ? () => Promise.resolve(chosen.preview!)
    : picked && (whole || service.stock) ? () => service.sample(key, picked)
    : null;
  const acts = !!service?.acts;
  /** The sample line with the word being said marked, where the sound is known to say it. */
  const followed = !service || !!chosen?.words;
  // Where a browser may not ask what is left, there is no ring to draw: an empty one would look spent.
  const unknown = !!service && !service.left;
  const credit = unknown ? `${name} does not show your balance here. See ${service.keys}` : left?.text;
  // In use as last saved. A service is neither saved nor used until the box holds a whole key.
  const inUse = config.provider === saved.provider, canUse = !inUse && (!service || whole);
  // Credit left is the ring itself. The free voice is a full one.
  const share = !service ? 1 : left?.share ?? 0;

  /** Save keeps what is filled in here. Use also makes this the service that speaks. */
  const save = async (use: boolean) => {
    if (id && !whole) return;
    setBusy(true);
    const next: VoiceConfig = {
      ...config, provider: use ? config.provider : saved.provider,
      keys: withTyped(saved.keys, config.keys),
      ...(id && { voices: { ...config.voices, [id]: own!.voice.trim() } }),
    };
    try {
      if (!id) {
        chooseVoice(edgeVoice);
        narrator.voice = edgeVoice;
        await setSetting('narration', { ...(await getSetting('narration', NARRATION)), voice: edgeVoice });
        setSavedEdge(edgeVoice);
      }
      await saveVoice(next);
      // The settings stay open either way: only the person closes them.
      setSaved(next);
      setStatus(use ? `In use. ${name} speaks now.` : inUse ? 'Saved.' : `Saved. Press Use to speak with ${name}.`);
    } catch (error) {
      report('Explain', 'saving the voice service', error);
      setStatus(`${(error as Error).message}.`);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(false); }}>
      <div className="services" role="group" aria-label="Who speaks" style={{ '--at': IDS.indexOf(config.provider), '--n': IDS.length } as React.CSSProperties}>
        {IDS.map((x) => (
          <button type="button" key={x} aria-pressed={x === config.provider} onClick={() => change({ provider: x })}>
            <ProviderMark name={x === 'edge' ? 'Edge' : SERVICES[x].name} size={15} />
            <b>{x === 'edge' ? 'Edge' : SERVICES[x].name}</b>
            {x === saved.provider ? <small className="used"><Icon name="check" size={11} />In use</small>
              : <small>{x === 'edge' ? 'Free' : saved.keys[x] ? 'Key saved' : 'Your key'}</small>}
          </button>
        ))}
      </div>

      <div className="voice-pick">
        <section className="voice-stage" data-playing={sample.state === 'playing' || undefined} aria-label="Sample">
          <div className="orb" data-unknown={(unknown && sample.state !== 'making') || undefined} role={credit ? 'img' : undefined} aria-label={credit} tabIndex={credit ? 0 : undefined}>
            <Ring name={name} size={56} value={sample.state === 'making' ? undefined : share} />
            {credit && <Tip name={credit} />}
          </div>
          <p className="left">{!service ? 'Free, no key' : whole ? name : 'Add a key to begin'}</p>
          {followed ? (
            <p className="line">
              {[...SAMPLE.matchAll(/(\S+)(\s*)/g)].map((w) => (
                <span key={w.index}><span data-now={(sample.at >= w.index && sample.at < w.index + w[0].length) || undefined}>{w[1]}</span>{w[2]}</span>
              ))}
            </p>
          ) : (
            // A ready-made recording says its own words, so the voice is named instead.
            <p className="line">{chosen?.name ?? (pasted ? 'Your voice' : 'Two voices')}<small>{chosen ? chosen.note : pasted || 'appear once your key is in'}</small></p>
          )}
          <button type="button" className="hear" disabled={!hear} onClick={() => (sample.state === 'idle' ? hear && void sample.play(hear) : sample.stop())}>
            <Icon name={sample.state === 'idle' ? 'play' : 'pause'} size={14} />
            {sample.state === 'making' ? 'Getting it' : sample.state === 'playing' ? 'Stop' : 'Hear a sample'}
          </button>
          <div className="moods" role="list" aria-label="Moods">
            {MOODS.map((m) => <span role="listitem" key={m} data-on={acts || undefined}>{m}</span>)}
          </div>
        </section>

        <div className="choices" key={config.provider}>
          {!service && (
            <>
              <p className="about">Free, through the Unfold helper on your computer. Without it, lessons play as captions. Sentences go to Microsoft.</p>
              <Helper kind="voice" />
            </>
          )}
          {id && service && own && (
            <>
              <div className="field">
                <span className="label-row">
                  <label htmlFor="tts-key">{name} API key</label>
                  <a href={`https://${service.keys}`} target="_blank" rel="noreferrer">Create a key</a>
                </span>
                <span className="secret">
                  <input id="tts-key" type={shown ? 'text' : 'password'} value={own.key} autoComplete="off" spellCheck={false} onChange={(e) => change({ keys: { ...config.keys, [id]: e.target.value } })} />
                  <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
                </span>
              </div>
            </>
          )}

          <div className="voice-list" data-two={!service || undefined} role="radiogroup" aria-label="Voice">
            {listed.map((v) => (
              <button type="button" role="radio" key={v.id} aria-label={v.id === speaking ? `${v.name}, in use` : v.name} aria-checked={v.id === picked} onClick={() => pick(v.id)}>
                <i>{v.name[0]}</i><span>{v.name}{v.id === speaking && <small className="used"><Icon name="check" size={11} />In use</small>}<small>{v.note}</small></span>
              </button>
            ))}
            {service?.voices && !voices.length && !unlisted && <p className="about">{whole ? 'Looking for voices…' : 'Your voices appear once the key is in.'}</p>}
          </div>

          {service && (
            <div className="field">
              <span className="label-row">
                <label htmlFor="tts-voice">{unlisted ? 'Voice ID (this key cannot list voices)' : 'Or another voice, by its ID'}</label>
                {pasted && pasted === speaking && <small className="used"><Icon name="check" size={11} />In use</small>}
                <a href={`https://${service.browse}`} target="_blank" rel="noreferrer">Browse voices</a>
              </span>
              <span className="secret">
                <input id="tts-voice" value={pasted} placeholder={mine.length >= MAX_KEPT ? `${MAX_KEPT} saved. Remove one to add another` : service.stock ? 'Paste a voice ID, like aura-2-zeus-en' : 'Paste a voice ID'} spellCheck={false}
                  onChange={(e) => pick(e.target.value.trim() || offered[0]?.id || '')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void keep(); } }} />
                <button type="button" disabled={!canKeep} onClick={() => void keep()}>Save voice</button>
              </span>
              {saves.length > 0 && (
                <div className="kept" role="group" aria-label="Your saved voices">
                  {saves.map((m) => (
                    <span key={m.id} data-on={m.id === picked || undefined}>
                      <button type="button" aria-pressed={m.id === picked} aria-label={m.id === speaking ? `${m.name}, in use` : m.name} title={m.id} onClick={() => pick(m.id)}>{m.id === speaking && <Icon name="check" size={11} />}{m.name}</button>
                      <button type="button" aria-label={`Remove ${m.name}`} onClick={() => void keepList(mine.filter((x) => x.id !== m.id), m.id)}><Icon name="close" size={11} /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <footer>
        <p className="status-line" role="status">{status || (!service ? '' : own!.key && !whole ? 'That is not a whole key. Paste all of it.' : <span className="note"><ProviderMark name={name} size={14} />Spoken lessons use credits. Key stays here.</span>)}</p>
        <span className="acts">
          <button className={canUse ? 'second' : 'primary'} disabled={busy || (!!service && !whole)}>Save</button>
          <button type="button" className={canUse ? 'primary' : 'second'} disabled={busy || !canUse} onClick={() => void save(true)}>{inUse ? 'In use' : 'Use'}</button>
        </span>
      </footer>
    </form>
  );
}
