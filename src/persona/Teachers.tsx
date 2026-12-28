import { useEffect, useState } from 'react';
import { Icon, Tip } from '../ui/Icons';
import { Helper } from '../ui/Helper';
import { Dialog } from '../ui/Panels';
import { FaceArt, LearningArt } from './Avatar';
import { StyleSection } from './Card';
import { TeacherEditor } from './Editor';
import { addVideo, cancelJob, restyle, SAYS, startJob, watchJobs, type Job } from './jobs';
import { MiniSeats } from './MiniSeats';
import { RulesSection } from './Rules';
import { dropVideo, patchTeacher, pickTeacher, removeTeacher, saveTeacher, watchRoster, type Roster } from './store';
import { MAX_TEACHERS, type Teacher } from './types';

export function Teachers({ onClose }: { onClose(): void }) {
  const [roster, setRoster] = useState<Roster>();
  /** The teacher being edited, or 'new'. */
  const [editing, setEditing] = useState<Teacher | 'new'>();
  const [deleting, setDeleting] = useState('');
  const [problem, setProblem] = useState('');
  const [jobs, setJobs] = useState<readonly Job[]>([]);

  const run = (job: Promise<Roster>) => job.then(setRoster).catch((e: Error) => setProblem(e.message));
  useEffect(() => watchRoster(setRoster), []);
  useEffect(() => watchJobs(setJobs), []);
  if (!roster) return null;

  const { teachers, picked } = roster;
  const chosen = teachers.find((t) => t.id === picked);
  const job = jobs.find((j) => j.id === chosen?.id);
  // Someone still being learned holds a seat too.
  const coming = jobs.filter((j) => !teachers.some((t) => t.id === j.id));
  const taken = teachers.length + coming.length;

  return (
    <Dialog title="Creases" className="teacher-room" onClose={onClose}>
    <div className="teachers">
      <MiniSeats teachers={teachers} coming={coming} jobs={jobs} picked={picked} onPick={(id) => void run(pickTeacher(id))} onAdd={() => setEditing('new')} />
      <p className="lead">{chosen ? `Explain on your board now talks like ${chosen.name}. Choose them again to go back to the usual way.` : 'A Crease is one person’s way of teaching, learned from a video of theirs. With one chosen, Explain talks the way they do.'}</p>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <Helper kind="captions" />

      <ul className="seats" aria-label="Your Creases">
        {Array.from({ length: MAX_TEACHERS }, (_, i) => {
          const t = teachers[i];
          const job = t ? jobs.find((j) => j.id === t.id) : coming[i - teachers.length];
          if (!t && job) {
            return (
              <li key={job.id} className="seat">
                <div className="choose-teacher">
                  <span className="portrait">{job.problem ? <FaceArt name={job.name} face={job.face} size={88} interactive /> : <LearningArt name={job.name} face={job.face} size={88} stage={job.stage} />}</span>
                  <b>{job.name}</b>
                  {job.problem ? (
                    <>
                      <p className="failed" role="alert">{job.problem}</p>
                      <div className="again-row">
                        <button className="btn" onClick={() => void startJob(job)}>Try again</button>
                        <button className="btn" onClick={() => cancelJob(job.id)}>Remove</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="stage-now" role="status">{SAYS[job.stage]}</span>
                      <button className="btn" style={{ marginTop: 'auto' }} onClick={() => cancelJob(job.id)}>Stop</button>
                    </>
                  )}
                </div>
              </li>
            );
          }
          if (!t) {
            return (
              <li key={i} className="seat free">
                {/* Only the first free seat asks, so the page has one thing to do. */}
                <button onClick={() => setEditing('new')} disabled={i > taken}>
                  <Icon name="plus" size={22} />
                  <span>{i === taken ? 'Add a Crease' : 'Free seat'}</span>
                </button>
              </li>
            );
          }
          const on = t.id === picked;
          return (
            <li key={t.id} className="seat" data-on={on || undefined}>
              <button className="choose-teacher" aria-pressed={on} onClick={() => void run(pickTeacher(on ? '' : t.id))}>
                <span className="portrait">{job && !job.problem ? <LearningArt name={t.name} face={t.face} size={88} stage={job.stage} /> : <FaceArt name={t.name} face={t.face} size={88} live={on} interactive />}</span>
                <b>{t.name}</b>
                <small className={job?.problem ? 'failed' : undefined}>{job ? job.problem || SAYS[job.stage] : t.video.title}</small>
                <span className="state">{on ? <><Icon name="check" size={13} />Teaching you</> : 'Choose'}</span>
              </button>
              {deleting === t.id ? (
                <div className="sure">
                  <p>Delete {t.name}?</p>
                  <div>
                    <button className="btn danger" onClick={() => { setDeleting(''); cancelJob(t.id); void run(removeTeacher(t.id)); }}>Delete</button>
                    <button className="btn" autoFocus onClick={() => setDeleting('')}>Keep</button>
                  </div>
                </div>
              ) : (
                <div className="tools">
                  <button aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}><Icon name="edit" size={15} /><Tip name="Edit" /></button>
                  <button aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t.id)}><Icon name="trash" size={15} /><Tip name="Delete" /></button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {chosen && (
        <StyleSection key={chosen.id + chosen.video.id} teacher={chosen} reading={job?.stage === 'style' && !job.problem}
          fetching={job && job.stage !== 'style' && !job.problem ? SAYS[job.stage] : undefined}
          problem={job?.problem} needsKey={job?.needsKey} onRead={() => void restyle(chosen)} onAdd={(url) => void addVideo(chosen, url)}
          onDrop={(id) => { cancelJob(chosen.id); void run(dropVideo(chosen.id, id)); }}
          onChange={(card) => void run(patchTeacher(chosen.id, { card }))} onFetch={() => setEditing(chosen)}
          onForget={() => { cancelJob(chosen.id); void run(patchTeacher(chosen.id, { transcript: { ...chosen.transcript, text: '' } })); }} />
      )}
      {chosen && <RulesSection key={'rules' + chosen.id} teacher={chosen} onChange={(rules) => void run(patchTeacher(chosen.id, { rules }))} />}

      <p className="face-credit">Faces by <a href="https://winkfold.akoder.xyz" target="_blank" rel="noreferrer">Winkfold</a>, made by Aditya (adityakodez).</p>

      <div className="more" aria-hidden="true" />

      {editing && (
        <TeacherEditor teacher={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)}
          onSave={async (t) => { await saveTeacher(t); }} />
      )}
    </div>
    </Dialog>
  );
}
