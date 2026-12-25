import { useEffect, useState } from 'react';
import { Icon, Tip } from '../ui/Icons';
import { FaceArt, LearningArt } from './Avatar';
import { watchJobs, type Job } from './jobs';
import { watchRoster, type Roster } from './store';

/** The top bar's way to the teachers. It wears the chosen one's face. */
export function TeacherButton({ onClick }: { onClick(): void }) {
  const [roster, setRoster] = useState<Roster>();
  const [jobs, setJobs] = useState<readonly Job[]>([]);
  useEffect(() => watchRoster(setRoster), []);
  useEffect(() => watchJobs(setJobs), []);
  const busy = jobs.find((j) => !j.problem);
  const chosen = roster?.teachers.find((t) => t.id === roster.picked);
  return (
    <button className="bar-btn" aria-label={busy ? `Teachers: learning ${busy.name}` : chosen ? `Teachers: ${chosen.name} is teaching` : 'Teachers'} onClick={onClick}>
      {busy ? <LearningArt name={busy.name} face={busy.face} size={22} stage={busy.stage} /> : chosen ? <FaceArt name={chosen.name} face={chosen.face} size={22} /> : <Icon name="teacher" size={18} />}
      <Tip name={busy ? `Learning ${busy.name}` : chosen ? `Teacher: ${chosen.name}` : 'Teachers'} />
    </button>
  );
}
