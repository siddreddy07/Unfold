/**
 * Asks a real AI through the app's own prompts and code, and checks the replies by counting. No AI
 * judges them. It spends tokens, so it is not part of `npm test`: run `npm run eval`.
 * EVAL_PROVIDER, EVAL_MODEL and EVAL_KEY pick another AI than OpenCode's free one.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { describe as read, diagramBuilder, ignored } from '../src/ai/diagram';
import { draw, offTopic } from '../src/ai/draw';
import { parse, SYSTEM } from '../src/ai/explain';
import { PROVIDERS, stream, type ProviderId } from '../src/ai/providers';
import type { El, Style } from '../src/shapes/types';
import { DRAW, EXPLAIN } from './cases';

const id = (process.env.EVAL_PROVIDER || 'opencode') as ProviderId;
const saved = '.unfold/opencode-password';
const key = process.env.EVAL_KEY || (id === 'opencode' && existsSync(saved) ? readFileSync(saved, 'utf8').trim() : '');
const model = process.env.EVAL_MODEL || PROVIDERS[id].model;
if (!key) throw new Error(`No key for ${PROVIDERS[id].name}. Set EVAL_KEY.`);

const style: Style = { stroke: '#000', fill: 'none', strokeWidth: 2, opacity: 1 };
const centre = { x: 0, y: 0 };
const replies: string[] = [];
let tokens = 0;

const ask = () => ({ id, key, model, signal: AbortSignal.timeout(180_000) });
const note = (said: string, reply: string) => replies.push(`## ${said}\n\n\`\`\`\n${reply.trim()}\n\`\`\``);
const shapesOf = (els: El[]) => els.filter((e) => e.kind !== 'arrow' && e.kind !== 'line' && e.kind !== 'text');

afterAll(() => {
  mkdirSync('.unfold', { recursive: true });
  writeFileSync('.unfold/eval.md', `# ${PROVIDERS[id].name}, ${model}, ${tokens} tokens\n\n${replies.join('\n\n')}\n`);
  console.log(`\n${PROVIDERS[id].name} ${model}: ${tokens.toLocaleString('en')} tokens. Replies are in .unfold/eval.md`);
});

describe('drawing', () => {
  for (const c of DRAW) {
    it(c.say, async () => {
      const base = c.board ? diagramBuilder([], read([]), style, centre)(c.board) : [];
      const known = read(base);
      let reply = '';
      const used = await draw(ask(), c.say, known.text, (lines) => { reply = lines; });
      tokens += used.tokensIn + used.tokensOut;
      note(c.say, reply);

      if (c.skip) return expect(offTopic(reply), `should be SKIP, got:\n${reply}`).toBe(true);
      expect(offTopic(reply), 'refused a request that can be drawn').toBe(false);
      expect(ignored(reply, known.els), 'lines that draw nothing').toEqual([]);
      const shapes = shapesOf(diagramBuilder(base, known, style, centre)(reply));
      const words = shapes.map((e) => e.text);
      if (c.shapes) {
        expect(shapes.length, `shapes: ${words.join(', ')}`).toBeGreaterThanOrEqual(c.shapes[0]);
        expect(shapes.length, `shapes: ${words.join(', ')}`).toBeLessThanOrEqual(c.shapes[1]);
      }
      if (c.formulas) expect(shapesOf(diagramBuilder(base, known, style, centre)(reply)).filter((e) => !e.bare).map((e) => e.text), 'substances drawn as boxes').toEqual([]);
      for (const word of c.keeps ?? []) expect(words).toContain(word);
      for (const word of c.drops ?? []) expect(words).not.toContain(word);
    });
  }
});

describe('explaining', () => {
  for (const c of EXPLAIN) {
    it(c.name, async () => {
      const known = read(diagramBuilder([], read([]), style, centre)(c.board));
      let reply = '';
      const used = await stream({ ...ask(), system: SYSTEM, user: `Diagram:\n${known.text}`, onText: (d) => { reply += d; } });
      tokens += used.tokensIn + used.tokensOut;
      note(c.name, reply);

      const lines = reply.split('\n').map((l) => l.trim()).filter(Boolean);
      expect(lines.filter((l) => !parse(l, known.els).length), 'lines the player cannot use').toEqual([]);
      expect(lines.length, 'lines (16 at most)').toBeLessThanOrEqual(16);
      expect(lines.length).toBeGreaterThan(2);
      const sentences = lines.map((l) => l.replace(/^[^:=]*[:=]/, '').replace(/\[[a-z]+\]/g, '').trim());
      expect(sentences.filter((s) => s.split(/\s+/).length > 20), 'sentences over 20 words').toEqual([]);
      expect(sentences.filter((s) => /\bn\d+\b/.test(s)), 'ids read aloud').toEqual([]);
      if (c.never) expect(reply.toLowerCase()).not.toMatch(c.never);
    });
  }
});
