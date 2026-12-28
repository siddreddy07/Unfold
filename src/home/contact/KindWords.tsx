import { lazy, Suspense, useEffect, useState } from 'react';
import { numbers, testimonials, type Shown } from './send';

// The planets are large pictures, so they arrive just after the page does.
const PlanetsAvatar = lazy(() => import('@winkfold/avatars/planets').then((m) => ({ default: m.PlanetsAvatar })));

/** A Winkfold planet chosen by the name, with no circle drawn round it. */
export const Planet = ({ name, size = 56 }: { name: string; size?: number }) => (
  <Suspense fallback={<span style={{ width: size, height: size }} />}>
    <PlanetsAvatar name={name.trim() || 'someone'} size={size} shape="auto" interactive role="none" aria-hidden="true" />
  </Suspense>
);

/** What people have said, and two numbers about the site. Each shows only when there is something to show. */
export function KindWords({ again }: { again: number }) {
  const [list, setList] = useState<Shown[]>([]);
  const [count, setCount] = useState<{ online: number; creases: number } | null>(null);
  useEffect(() => {
    let gone = false;
    void testimonials().then((found) => gone || setList(found));
    void numbers().then((found) => gone || setCount(found));
    return () => { gone = true; };
  }, [again]);
  const figures = [count?.online ? `${count.online} online now` : '', count?.creases ? `${count.creases} ${count.creases === 1 ? 'Crease' : 'Creases'} made` : ''].filter(Boolean);
  if (!list.length && !figures.length) return null;
  return (
    <section className="ct-words" aria-label="What people say">
      {list.length > 0 && <h2>What people say</h2>}
      {figures.length > 0 && <p className="ct-figures">{figures.join(' · ')}</p>}
      <ul>
        {list.map((t, i) => (
          <li key={i}>
            <blockquote>{t.text}</blockquote>
            <p><Planet name={t.name} size={44} />{t.name}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
