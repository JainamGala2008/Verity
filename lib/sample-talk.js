// Sample conversations for the demo: made-up people debating under owners' notes,
// and made-up reviewer profiles. All of it is labelled as sample data in the app.

// Comment threads: [stance, comment, [replies]]. "failed" threads go under a note about a problem,
// "happy" threads under a note from a satisfied owner.
const DEBATES = {
  'macbook-pro-13-2019': {
    failed: [
      ['agree', 'Same story here. Two keyboard swaps in three years. The free fix just puts in another butterfly keyboard.', ['Mine was fine after the second swap, for what it is worth.', 'That is exactly the problem: the repair resets the clock, it does not fix the design.']],
      ['disagree', 'Mine is from 2019 and has never had a sticky key. I think the later versions were a lot better.', ['Survivorship bias. Ask the people whose laptops are in a drawer.', 'Also 2019 here, also fine. I type a lot.', 'Lucky. Mine went at month 11, same year.']],
      [null, 'Is it still worth buying one used today, now the free repair programme has ended?', ['Only if it is cheap enough that a keyboard repair would not hurt.', 'No. An M1 Air costs about the same used and has no keyboard drama.']],
    ],
    happy: [
      ['disagree', 'Glad yours lasted, but recommending it now feels risky with no repair programme left.', ['Fair. I would not buy one today either, I am only saying mine held up.']],
    ],
  },
  'macbook-air-m1': {
    happy: [
      ['agree', 'Same experience. Four years and I still forget it has no fan.', ['Mine runs warm on video exports but never slows down for normal work.']],
      ['disagree', 'Great machine, but 8 GB of memory has aged badly for me. Too many tabs and it starts swapping.', ['Depends what you do. For documents and browsing 8 GB is still fine.', 'Agree with you. Get 16 GB if you plan to keep it five years.']],
      [null, 'How is the battery health reading on yours after this long?', ['84% at about 420 cycles here.', '89%, but I keep it plugged in with an 80% charge limit.']],
    ],
    failed: [
      ['agree', 'Screens on these are thin. Mine cracked from pressure in a backpack.', ['A hard sleeve fixed that for me on the next one.']],
    ],
  },
  'iphone-12': {
    failed: [
      ['agree', 'My battery was at 79% by year two. A battery swap made it feel new again.', ['How much did the swap cost?', 'Much less than a new phone, and it took an hour.']],
      ['disagree', 'Mine is at 88% after two and a half years. Charging habits matter a lot.', ['Or you just got a better battery. It varies a lot.', 'Optimised charging on, never let it overheat. Same as you, still high 80s.']],
    ],
    happy: [
      [null, 'Is it worth buying used now, or go for something newer?', ['Used with a fresh battery is a bargain.', 'Check how much longer it will get software updates first.']],
    ],
  },
  'sony-wh-1000xm4': {
    failed: [
      ['agree', 'Cracked in exactly the same spot on mine. Right by the hinge, around two years.', ['Did Sony repair it?', 'Paid repair. Not cheap, but cheaper than new.']],
      ['disagree', 'Three years and no crack. I never fold them, I keep them flat in the case.', ['Folding them is literally the point of the case though.', 'Interesting, I fold mine daily. Maybe that is the difference.']],
      [null, 'Would you still buy the XM4 now, or one of the newer Sonys?', ['The newer ones have had hinge complaints too, so I would read the owner reports first.', 'XM4 on sale is still the sweet spot for me.']],
    ],
    happy: [
      ['agree', 'Noise cancelling on flights is unbeatable for the price. Pads are the only thing I replaced.', []],
    ],
  },
  'airpods-pro-1': {
    failed: [
      ['agree', 'Crackling was so common on the first batch. Mine were replaced too.', ['The replacements lasted fine for me.', 'Mine crackled again after a year. Gave up.']],
      ['disagree', 'Battery fade is normal for any earbuds at two years. This is not an Apple-only problem.', ['True, but at this price I expected more than two years.', 'Normal, sure. But you cannot replace the battery, that is the real issue.']],
    ],
    happy: [
      [null, 'How many hours do yours last now?', ['About 2.5 hours with noise cancelling on.', 'Under 2. Fine for a commute, not for a flight.']],
    ],
  },
  'nintendo-switch': {
    failed: [
      ['agree', 'Drift on both our pairs, kids play a lot. We moved to a Pro Controller.', ['The Pro Controller is so much better anyway.', 'Same, and no drift on it after two years.']],
      ['disagree', 'Ours never drifted. We clean the sticks and do not let them get dusty.', ['Cleaning helps a bit, but the issue is wear inside the stick.', 'Ours drifted even with cleaning. Probably luck.']],
      [null, 'Did anyone get a free repair recently, or is that over?', ['I did, but you have to ask. It is not automatic.', 'Depends on your country, from what I have heard.']],
    ],
    happy: [
      ['agree', 'Best purchase for travel. It has been to six countries with us.', []],
    ],
  },
  'kindle-paperwhite-2018': {
    happy: [
      ['agree', 'Mine is from 2018 too, still on the original battery. Charge it maybe twice a month.', ['Same. It is the one gadget I never think about.']],
      ['disagree', 'Love it, but the ads on the lock screen still annoy me after all these years.', ['You can pay once to remove them.', 'Did that. Best small money spent.']],
    ],
    failed: [
      ['agree', 'A screen line after a crush is the classic failure. A hard case is worth it.', []],
    ],
  },
  'dyson-v11': {
    failed: [
      ['agree', 'Pulsing on Eco only, Boost fine. Same as you, at around two and a half years.', ['Did a new battery fix it?', 'No. Repair shop said it was the motor.']],
      ['disagree', 'Mine pulsed and it was a tiny blockage in the wand. Check every joint before blaming the battery.', ['I checked everything. No blockage. It is not always that.', 'This saved me money, thank you. Found a sock in the bend.']],
      [null, 'For this price, is a cheaper cordless better value if it lasts the same?', ['The cheaper one I had lasted 18 months. This lasted three years.', 'Cost per year matters more than price. Track it.']],
    ],
    happy: [
      ['agree', 'Washing the filter monthly made a huge difference for ours too.', []],
    ],
  },
  'peloton-bike': {
    failed: [
      ['agree', 'Got the seat post recall letter too. Free part, easy swap, but a bit scary.', ['Did you keep riding before the part arrived?', 'No, they said to stop. Took about two weeks.']],
      ['disagree', 'The subscription going up is not a problem with the bike. You do not have to use their classes.', ['Without the classes it is just an expensive spin bike though.', 'Fair, but the screen is useless without the subscription.']],
    ],
    stopped: [],
    happy: [
      ['disagree', 'Happy for you, but most people I know stopped riding within a year. Buy used.', ['That is why the cost-per-ride number on this card matters.', 'Used is a great idea. Plenty of nearly new ones for sale.']],
      ['agree', 'Same. The classes are the reason I show up, not the hardware.', []],
    ],
  },
  'herman-miller-aeron': {
    happy: [
      ['agree', 'Bought mine used, eight years old, still perfect. Best value way to get one.', ['Check the warranty only covers original buyers in some places.', 'Good point. Mine had no warranty, still no regrets.']],
      ['disagree', 'Too expensive for most people. A good mid-range chair gets you 90% of the way.', ['For eight hours a day, five days a week? Cost per day says otherwise.', 'Depends on your back. Mid-range chairs gave me pain within a year.', 'Fair, but nobody needs to start with the most expensive one.']],
      [null, 'Which size did you get? I am 5\'8" and unsure between B and C.', ['B at your height, most likely. Try one in a showroom.']],
    ],
    failed: [],
  },
};

