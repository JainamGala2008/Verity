// Real products for the demo. The owners and their numbers are simulated (illustrative only);
// the problems they run into follow what has been publicly reported, with sources on each card.
// Notes are written for this app in owners' voices; nothing is copied from real reviews.

const IL = 'Owner numbers are simulated for this demo. The problems shown follow public reports.';

module.exports = [
  {
    id: 'macbook-pro-13-2019', name: 'Apple MacBook Pro 13" (2019)', brand: 'Apple', category: 'electronics', price: 122900, owners: 150,
    minAge: 2400, maxAge: 2750,
    use: { '3m': 0.98, '1y': 0.93, '2y': 0.84 },
    parts: [{ part: 'Keyboard', p: 0.3, month: 13, sev: 'major' }, { part: 'Battery', p: 0.18, month: 22, sev: 'minor' }],
    rebuy: { '3m': 0.82, '1y': 0.55, '2y': 0.42 }, value: { '3m': 0.9, '1y': 0.65, '2y': 0.5 },
    choice: (using, r, failed, cp) => (cp === '3m' ? 'Like new' : cp === '1y' ? (r() < 0.6 ? 'Like new' : 'A bit worse') : r() < 0.6 ? 'A bit worse' : 'Much worse'),
    replacedBy: ['MacBook Air (Apple silicon)', 'A Windows laptop', 'An iPad with keyboard'],
    notes: {
      happy: ['Two years on and the screen and speakers are still lovely. Keyboard never gave me trouble, I know I was lucky.', 'Fast enough for office work even now. I use a keyboard cover and clean it with air every few months.'],
      failed: ['The E key started repeating around month 13. Apple replaced the keyboard free under their keyboard programme, but I was without the laptop for a week.', 'Space bar got sticky after a crumb, twice. Typing "thhe" all day drove me mad.', 'Keys stopped registering at about a year. The free keyboard fix helped, then a different key failed months later.'],
      stopped: ['Moved to an Apple silicon Air once the keyboard failed a second time. Night and day.'],
    },
    info: {
      basedOn: 'Butterfly keyboards on 2016–2019 MacBook Pros were known for sticky, repeating or dead keys. Apple ran a free Keyboard Service Program covering units for 4 years after sale; it ended in late 2024.',
      sources: [
        { title: 'Apple support: Keyboard Service Program for Mac notebooks', url: 'https://support.apple.com/keyboard-service-program-for-mac-notebooks' },
        { title: 'MacRumors: 2018 and newer MacBook Pros added to the program (May 2019)', url: 'https://www.macrumors.com/2019/05/21/2018-macbook-pro-air-keyboard-repair-program' },
        { title: 'MacRumors: Apple ends the butterfly keyboard program (Nov 2024)', url: 'https://www.macrumors.com/2024/11/19/apple-ends-mac-butterfly-keyboard-service-program/' },
      ],
    },
  },
  {
    id: 'macbook-air-m1', name: 'Apple MacBook Air M1 (2020)', brand: 'Apple', category: 'electronics', price: 92900, owners: 160,
    minAge: 700, maxAge: 2200,
    use: { '3m': 0.99, '1y': 0.97, '2y': 0.94 },
    parts: [{ part: 'Battery', p: 0.12, month: 20, sev: 'minor' }, { part: 'Screen', p: 0.04, month: 14, sev: 'major' }],
    rebuy: { '3m': 0.93, '1y': 0.9, '2y': 0.87 }, value: { '3m': 1.0, '1y': 0.9, '2y': 0.82 },
    choice: (using, r, failed, cp) => (cp === '3m' ? 'Like new' : cp === '1y' ? (r() < 0.8 ? 'Like new' : 'A bit worse') : r() < 0.55 ? 'Like new' : 'A bit worse'),
    replacedBy: ['A newer MacBook Air', 'A MacBook Pro'],
    notes: {
      happy: ['Two years, no fan, no noise, still lasts a full workday. Best money I have spent on a computer.', 'Battery health says 86% after about 300 cycles. I still only charge it every other day.', 'Silent, cool and still fast. The only thing I miss is a second external monitor.'],
      failed: ['Screen cracked from the inside after closing it on a small earbud. Expensive repair, and it was my fault.', 'Battery drops faster than at the start, but still easily 8 to 10 hours.'],
      stopped: ['Only replaced it because I needed more memory for video work. It went to my sister and still works perfectly.'],
    },
    info: {
      basedOn: 'Launch reviews praised its battery life and fanless design. Long-term owner reports on forums mostly describe slow, normal battery ageing; readings like mid-80s% after a few hundred cycles are common but vary.',
      sources: [
        { title: "Tom's Guide: MacBook Air with M1 review", url: 'https://www.tomsguide.com/reviews/macbook-air-2020-m1' },
        { title: 'MacRumors forums: how are M1 MacBook Air batteries going?', url: 'https://forums.macrumors.com/threads/how-are-m1-macbook-air-batteries-going.2361060' },
      ],
    },
  },
  {
    id: 'iphone-12', name: 'Apple iPhone 12', brand: 'Apple', category: 'electronics', price: 79900, owners: 150,
    minAge: 1100, maxAge: 2250,
    use: { '3m': 0.99, '1y': 0.96, '2y': 0.88 },
    parts: [{ part: 'Earpiece speaker', p: 0.04, month: 9, sev: 'major' }, { part: 'Battery', p: 0.35, month: 22, sev: 'minor' }],
    rebuy: { '3m': 0.88, '1y': 0.8, '2y': 0.7 }, value: { '3m': 0.85, '1y': 0.65, '2y': 0.5 },
    choice: (using, r, failed, cp) => (cp === '3m' ? 'Like new' : cp === '1y' ? (r() < 0.6 ? 'Like new' : 'A bit worse') : r() < 0.35 ? 'A bit worse' : 'Much worse'),
    replacedBy: ['A newer iPhone', 'An Android phone', 'A refurbished iPhone'],
    notes: {
      happy: ['Two years and it still feels quick. I will swap the battery rather than buy a new phone.', 'Survived three drops with a basic case. The flat sides are easy to grip.'],
      failed: ['Callers went silent through the earpiece at month 9. Apple fixed it free under their no-sound programme.', 'Battery health hit 81% by month 22 and I was charging by mid-afternoon.'],
      stopped: ['Battery was the only reason I upgraded. Should have just replaced the battery.'],
    },
    info: {
      basedOn: 'Apple ran a service programme for a small percentage of iPhone 12 and 12 Pro units made between October 2020 and April 2021 whose earpiece (receiver) stopped producing sound. Battery ageing over two to three years is the usual owner complaint.',
      sources: [
        { title: 'Apple support: iPhone 12 and 12 Pro Service Program for No Sound Issues', url: 'https://support.apple.com/iphone-12-and-iphone-12-pro-service-program-for-no-sound-issues' },
        { title: "MacRumors: Apple launches 'No Sound' repair program (Aug 2021)", url: 'https://www.macrumors.com/2021/08/27/apple-repair-program-no-sound/' },
      ],
    },
  },
  {
    id: 'sony-wh-1000xm4', name: 'Sony WH-1000XM4 headphones', brand: 'Sony', category: 'audio', price: 29990, owners: 150,
    minAge: 900, maxAge: 2300,
    use: { '3m': 0.96, '1y': 0.9, '2y': 0.8 },
    parts: [{ part: 'Headband crack', p: 0.14, month: 23, sev: 'major' }, { part: 'Ear cushions', p: 0.3, month: 18, sev: 'minor' }, { part: 'Battery', p: 0.1, month: 22, sev: 'minor' }],
    rebuy: { '3m': 0.9, '1y': 0.8, '2y': 0.68 }, value: { '3m': 0.95, '1y': 0.8, '2y': 0.65 },
    choice: (using, r) => (using ? (r() < 0.75 ? 'Yes' : 'Sometimes') : 'No'),
    replacedBy: ['A newer Sony pair', 'Bose QuietComfort', 'AirPods Max', 'Cheaper earbuds'],
    notes: {
      happy: ['Noise cancelling on flights is still the best thing I own. Battery barely changed in two years.', 'Wear them 6 hours a day for work calls. Swapped the ear pads once, that is it.'],
      failed: ['The plastic near the hinge cracked at about two years. I never dropped them, I just fold them into the case daily.', 'Ear cushion leather peeled by month 18. Cheap to replace, but it looked bad fast.'],
      stopped: ['Hinge cracked, repair quote was close to half the price of a new pair, so I moved on.'],
    },
    info: {
      basedOn: 'Owner and repair-shop reports describe headband and hinge cracks after a year or two, and Sony offers a fixed-fee headband repair for the XM4 in some regions. The reports are anecdotal: there is no documented failure rate for this model.',
      sources: [
        { title: 'Sony Canada support: headband repair offer for WH-1000XM4', url: 'https://www.sony.ca/en/electronics/support/wireless-headphones-bluetooth-headphones/wh-1000xm4/articles/00346233' },
        { title: 'SoundGuys: reader poll on headphone hinge failures', url: 'https://www.soundguys.com/sony-hinge-failure-poll-results-133002/' },
      ],
    },
  },
  {
    id: 'airpods-pro-1', name: 'Apple AirPods Pro (1st generation)', brand: 'Apple', category: 'audio', price: 24900, owners: 160,
    minAge: 1500, maxAge: 2600,
    use: { '3m': 0.97, '1y': 0.88, '2y': 0.66 },
    parts: [{ part: 'Crackling sound', p: 0.12, month: 10, sev: 'major' }, { part: 'Battery', p: 0.45, month: 20, sev: 'major' }],
    rebuy: { '3m': 0.9, '1y': 0.72, '2y': 0.52 }, value: { '3m': 0.9, '1y': 0.6, '2y': 0.35 },
    choice: (using, r) => (using ? (r() < 0.7 ? 'Yes' : 'Sometimes') : 'No'),
    replacedBy: ['AirPods Pro 2', 'Cheaper earbuds', 'Over-ear headphones'],
    notes: {
      happy: ['Two years of daily commuting. Battery is shorter now but noise cancelling still impresses me.', 'Fit and transparency mode are why I keep reaching for them.'],
      failed: ['Right bud started crackling at month 10, worse when walking. Apple replaced the bud free under their sound programme.', 'Battery went from about 4.5 hours to around 90 minutes by month 20, and they cannot be repaired.', 'Both buds crackled in noisy places. Replacement buds were fine, the case was never the problem.'],
      stopped: ['Battery faded and replacing both buds cost too much. Bought a cheaper pair instead.'],
    },
    info: {
      basedOn: 'Apple ran a service programme for original AirPods Pro made before October 2020 that developed crackling or static, or lost noise cancellation; it covered units for 3 years after sale and ended in 2025. Battery fade after about two years is a common owner complaint.',
      sources: [
        { title: 'Apple support: AirPods Pro Service Program for Sound Issues', url: 'https://support.apple.com/airpods-pro-service-program-sound-issues' },
        { title: 'MacRumors: Apple launches AirPods Pro service program (Oct 2020)', url: 'https://www.macrumors.com/2020/10/30/airpods-pro-sound-issues-service-program' },
        { title: 'MacRumors: Apple ends the AirPods Pro and iPhone 12 programs (Oct 2025)', url: 'https://www.macrumors.com/2025/10/11/APPLE-ENDS-SERVICE-PROGRAMS-AIRPODS-PRO-IPHONE-12/' },
      ],
    },
  },
  {
    id: 'nintendo-switch', name: 'Nintendo Switch', brand: 'Nintendo', category: 'electronics', price: 29999, owners: 150,
    minAge: 800, maxAge: 2900,
    use: { '3m': 0.95, '1y': 0.72, '2y': 0.55 },
    parts: [{ part: 'Controller drift', p: 0.4, month: 15, sev: 'major' }, { part: 'Battery', p: 0.1, month: 22, sev: 'minor' }],
    rebuy: { '3m': 0.9, '1y': 0.78, '2y': 0.7 }, value: { '3m': 0.95, '1y': 0.8, '2y': 0.7 },
    choice: (using, r, failed, cp) => (cp === '2y' ? (r() < 0.6 ? 'A bit worse' : 'Like new') : 'Like new'),
    replacedBy: ['A PlayStation', 'Mobile games', 'Nothing'],
    notes: {
      happy: ['Still played every weekend with the kids. The best family console we have owned.', 'Took it on every trip for two years. Tough little thing.'],
      failed: ['Left Joy-Con started drifting at about 15 months. My character walks off on his own.', 'Second pair of Joy-Cons drifted too. I bought a Pro Controller and that has been fine.', 'Drift on the left stick at month 14. Nintendo repaired it free, but I waited two weeks without controllers.'],
      stopped: ['Got heavy use for a year, then it sat in a drawer once the big games were done.'],
    },
    info: {
      basedOn: "Joy-Con 'drift' (sticks registering movement on their own) was reported so widely that several class actions were filed from 2019, and Nintendo was reported to repair drifting Joy-Cons free in some regions.",
      sources: [
        { title: 'Engadget: Nintendo faces class action over Switch controller drift (2019)', url: 'https://www.engadget.com/2019/07/22/class-action-over-switch-joy-con-drift/' },
        { title: "Tom's Hardware: Joy-Con drift leads to class-action lawsuit", url: 'https://www.tomshardware.com/news/nintendo-sued-joy-con-drift-issue,39999.html' },
      ],
    },
  },
  {
    id: 'kindle-paperwhite-2018', name: 'Amazon Kindle Paperwhite (2018)', brand: 'Amazon', category: 'electronics', price: 12999, owners: 140,
    minAge: 1900, maxAge: 2900,
    use: { '3m': 0.93, '1y': 0.8, '2y': 0.72 },
    parts: [{ part: 'Battery', p: 0.15, month: 22, sev: 'minor' }, { part: 'Screen', p: 0.04, month: 16, sev: 'dead' }],
    rebuy: { '3m': 0.9, '1y': 0.88, '2y': 0.86 }, value: { '3m': 1.0, '1y': 1.0, '2y': 0.95 },
    choice: (using, r, failed, cp) => (cp === '2y' ? (r() < 0.75 ? 'Like new' : 'A bit worse') : 'Like new'),
    replacedBy: ['A newer Kindle', 'Paper books', 'Reading on my phone'],
    notes: {
      happy: ['Two years and around 80 books. Charge it once a month. Nothing else I own is this reliable.', 'Survived a bath and the beach thanks to the waterproofing. Still like new.', 'Cheapest cost per use of anything I have bought. Pennies per book.'],
      failed: ['Screen got a dead line across the middle after it was crushed in a bag at month 16. One-year warranty had just run out.'],
      stopped: ['I read more on paper again. Nothing wrong with the Kindle itself.'],
    },
    info: {
      basedOn: 'Owners commonly report Paperwhites lasting five years or more, with slow battery decline the main complaint. Amazon gives a one-year warranty and promises at least four years of security updates.',
      sources: [
        { title: 'Engadget: how long can you expect a Kindle to last?', url: 'https://engadget.com/2281451/how-long-amazon-kindle-lasts-lifespan/' },
        { title: "Tom's Guide: Kindle Paperwhite (2018) review", url: 'https://www.tomsguide.com/us/amazon-kindle-paperwhite-2018,review-5913.html' },
      ],
    },
  },
  {
    id: 'dyson-v11', name: 'Dyson V11 cordless vacuum', brand: 'Dyson', category: 'home', price: 52900, owners: 140,
    minAge: 700, maxAge: 2500,
    use: { '3m': 0.97, '1y': 0.9, '2y': 0.78 },
    parts: [{ part: 'Pulsing or cutting out', p: 0.2, month: 22, sev: 'major' }, { part: 'Battery', p: 0.22, month: 21, sev: 'major' }],
    rebuy: { '3m': 0.86, '1y': 0.72, '2y': 0.55 }, value: { '3m': 0.95, '1y': 0.8, '2y': 0.6 },
    choice: (using, r) => (using ? (r() < 0.8 ? 'Every week' : 'Now and then') : 'Hardly ever'),
    replacedBy: ['A cheaper cordless vacuum', 'A robot vacuum', 'A corded vacuum'],
    notes: {
      happy: ['Two years of pet hair and still strong. I wash the filter every month, which I think matters.', 'Grab-and-go means I actually vacuum twice a week now instead of once a month.'],
      failed: ['Started pulsing on Eco and Medium about two years in, Boost still works. No blockage anywhere.', 'Battery runtime halved by year two. A genuine battery cost a big chunk of a new vacuum.', 'Cut out mid-clean about two years in, just after the guarantee ended. Repair was not cheap.'],
      stopped: ['When it started pulsing I switched to a robot vacuum for daily cleaning.'],
    },
    info: {
      basedOn: "Many owners on Dyson's own community forum describe V11s pulsing or stopping on Eco and Medium after two to four years, and battery wear. Dyson attributes pulsing to blocked airways; its guarantee is 2 years. These are anecdotal reports, not a measured failure rate.",
      sources: [
        { title: 'Dyson Community: V11 pulsing / stopping and starting', url: 'https://community.dyson.com/general-discussion-132/cordless-dyson-v11-pulsing-stopping-starting-help-623' },
        { title: 'Dyson Community: V11 pulsing on Eco and Med, Boost fine', url: 'https://community.dyson.com/general-discussion-132/v11-pulsing-only-on-eco-and-med-modes-boost-fine-known-issue-3894' },
      ],
    },
  },
  {
    id: 'peloton-bike', name: 'Peloton Bike (original)', brand: 'Peloton', category: 'fitness', price: 120000, owners: 140,
    minAge: 1200, maxAge: 2900,
    use: { '3m': 0.9, '1y': 0.68, '2y': 0.52 },
    parts: [{ part: 'Seat post (recall)', p: 0.03, month: 18, sev: 'major' }, { part: 'Subscription price', p: 0.25, month: 20, sev: 'minor' }, { part: 'Screen', p: 0.05, month: 20, sev: 'major' }],
    rebuy: { '3m': 0.8, '1y': 0.62, '2y': 0.5 }, value: { '3m': 0.9, '1y': 0.6, '2y': 0.45 },
    count: (using, r) => (using ? 6 + Math.floor(r() * 16) : Math.floor(r() * 2)),
    replacedBy: ['Running outside', 'A gym membership', 'A cheaper spin bike', 'Nothing'],
    notes: {
      happy: ['Four rides a week for two years. The classes are what keep me going, not the bike.', 'Cost per ride is now less than a spin class. Worth it because I actually use it.'],
      failed: ['Got the seat post recall notice and the free replacement part. Easy to fit, but I stopped riding until it arrived.', 'The monthly membership went up and the bike is not much fun without it.'],
      stopped: ['Rode it daily for three months. Now it holds my laundry. Try a gym first.', 'Moved house and never set it up again. Sold it at a big loss.'],
    },
    info: {
      basedOn: 'In May 2023 about 2.2 million original Peloton Bikes sold in the US were recalled because the seat post could break during use; Peloton offered a free replacement seat post. The recall did not cover the Bike+.',
      sources: [
        { title: 'US CPSC: Peloton recalls two million exercise bikes (May 2023)', url: 'https://www.cpsc.gov/Recalls/2023/Peloton-Recalls-Two-Million-Exercise-Bikes-Due-to-Fall-and-Injury-Hazards' },
        { title: 'NPR: Peloton is recalling nearly 2.2 million bikes', url: 'https://www.npr.org/2023/05/11/1175525210/peloton-recalls-exercise-bikes' },
      ],
    },
  },
  {
    id: 'herman-miller-aeron', name: 'Herman Miller Aeron chair', brand: 'Herman Miller', category: 'furniture', price: 140000, owners: 130,
    minAge: 400, maxAge: 2900,
    use: { '3m': 0.99, '1y': 0.98, '2y': 0.97 },
    parts: [{ part: 'Armrest', p: 0.07, month: 18, sev: 'minor' }, { part: 'Gas lift', p: 0.04, month: 22, sev: 'major' }],
    rebuy: { '3m': 0.84, '1y': 0.86, '2y': 0.88 }, value: { '3m': 0.95, '1y': 1.0, '2y': 1.0 },
    choice: (using, r, failed) => (failed ? 'Mostly' : r() < 0.85 ? 'Yes' : 'Mostly'),
    replacedBy: ['A cheaper ergonomic chair'],
    notes: {
      happy: ['Painful to pay for. After two years of 9-hour days it has already cost me less per day than coffee.', 'Mesh still taut, nothing squeaks. It will outlast my desk.', 'Bought it used and it still feels new. The long warranty is why I trusted it.'],
      failed: ['Armrest pad cracked in year two. Replaced free under the warranty, took about two weeks.'],
      stopped: [],
    },
    info: {
      basedOn: 'Herman Miller sells the Aeron with a 12-year warranty and says many chairs stay in use for decades with proper care. The price is high, which makes cost per day the interesting number.',
      sources: [{ title: 'Herman Miller store: Aeron chair (warranty details)', url: 'https://store.hermanmiller.com/office-chairs-aeron/aeron-chair/2195348.html' }],
    },
  },
];
module.exports.ILLUSTRATIVE = IL;
