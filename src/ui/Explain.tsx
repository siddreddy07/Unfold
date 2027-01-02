import { count } from '../pulse';
import { Fragment, useEffect, useRef, useState } from 'react';
import { explain, narrator } from '../ai/explain';
import { timed } from '../ai/log';
import { only, plan, type Choice } from '../ai/scope';
import { loadVoice, SERVICES, VOICE_CHANGED, VOICES, type VoiceConfig } from '../ai/tts';
import { chooseVoice } from '../ai/voice';
import type { Editor } from '../editor/editor';
import { unionBounds } from '../shapes/geometry';
import { useCamera } from './camera';
import { isLinear, type El } from '../shapes/types';
import { getSetting, setSetting } from '../storage/db';
import type { Session } from '../storage/session';
import { Elapsed, Folds, Icon, Tip } from './Icons';
import { StartHelper } from './Helper';
import { VoiceSetup, type Tab } from './VoiceSetup';
import { useStore } from './hooks';

const RATES = [0.8, 1, 1.2];
/** Room the captions and controls take at the bottom. */
const ROOM = 230;

/** A question about which diagram to explain, valid while the board stays as it was. */
interface Ask { els: El[]; choices: Choice[] }

export function Explain({ editor, session }: { editor: Editor; session: Session }) {
  useStore(editor);
  useStore(narrator);
  /** The settings tab that is open, if any. */
  const [setup, setSetup] = useState<Tab>();
  const [ask, setAsk] = useState<Ask>();
  const [over, setOver] = useState(0);
  const [voices, setVoices] = useState(false);
  const [voiceAi, setVoiceAi] = useState<VoiceConfig>();
  useEffect(() => {
    void loadVoice().then(setVoiceAi);
    // The sentence is said again by whoever was just chosen.
    const changed = (e: Event) => { setVoiceAi((e as CustomEvent<VoiceConfig>).detail); narrator.setVoice(narrator.voice); };
    addEventListener(VOICE_CHANGED, changed);
    return () => removeEventListener(VOICE_CHANGED, changed);
  }, []);
  const scope = useRef<string[]>([]);
  /** The captions just copied, so the button can say so for a moment. */
  const [copied, setCopied] = useState('');
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(''), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const begin = (ids: string[], again = false) => {
    if (!session.board || editor.locked) return;
    scope.current = ids;
    setAsk(undefined);
    // Handles and panels would sit on top of the lesson.
    editor.selection = new Set();
    editor.emit();
    void explain(editor, session.board.id, ids, () => setSetup('ai'), again);
  };
  const open = () => {
    if (editor.locked) return;
    const next = plan(editor.elements, editor.selection);
    if (!next) return;
    if ('go' in next) return begin(next.go);
    // Keep every diagram clear of the list, which grows with the number of choices.
    editor.fit(0, Math.min(310, 66 + next.ask.length * 42) + 30);
    setOver(0);
    setAsk({ els: editor.elements, choices: next.ask });
  };
  // The key handler is attached once, so it reads the latest of these through here.
  const live = useRef({ ask, begin, open, voices });
  live.current = { ask, begin, open, voices };

  useEffect(() => {
    void getSetting('narration', { muted: false, rate: 1, voice: VOICES[0][0] }).then((s) => { Object.assign(narrator, s); chooseVoice(s.voice); narrator.emit(); });
  }, []);
  const remember = () => void setSetting('narration', { muted: narrator.muted, rate: narrator.rate, voice: narrator.voice });
  const mute = () => { narrator.setMuted(!narrator.muted); remember(); };
  const faster = () => { narrator.setRate(RATES[(RATES.indexOf(narrator.rate) + 1) % RATES.length]); remember(); };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (at.closest('input, textarea, select') || document.querySelector('dialog:modal') || editor.editing || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase(), on = narrator.status !== 'off', { ask } = live.current;
      const take = (fn: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) fn(); };
      if (ask) {
        const choice = ask.choices[key === 'enter' ? 0 : Number(key) - 1];
        if (key === 'escape') return take(() => setAsk(undefined));
        if (choice) return take(() => live.current.begin(choice.ids));
        return;
      }
      if (key === 'x' && !on && plan(editor.elements, editor.selection)) return take(() => live.current.open());
      if (!on) return;
      // Escape shuts the voice list before it shuts the lesson.
      if (key === 'escape') return take(() => (live.current.voices ? setVoices(false) : narrator.close()));
      // A player button reached with Tab keeps its own Space. A mouse click never focuses one.
      if (key === ' ' && at.closest('.captions button')) return;
      if (key === ' ' || key === 'k') return take(() => narrator.toggle());
      // With shapes selected, the arrows still move them.
      if ((key === 'arrowleft' || key === 'arrowright') && !editor.selection.size) return take(() => narrator.step(key === 'arrowleft' ? -1 : 1));
      if (key === 'm') return take(mute);
      if (key === 's') return take(faster);
    };
    addEventListener('keydown', down, true);
    return () => removeEventListener('keydown', down, true);
  }, [editor]);

  const { status, cue, index, at } = narrator;
  const on = status !== 'off';
  useEffect(() => {
    // Another board, or a cleared one, ends the lesson. A changed board makes the question stale.
    if (on && (narrator.board !== editor.opened || !editor.elements.length)) narrator.close();
    if (ask && (ask.els !== editor.elements || editor.locked)) setAsk(undefined);
  });

  const spots = on && cue ? editor.elements.filter((e) => cue.targets.includes(e.id) && !isLinear(e)) : [];
  // A big diagram is looked at closer, following what is being said.
  const diagram = on ? only(editor.elements, scope.current) : [];
  useCamera(editor, on, `${index}|${cue?.targets.join() ?? ''}`, spots, diagram, ROOM);

  // A lesson counts once, when it first plays.
  const heard = useRef(false);
  useEffect(() => {
    if (!on) heard.current = false;
    else if (status === 'playing' && !heard.current) {
      heard.current = true;
      count('explain');
      count(`voice:${voiceAi?.provider ?? 'edge'}`);
    }
  }, [on, status, voiceAi]);

  /** Who speaks, shown beside who wrote. */
  const speaker = !voiceAi || voiceAi.provider === 'edge' ? 'Edge' : SERVICES[voiceAi.provider].name;

  const captions = narrator.complete ? timed(narrator.cues.map((c) => c.text)) : '';
  const copy = () => void navigator.clipboard.writeText(captions).then(() => setCopied(captions)).catch(() => {});
  const paused = status !== 'playing', total = narrator.cues.length, writing = on && status !== 'error' && !narrator.complete;
  /** What the current sentence is about, in the board's own words. */
  const topic = editor.elements.filter((e) => cue?.targets.includes(e.id)).map((e) => e.text).join(' → ') || 'The big picture';

  /** A shape or group of shapes, as a rectangle on the screen. */
  const frame = (els: El[], pad: number) => {
    const b = unionBounds(els);
    if (!b) return undefined;
    const p = editor.toScreen({ x: b.x, y: b.y }), z = editor.view.zoom;
    return { translate: `${p.x - pad}px ${p.y - pad}px`, width: b.w * z + pad * 2, height: b.h * z + pad * 2 };
  };

  return (
    <>
      {!on && !ask && !editor.locked && !!plan(editor.elements, editor.selection) && (
        <button className="explain-start" aria-keyshortcuts="x" onClick={open}>
          <Icon name="play" size={12} />Explain<kbd aria-hidden="true">X</kbd>
          <Tip name="Explain out loud" />
        </button>
      )}

      {ask && (
        <>
          {ask.choices.map((c, i) => !c.all && (
            <button key={i} className="part" data-over={over === i || undefined} aria-hidden="true" tabIndex={-1}
              style={frame(ask.els.filter((e) => c.ids.includes(e.id)), 14 + (i % 2) * 6)} onPointerEnter={() => setOver(i)} onClick={() => begin(c.ids)}>
              <b>{i + 1}</b>
            </button>
          ))}
          <section className="choose" aria-label="What should I explain?">
            <header>
              <h2>What should I explain?</h2>
              <button aria-label="Cancel" title="Cancel (Esc)" onClick={() => setAsk(undefined)}><Icon name="close" size={15} /></button>
            </header>
            <ol>
              {ask.choices.map((c, i) => (
                <li key={i}>
                  <button data-over={over === i || undefined} onPointerEnter={() => setOver(i)} onFocus={() => setOver(i)} onClick={() => begin(c.ids)}>
                    <kbd>{i + 1}</kbd><span>{c.title}</span><small>{c.detail}</small>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      {spots.map((e) => <span key={e.id} className="spot lesson" aria-hidden="true" style={frame([e], 8)} />)}

      {on && (
        <section className="captions" aria-label="Explanation">
          <div className="subs">
            {status === 'error' ? (
              <div className="caption-error" role="alert">
                <p>{narrator.message}</p>
                <div>{narrator.offers.map((o) => <button key={o.label} onClick={o.run}>{o.label}</button>)}</div>
              </div>
            ) : cue && (
              <>
                {(narrator.message || narrator.noVoice) && <p className="caption-note">{narrator.message || narrator.noVoice}</p>}
                {/voice helper is not running/.test(narrator.noVoice ?? '') && <StartHelper />}
                <p className="caption" key={index} aria-live={narrator.muted || narrator.noVoice ? 'polite' : 'off'}>
                  <span className="line">
                    {[...cue.text.matchAll(/(\S+)(\s*)/g)].map((w) => (
                      <Fragment key={w.index}><span data-word={w.index + w[0].length <= at ? 'said' : w.index <= at ? 'now' : 'next'}>{w[1]}</span>{w[2]}</Fragment>
                    ))}
                  </span>
                </p>
              </>
            )}
          </div>

          {/* Mouse clicks leave focus alone, so Space stays play and pause. */}
          <div className={cue ? 'lesson-dock' : 'lesson-dock brief'} onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}>
            <div className="now">
              <Folds wrote={narrator.who || 'Groq'} speaks={speaker} silent={narrator.muted || !!narrator.noVoice}
                value={status === 'writing' ? undefined : total ? (index + (cue ? at / cue.text.length : 0)) / total : 0} />
              <div className="about">
                <b>{status === 'writing' ? 'Writing the script' : status === 'error' ? 'Could not explain' : topic}</b>
                <small>
                  {status === 'writing' ? (narrator.as ? `Like ${narrator.as}` : 'In simple English')
                    : cue && <><span className="count">Step {index + 1} of {total}{narrator.complete ? '' : '+'}</span>{status === 'paused' && ' · Paused'}{status === 'ended' && ' · Finished'}{narrator.saved !== undefined && (narrator.saved ? ' · Saved audio' : ' · New audio')}{narrator.as && ` · Like ${narrator.as}`}</>}
                  {/* Outside the choice above, so the clock does not start again when the first caption arrives. */}
                  {writing && <Elapsed />}
                </small>
              </div>
            </div>

            {cue && (
              <div className="transport">
                <button aria-label="Previous sentence" disabled={!index} onClick={() => narrator.step(-1)}><Icon name="back" size={17} /><Tip name="Back" keys="←" /></button>
                <button className="play" aria-label={status === 'ended' ? 'Play again' : paused ? 'Play' : 'Pause'} onClick={() => narrator.toggle()}>
                  <Icon name={paused ? 'play' : 'pause'} size={18} /><Tip name={paused ? 'Play' : 'Pause'} keys="Space" />
                </button>
                <button aria-label="Next sentence" disabled={index >= total - 1} onClick={() => narrator.step(1)}><Icon name="forward" size={17} /><Tip name="Next" keys="→" /></button>
              </div>
            )}

            <div className="extras">
              {cue && (
                <>
                  <button aria-label={narrator.muted ? 'Unmute' : 'Mute'} aria-pressed={narrator.muted} onClick={mute}>
                    <Icon name={narrator.muted ? 'mute' : 'sound'} size={17} /><Tip name={narrator.muted ? 'Unmute' : 'Mute'} keys="M" />
                  </button>
                  <button className="rate" onClick={faster}>{narrator.rate}×<Tip name="Speed" keys="S" /></button>
                  {/* Only the built-in voices are changed from here. A service's voice is chosen in Settings. */}
                  {voiceAi?.provider === 'edge' && (
                    <VoiceMenu value={narrator.voice || VOICES[0][0]} open={voices} onOpen={setVoices}
                      onService={() => { narrator.pause(); setSetup('voice'); }}
                      onPick={(id) => { chooseVoice(id); narrator.setVoice(id); remember(); }} />
                  )}
                  <button aria-label={copied === captions && copied ? 'Captions copied' : 'Copy captions'} disabled={!captions} onClick={copy}>
                    <Icon name={copied === captions && copied ? 'check' : 'copy'} size={16} /><Tip name={copied === captions && copied ? 'Copied' : 'Copy captions'} />
                  </button>
                  <button aria-label="Rewrite" disabled={!narrator.complete} onClick={() => begin(scope.current, true)}><Icon name="refresh" size={16} /><Tip name="Improve script" /></button>
                </>
              )}
              {/* While the AI is still writing, closing also cancels the request. */}
              {writing
                ? <button className="stop" aria-keyshortcuts="Escape" onClick={() => narrator.close()}><i />Stop<kbd aria-hidden="true">Esc</kbd></button>
                : <button className="shut" aria-label="Close explanation player" onClick={() => narrator.close()}><Icon name="close" size={16} /><Tip name="Close" keys="Esc" /></button>}
            </div>
          </div>
        </section>
      )}
      {setup && <VoiceSetup start={setup} onClose={() => setSetup(undefined)} />}
    </>
  );
}

/** "Ava (US)" as its two parts. */
const voiceParts = (name: string) => /^(.*) \((.*)\)$/.exec(name)!.slice(1);

/** The built-in voices, in a list that opens upwards out of the player. */
function VoiceMenu({ value, open, onOpen, onPick, onService }: { value: string; open: boolean; onOpen(open: boolean): void; onPick(id: string): void; onService(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) onOpen(false); };
    addEventListener('pointerdown', away, true);
    return () => { removeEventListener('pointerdown', away, true); onOpen(false); };
  }, [open, onOpen]);
  const name = voiceParts((VOICES.find(([id]) => id === value) ?? VOICES[0])[1])[0];

  return (
    <div className="voices" ref={box}>
      <button className="voice" aria-label={`Voice: ${name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => onOpen(!open)}>
        <i>{name[0]}</i>{name}<Icon name="chevron" size={12} />
      </button>
      {open && (
        <div role="menu" aria-label="Voice">
          {VOICES.map(([id, full]) => {
            const [who, where] = voiceParts(full);
            return (
              <button key={id} role="menuitemradio" aria-checked={id === value} onClick={() => { onOpen(false); if (id !== value) onPick(id); }}>
                <i>{who[0]}</i><span>{who}<small>{where}</small></span>{id === value && <Icon name="check" size={15} />}
              </button>
            );
          })}
          <button role="menuitem" onClick={() => { onOpen(false); onService(); }}>
            <i>+</i><span>Other services<small>Set up in Settings</small></span>
          </button>
        </div>
      )}
    </div>
  );
}

/** Are these shapes on screen, clear of the notch above and the captions below? */
