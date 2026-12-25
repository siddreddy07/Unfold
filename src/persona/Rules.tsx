import { useState } from 'react';
import { Icon, Tip } from '../ui/Icons';
import { MAX_RULE, MAX_RULES, type Teacher } from './types';

/** The user's own corrections for one teacher. They come before the style card. */
export function RulesSection({ teacher, onChange }: { teacher: Teacher; onChange(rules: string[]): void }) {
  const [text, setText] = useState('');
  const rules = teacher.rules ?? [];
  const full = rules.length >= MAX_RULES;

  const add = () => {
    const rule = text.trim().replace(/\s+/g, ' ');
    if (!rule || full) return;
    if (!rules.some((r) => r.toLowerCase() === rule.toLowerCase())) onChange([...rules, rule]);
    setText('');
  };

  return (
    <section className="style-card rules" aria-label={`Your rules for ${teacher.name}`}>
      <header><h2>Your rules for {teacher.name}</h2></header>
      <p className="about">What they should always or never do. These win over what was learned from the video.</p>
      {rules.length > 0 && (
        <ul className="samples">
          {rules.map((r) => (
            <li key={r}>
              <span>{r}</span>
              <button aria-label={`Remove “${r}”`} onClick={() => onChange(rules.filter((x) => x !== r))}><Icon name="close" size={12} /><Tip name="Remove" /></button>
            </li>
          ))}
        </ul>
      )}
      {full ? <p className="about">That is {MAX_RULES} rules, the most. Remove one to add another.</p> : (
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input aria-label="New rule" value={text} maxLength={MAX_RULE} placeholder="Never call me “guys”" onChange={(e) => setText(e.target.value)} />
          <button className="btn" type="submit" disabled={!text.trim()}>Add rule</button>
        </form>
      )}
    </section>
  );
}
