import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icons';
import { Dialog, dismiss } from '../ui/Panels';
import { FaceArt, PICKS } from './Avatar';
import { startJob } from './jobs';
import { MAX_SECONDS, videoId, type Face, type Teacher } from './types';

const STYLES: [Face['style'], string][] = [['bauhaus', 'Shapes'], ['pixels', 'Pixels']];

/** Adds a teacher, or changes one. A new video is learned in the background, so this closes at once. */
export function TeacherEditor({ teacher, onSave, onClose }: { teacher?: Teacher; onSave(t: Teacher): Promise<void>; onClose(): void }) {
  const [url, setUrl] = useState(teacher?.video.url ?? '');
  const [name, setName] = useState(teacher?.name ?? '');
  const [face, setFace] = useState<Face>(teacher?.face ?? { style: 'bauhaus', pick: 0 });
  const id = videoId(url), kept = !!teacher && id === teacher.video.id;
  // A deleted transcript has to be fetched again, even from the same video.
  const same = kept && !!teacher.transcript.text;
  const video = useRef<HTMLInputElement>(null);
  // With something to fetch, the address has the focus, so Enter does it. The dialog is open by now.
  useEffect(() => { if (!teacher?.transcript.text) video.current?.focus(); }, []);
  const ready = !!id && !!name.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const form = e.currentTarget, now = Date.now();
    const who = { id: teacher?.id ?? crypto.randomUUID(), name: name.trim(), face, createdAt: teacher?.createdAt ?? now };
    if (same) await onSave({ ...teacher, ...who, updatedAt: now });
    else void startJob({ ...who, url: url.trim() });
    dismiss(form.closest('dialog')!);
  };

  return (
    <Dialog title={teacher ? `Edit ${teacher.name}` : 'New teacher'} className="teacher-editor" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="sitter">
          <FaceArt name={name} face={face} size={96} live interactive />
        </div>

        <label className="line">
          YouTube video
          <input ref={video} type="url" inputMode="url" value={url} placeholder="https://youtube.com/watch?v=…" onChange={(e) => { setUrl(e.target.value); }} />
          <small data-bad={url && !id ? '' : undefined}>{url && !id ? 'That is not a YouTube video address.' : `Up to ${MAX_SECONDS / 60} minutes, with captions and one person talking.`}</small>
        </label>
        <label className="line">
          Name
          <input type="text" value={name} maxLength={30} placeholder="What you call them" onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="faces">
          <legend>Face</legend>
          {STYLES.map(([style, label]) => (
            <div key={style}>
              <span>{label}</span>
              {Array.from({ length: PICKS }, (_, pick) => (
                <button type="button" key={pick} aria-label={`${label} face ${pick + 1}`} aria-pressed={face.style === style && face.pick === pick} onClick={() => setFace({ style, pick })}>
                  <FaceArt name={name} face={{ style, pick }} size={44} />
                </button>
              ))}
            </div>
          ))}
        </fieldset>
        <button type="submit" className="btn primary" disabled={!ready}>
          {!same && <Icon name="play" size={13} />}
          {same ? 'Save' : kept ? 'Fetch transcript' : teacher ? 'Learn from this video' : 'Create teacher'}
        </button>
      </form>
    </Dialog>
  );
}
