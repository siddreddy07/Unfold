import { stream, type Ask, type Usage } from './providers';

const SYSTEM = `You are a design partner at a whiteboard. The user talks casually while designing; you draw what they mean.
Reply only with lines of these forms, no other prose, no explanations, no code fence.
a[Label] component or step, a(Label) oval for a person or start or end, a{Label} decision.
a>b arrow, a>b>c chain, a>b label for a labelled arrow.
-a delete a shape, -a>b delete an arrow. Repeat an existing id with a new label to rename it.
Declare each shape on its own line before the arrows that use it. Every shape needs a different short id. Labels of one to four words.
Example:
u(User)
api[API]
u>api sends request
The words are raw speech recognition: expect mishearings, fillers, thinking aloud and self-corrections. Follow the final intent; ignore talk that is not about the design. Never expect shape names or drawing commands.
Keep it compact: at most 12 shapes unless they ask for more detail, and merge trivial steps. No separate Start shape. Never draw an arrow back to an earlier step; say the outcome in the label or add an end shape. Label only the arrows that need it, in one or two words.
If they describe a flow, draw exactly that flow.
If they ask for a design or an architecture, draw a sound one.
"Board" is what is already on this whiteboard: connect to and reuse those ids, and do not repeat unchanged lines.`;

/** Streams the reply, calling `onLines` with all complete lines each time another one finishes. */
export async function draw(
  ask: Pick<Ask, 'id' | 'key' | 'model' | 'signal'>, request: string, board: string, onLines: (lines: string) => void,
): Promise<Usage> {
  let text = '', sent = 0;
  const usage = await stream({
    ...ask,
    system: SYSTEM,
    user: board ? `Board:\n${board}\n\nRequest: ${request}` : request,
    onText(delta) {
      text += delta;
      const end = text.lastIndexOf('\n');
      if (end > sent) { sent = end; onLines(text.slice(0, end)); }
    },
  });
  onLines(text);
  return usage;
}
