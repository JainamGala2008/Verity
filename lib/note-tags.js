// What each sample note says, so a note only appears next to labels that match it:
//   part   the problem it describes (it then only goes with an owner who had that problem)
//   rebuy  'yes' = only from owners who would buy again, 'no' = only from those who wouldn't
//          (or only at a lower price), 'any' = either. Default: happy 'yes', others 'no'.
//   quit   it says they stopped using it, so only from owners who did.
// How long they've owned it is read from the text ("month 13", "two years"), so a note about
// month 13 never appears at the 3-month check-in.
const TAGS = {
  'Cancelling took four emails and a visit in person.': { part: 'Billing or cancelling' },
  'Evenings are packed. Plan to go before 7am or not at all.': { part: 'Crowding' },
  'Two modules still use library versions from years ago.': { part: 'Outdated content' },
  'Mentor replies took a week by month three.': { part: 'No support' },
  'Renewed at a higher price without a clear warning.': { part: 'Price went up' },
  'A visible dip on my side by month 15. Warranty says 3 cm is "normal".': { part: 'Sagging' },
  'Sleeps warm. Fine in winter, not in May.': { part: 'Sleeps hot' },
  'Moved to a firmer one after the dip got worse.': { part: 'Sagging', quit: true },
  'Felt amazing in the shop video. Sagged by month ten.': { part: 'Sagging' },
  'The chemical smell lasted three weeks.': { part: 'Smell', rebuy: 'any' },
  'Moved it to the guest room once it sagged and bought something better.': { part: 'Sagging', quit: true },
  'Coating started flaking in the basket around month 13. Replacement basket costs a third of the fryer.': { part: 'Non-stick coating' },
  'The hinge cracked at month ten. Repair took three weeks.': { part: 'Hinge' },
  'Battery went from 9 hours to 4 by month 19.': { part: 'Battery' },
  'Moved to something sturdier after the second hinge repair.': { part: 'Hinge', quit: true },
  'Left bud holds 90 minutes now, down from 6 hours. Batteries are not replaceable.': { part: 'Battery' },
  'The case stopped charging at month 11.': { part: 'Charging case' },
  'Replaced them when the battery faded. Cheaper pairs last about as long.': { part: 'Battery', quit: true },
  'Gas lift sank at month 20. They sent a replacement part in five days.': { part: 'Gas lift', rebuy: 'any' },

  'The E key started repeating around month 13. Apple replaced the keyboard free under their keyboard programme, but I was without the laptop for a week.': { part: 'Keyboard' },
  'Space bar got sticky after a crumb, twice. Typing "thhe" all day drove me mad.': { part: 'Keyboard' },
  'Keys stopped registering at about a year. The free keyboard fix helped, then a different key failed months later.': { part: 'Keyboard' },
  'Moved to an Apple silicon Air once the keyboard failed a second time. Night and day.': { part: 'Keyboard', quit: true },
  'Screen cracked from the inside after closing it on a small earbud. Expensive repair, and it was my fault.': { part: 'Screen', rebuy: 'any' },
  'Battery drops faster than at the start, but still easily 8 to 10 hours.': { part: 'Battery', rebuy: 'yes' },
  'Only replaced it because I needed more memory for video work. It went to my sister and still works perfectly.': { rebuy: 'yes', quit: true },
  'Callers went silent through the earpiece at month 9. Apple fixed it free under their no-sound programme.': { part: 'Earpiece speaker', rebuy: 'any' },
  'Battery health hit 81% by month 22 and I was charging by mid-afternoon.': { part: 'Battery' },
  'Battery was the only reason I upgraded. Should have just replaced the battery.': { part: 'Battery', quit: true },
  'The plastic near the hinge cracked at about two years. I never dropped them, I just fold them into the case daily.': { part: 'Headband crack' },
  'Ear cushion leather peeled by month 18. Cheap to replace, but it looked bad fast.': { part: 'Ear cushions', rebuy: 'any' },
  'Hinge cracked, repair quote was close to half the price of a new pair, so I moved on.': { part: 'Headband crack', quit: true },
  'Right bud started crackling at month 10, worse when walking. Apple replaced the bud free under their sound programme.': { part: 'Crackling sound', rebuy: 'any' },
  'Battery went from about 4.5 hours to around 90 minutes by month 20, and they cannot be repaired.': { part: 'Battery' },
  'Both buds crackled in noisy places. Replacement buds were fine, the case was never the problem.': { part: 'Crackling sound', rebuy: 'any' },
  'Battery faded and replacing both buds cost too much. Bought a cheaper pair instead.': { part: 'Battery', quit: true },
  'Left Joy-Con started drifting at about 15 months. My character walks off on his own.': { part: 'Controller drift', rebuy: 'any' },
  'Second pair of Joy-Cons drifted too. I bought a Pro Controller and that has been fine.': { part: 'Controller drift', rebuy: 'any' },
  'Drift on the left stick at month 14. Nintendo repaired it free, but I waited two weeks without controllers.': { part: 'Controller drift', rebuy: 'any' },
  'Screen got a dead line across the middle after it was crushed in a bag at month 16. One-year warranty had just run out.': { part: 'Screen' },
  'I read more on paper again. Nothing wrong with the Kindle itself.': { rebuy: 'any', quit: true },
  'Started pulsing on Eco and Medium about two years in, Boost still works. No blockage anywhere.': { part: 'Pulsing or cutting out' },
  'Battery runtime halved by year two. A genuine battery cost a big chunk of a new vacuum.': { part: 'Battery' },
  'Cut out mid-clean about two years in, just after the guarantee ended. Repair was not cheap.': { part: 'Pulsing or cutting out' },
  'When it started pulsing I switched to a robot vacuum for daily cleaning.': { part: 'Pulsing or cutting out', quit: true },
  'Got the seat post recall notice and the free replacement part. Easy to fit, but I stopped riding until it arrived.': { part: 'Seat post (recall)', rebuy: 'any' },
  'The monthly membership went up and the bike is not much fun without it.': { part: 'Subscription price' },
  'Armrest pad cracked in year two. Replaced free under the warranty, took about two weeks.': { part: 'Armrest', rebuy: 'any' },
};

