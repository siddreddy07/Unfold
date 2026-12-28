import { Glass, type Story } from '../soon/Glass';
import './soon-teaser.css';

/** A glimpse, with a different thing being drawn from the one on the coming soon page. */
const STORY: Story = {
  ask: 'draw how signing in works',
  file: 'routes/login.ts',
  boxes: ['Login page', 'Find user', 'Check password', 'Try again', 'New session'],
  edges: [[0, 1], [1, 2], [2, 3], [2, 4]],
  note: 'the slow part',
  marked: 2,
  said: 'The password is checked first, and only then does a session begin',
};

/** A look ahead: the words sit on fogged glass, and something is at work behind it. */
export function Soon() {
  return (
    <section id="soon" className="h-soon" aria-labelledby="soon-title">
      <Glass story={STORY} className="h-soon-glass">
        <div className="h-soon-words">
          <h2 id="soon-title">Your agent is picking up a pen</h2>
          <p>Ask from your terminal, and your agent draws live on the board open in your browser. Wipe the glass for an early look.</p>
          <a className="h-button h-small" href={`${import.meta.env.BASE_URL}soon`}>Read more</a>
          <small>A preview of the idea. It is not built yet.</small>
        </div>
        <div className="h-soon-board" data-board />
      </Glass>
    </section>
  );
}