const GENERIC = [
  ['agree', 'Same here, almost exactly the same month.', ['Good to know it is not just me.']],
  ['disagree', 'Mine is fine so far at about the same age. Might depend on how you use it.', ['Maybe, but this is why the numbers matter more than one story.']],
  [null, 'Did the warranty cover it?', ['Partly. They covered parts, not labour.']],
  ['agree', 'This is the kind of thing nobody mentions at launch.', []],
];

// Sample reviewers who made their profile public. Names are invented.
const PROFILES = [
  ['longhaul_lena', 'Lena M.', 'I only review things after two years. Laptops, chairs, anything I sit at all day.'],
  ['fixit_farhan', 'Farhan K.', 'I repair before I replace. Here to say what breaks and what it cost.'],
  ['thrifty_tanvi', 'Tanvi R.', 'Cost per use is my love language. Mostly gadgets and home stuff.'],
  ['keyboard_karan', 'Karan D.', 'Developer. Opinions about keyboards, screens and batteries.'],
  ['minimal_meera', 'Meera S.', 'Fewer, better things. If I would not rebuy it, I say so.'],
  ['dad_and_dyson', 'Rohan P.', 'Two kids, one dog, everything gets tested hard.'],
  ['audiofile_arjun', 'Arjun V.', 'Headphones and earbuds, worn every day for years.'],
  ['ritu_runs', 'Ritu B.', 'Fitness gear and memberships. Did I actually keep going?'],
  ['gadget_nani', 'Shobha N.', 'Retired teacher. Kindle, phones and anything the grandkids recommend.'],
  ['deskbound_dev', 'Sam T.', 'Home office nerd. Chairs, desks, laptops.'],
];

module.exports = { DEBATES, GENERIC, PROFILES };