const WORDS = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const num = (w) => Number(w) || WORDS[String(w).toLowerCase()] || 0;
// The least number of months someone must have owned it to have written this.
function minMonths(text) {
  let m = 0;
  for (const x of text.matchAll(/month (\d+|[a-z]+)/gi)) m = Math.max(m, num(x[1]));
  for (const x of text.matchAll(/\b(\d+|[a-z]+) (years?|months?)\b/gi)) {
    const v = num(x[1]);
    if (v) m = Math.max(m, /year/i.test(x[2]) ? v * 12 : v);
  }
  if (/\byear (two|2)\b/i.test(text)) m = Math.max(m, 24);
  if (/\byear (three|3)\b/i.test(text)) m = Math.max(m, 36);
  if (/\b(all|every|whole) year\b|\bat about a year\b/i.test(text)) m = Math.max(m, 12);
  return m;
}

const tagFor = (kind, text) => ({ rebuy: kind === 'happy' ? 'yes' : 'no', ...(TAGS[text] || {}), quit: kind === 'stopped' || !!(TAGS[text] || {}).quit, minMonths: minMonths(text) });

// The notes an owner in this situation could honestly have written.
function notesFor(spec, { worst, using, rebuy, months }) {
  const fits = (t) => (t.rebuy === 'any' || (t.rebuy === 'yes') === (rebuy === 'yes')) && t.minMonths <= months && (!t.quit || !using);
  const all = ['happy', 'failed', 'stopped'].flatMap((kind) => (spec.notes[kind] || []).map((text) => ({ text, ...tagFor(kind, text) })));
  return all.filter((t) => (worst ? t.part === worst.part : !t.part) && fits(t) && (t.quit || using || worst));
}

module.exports = { TAGS, minMonths, tagFor, notesFor };
