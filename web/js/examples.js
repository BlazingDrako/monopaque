// A handful of example thoughts, so the Desk and Map have something to show.
import { createPage, addLink, createDesk, saveDesk, getState } from './store.js';
import { uid } from './util.js';

const D = 86400000;

export async function loadExamples() {
  const now = Date.now();
  const mk = (kind, body, ago, extra = {}) => createPage({ kind, body, created: now - ago, updated: now - ago, ...extra });
  const matter = await mk('thread', 'Stayed at the office until nine again. On the drive home I tried to name why.\n\nI want to be someone who matters. Not famous, just impossible to overlook. I think that’s what has been driving every late night this year.\n\nIs that a good engine? It works. I’m just not sure where it’s taking me.', 600 * D);
  const behind = await mk('spark', 'Restless again today. Nothing is wrong, I just feel behind, though I couldn’t tell you behind whom.', 8 * D);
  const belief = await mk('belief', 'Ambition is worth what it costs.', 640 * D, {
    conf: 45, history: [
      { at: now - 640 * D, conf: 80, why: 'It felt like the only way forward.' },
      { at: now - 330 * D, conf: 60, why: 'Watched a friend burn out chasing a title.' },
      { at: now - 6 * D, conf: 45, why: 'Starting to tell ambition apart from restlessness.' },
    ],
  });
  const shelf = await mk('thread', 'Hot all day. Spent Saturday building the shelf with Dad. Didn’t check my phone once. Best day in months, and nothing got “accomplished.”\n\nHe still measures twice. I want to remember the sound of the saw, and how unhurried he was.', 108 * D);
  const question = await mk('question', 'What would I make if nobody ever saw it?', 90 * D);
  const seneca = await mk('source', 'Seneca, On the Shortness of Life. In my words: life is long enough if you don’t scatter it. We call it short because we waste so much of it.', 50 * D);
  const insight = await mk('spark', 'Maybe I don’t want success. I want to stop feeling behind.', 1 * D);
  const boredom = await mk('spark', 'Maybe boredom is just attention with nowhere to land.', 0.1 * D);

  const quote = 'I want to be someone who matters. Not famous, just impossible to overlook.';
  await addLink(insight.id, behind.id, 'grew from');
  await addLink(insight.id, shelf.id, 'grew from');
  await addLink(shelf.id, belief.id, 'contradicts');
  await addLink(seneca.id, insight.id, 'supports');
  await addLink(matter.id, belief.id, 'led to', { fromQuote: quote });
  await addLink(behind.id, matter.id, 'relates to', { toQuote: quote });
  await addLink(boredom.id, question.id, 'relates to');

  const desk = await createDesk('Ambition');
  const card = (pageId, x, y, q = null) => ({ id: uid(), pageId, quote: q, x, y, lvl: null });
  const cards = [card(matter.id, 80, 80, quote), card(behind.id, 540, 80), card(belief.id, 80, 500), card(shelf.id, 1000, 80), card(question.id, 1000, 440), card(insight.id, 540, 640), card(seneca.id, 1000, 680)];
  await saveDesk({ ...getState().desks.find(d => d.id === desk.id), cards, groups: [
    { id: uid(), name: 'Career', members: [cards[0].id, cards[1].id, cards[2].id], folded: false },
    { id: uid(), name: 'Rest', members: [cards[3].id, cards[4].id], folded: false },
  ] });
}
