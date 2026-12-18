// Detailed sample posts with photos and videos. Everything here is invented for the demo: the
// write-ups, the people, the comments, and the pictures and clips, which were drawn and animated
// from scratch (public/samples). Each post grows from a short note already in the sample data,
// so its labels (problem, would buy again, how long owned) still agree with it.
//
// by:       the sample reviewer who wrote it (lib/sample-talk.js PROFILES)
// note:     the short note it grows from (must be one of that product's sample notes)
// media:    files in public/samples; videos have a -poster.jpg
// comments: [stance, text, [replies]] — stance is agree / disagree / null. A reply starting with ^ is
//           the post's author answering; < is the person who wrote that comment; others are random owners.

const STORIES = [
  {
    product: 'macbook-pro-13-2019', by: 'keyboard_karan',
    note: 'The E key started repeating around month 13. Apple replaced the keyboard free under their keyboard programme, but I was without the laptop for a week.',
    title: 'Two years with the 2019 13-inch: the keyboard is the whole story',
    story: `Everything else about this laptop has been fine. The screen is still lovely, the speakers are better than they have any right to be, and the battery got me through most workdays in year one. But if you are thinking of buying one second-hand, the keyboard is the only thing you need to read about.

Month 13: the E key started typing twice. Not every time at first, maybe one in ten. By month 14 it was most of the time, and the space bar joined in. I recorded the clip below so the repair desk would believe me, because of course it behaved perfectly the first time I showed them.

The repair was free under the keyboard service programme. They replaced the whole top case, keyboard and battery included, so I technically got a fresher battery out of it. It took seven days. Seven days without my work laptop is not nothing.

Month 22: a different key, the R this time, started sticking. Not repeating, just mushy. Compressed air helps for a week.

Would I buy it again at the same price? No. Would I buy one used today? Only if the seller can show the keyboard was replaced, and even then I'd price in that the programme has ended. The rest of the machine deserved a better keyboard.`,
    media: [
      { kind: 'image', file: 'mbp-keyboard.jpg', caption: 'The E key, with the crumb I swear was not there when it started' },
      { kind: 'video', file: 'keyboard-repeat.webm', poster: 'keyboard-repeat-poster.jpg', caption: 'One press, two letters. Recorded for the repair desk.' },
      { kind: 'image', file: 'mbp-service.jpg', caption: 'The service slip: top case replaced, nothing to pay' },
    ],
    comments: [
      ['agree', 'Same month, same key on mine. The repair fixed it for about a year.', ['^Exactly my experience. Second failure on a different key.']],
      ['disagree', 'Mine is at three years with the replacement keyboard and zero issues. The second-generation fix seems to hold for some people.', ['^Fair. I think it depends on how dusty your room is.', 'Mine lives in a bag every day, that probably did not help.']],
      [null, 'The video is useful. Repair desks really do say "can not reproduce".', []],
    ],
    votes: 140,
  },
  {
    product: 'sony-wh-1000xm4', by: 'audiofile_arjun',
    note: 'The plastic near the hinge cracked at about two years. I never dropped them, I just fold them into the case daily.',
    title: 'Where my XM4s cracked, and why I think folding did it',
    story: `I commute with these every day, about 2.5 hours. Sound and noise cancelling are still excellent at two years, so this is not a post about the headphones being bad. It is a post about one piece of plastic.

The crack is on the right side, on the arm just above the ear cup, exactly where it swivels flat to go into the case. I circled it in the photo. It started as a hairline at around 22 months and by 24 months you could see light through it. They still work, and they still clamp, but I don't trust it.

I never dropped them. My guess is the daily fold and twist into the case. If you leave them flat on a desk they probably last much longer.

Repair quote was close to half the price of a new pair, which is where my "would buy again" went from yes to "only if cheaper".

If you own a pair: check that spot now and then. If you are buying: they are still the most comfortable pair I've owned, but budget for the hinge.`,
    media: [
      { kind: 'image', file: 'xm4-crack.jpg', caption: 'Right side, just above the cup, where it swivels' },
      { kind: 'image', file: 'xm4-case.jpg', caption: 'The daily fold into the case' },
    ],
    comments: [
      ['agree', 'Mine cracked in the exact same spot at about 20 months. Also a daily commuter.', ['^Commuters seem to be the pattern in the replies so far.']],
      ['disagree', 'Three years, folded daily, no crack. Maybe a batch thing rather than the folding?', ['^Could be. I only have one pair, so I can not tell which.']],
      [null, 'Did you try the fixed-price repair or just get a quote?', ['^Just the quote. At that price I bought something else.']],
    ],
    votes: 110,
  },
  {
    product: 'nintendo-switch', by: 'fixit_farhan',
    note: 'Drift on the left stick at month 14. Nintendo repaired it free, but I waited two weeks without controllers.',
    title: 'Stick drift, filmed with nobody touching the controller',
    story: `People told me drift was overblown until it happened to me. Month 14, left stick. In menus the cursor creeps; in games my character slowly walks to the left when I put the controller down.

The clip is the controller flat on the table with my hands off it. I filmed it because it is weirdly hard to describe and easy to see.

What I tried first: blowing out the stick, rotating it in full circles for a minute, recalibrating in settings. Recalibration helped for about two days each time.

The repair was free. The catch was two weeks without the controllers, which in a house with two kids felt longer. I bought a separate controller in the meantime and honestly that one has had no drift at all after a year, so that is what we mostly use now.

Overall the console has been brilliant for the family and I would buy it again. I would just tell anyone buying one to expect the stick issue around the one-year mark and to know the repair route before it happens.`,
    media: [
      { kind: 'video', file: 'stick-drift.webm', poster: 'stick-drift-poster.jpg', caption: 'Hands off. It still walks left.' },
      { kind: 'image', file: 'joycon.jpg', caption: 'The left stick, and the note I stuck on it for the repair' },
    ],
    comments: [
      ['agree', 'Ours drifted at 11 months. Second pair at 20. The separate controller has been fine.', []],
      ['disagree', 'We are at two and a half years with no drift. Kids play maybe an hour a day.', ['^Ours is closer to three hours a day, which probably explains it.']],
      [null, 'Thank you for the recalibration tip, that bought me a week.', []],
    ],
    votes: 95,
  },
  {
    product: 'dyson-v11', by: 'dad_and_dyson',
    note: 'Started pulsing on Eco and Medium about two years in, Boost still works. No blockage anywhere.',
    title: 'The two-year pulsing problem: everything I checked before giving up',
    story: `Two kids, one dog, daily vacuuming. For two years this was the best thing we'd bought for the house. Then it started pulsing: on, off, on, off, but only on Eco and Medium. Boost runs perfectly, which is the strange part.

The video shows the pattern. If you have the same thing, here is my checklist, all done, none of it fixed it:

Washed the filter and let it dry a full 24 hours. Emptied the bin, checked the cyclone. Ran a coin along the wand and the cleaner head for blockages. Cleaned the battery contacts. Borrowed a friend's battery for a day: same pulsing, so it is not our battery.

That leaves the machine itself, and we were just past the guarantee. The repair quote was not cheap.

Where I've landed: I still use it on Boost for the stairs and the car. A cheaper robot vacuum does the daily floors now. Would I buy it again at the same price? Only if cheaper. Two great years, but I expected more than two years at this price.`,
    media: [
      { kind: 'video', file: 'vacuum-pulse.webm', poster: 'vacuum-pulse-poster.jpg', caption: 'Eco pulses, Boost holds steady' },
      { kind: 'image', file: 'dyson-checklist.jpg', caption: 'Everything I tried, in order' },
    ],
    comments: [
      ['agree', 'Identical pattern on ours at 26 months. Boost fine, Eco pulsing.', ['^Did yours get repaired?', '<Paid for a new motor. Fine for six months so far.']],
      ['disagree', 'Ours pulsed and it was a blockage in the cleaner head I kept missing. Worth taking the roller fully out.', ['^Did that too, sadly. Good tip for others though.']],
      [null, 'The friend\'s battery test is smart. Saves buying a battery you don\'t need.', []],
    ],
    votes: 120,
  },
  {
    product: 'peloton-bike', by: 'ritu_runs',
    note: 'Rode it daily for three months. Now it holds my laundry. Try a gym first.',
    title: 'From daily rides to a clothes rack: my honest year with an exercise bike',
    story: `This is not a post about the bike being bad. The bike is well made, the classes are good, and the seat post recall was handled fine. This is a post about me, and probably about a lot of people who buy one in January.

The chart is from my own log. I rode almost every day for the first three months. Then a work project, then a holiday, then "I'll restart on Monday". Over the year I did 86 rides, and one ride in the last four months.

The photo is what it does now.

What I'd tell someone thinking about it: be honest about whether you need equipment or a habit. If you already work out regularly and want it at home, it is great. If you are buying it to become someone who works out, try a gym or a monthly class pass for three months first. If you still go in month four, buy the bike.

I'm keeping it for now because selling it means admitting the laundry wins.`,
    media: [
      { kind: 'image', file: 'bike-rides.jpg', caption: 'My rides per month, year one' },
      { kind: 'image', file: 'bike-laundry.jpg', caption: 'Current use' },
    ],
    comments: [
      ['agree', 'This is the most honest fitness post I have read. Mine is a coat rack.', []],
      ['disagree', 'Mine is at 400 rides in two years. It works if you already have the habit, like you said.', ['^Exactly. The bike was never the problem.']],
      [null, 'The "try a gym for three months first" advice should be on the box.', []],
    ],
    votes: 160,
  },
  {
    product: 'herman-miller-aeron', by: 'deskbound_dev',
    note: 'Painful to pay for. After two years of 9-hour days it has already cost me less per day than coffee.',
    title: 'The chair maths after two years of 9-hour days',
    story: `I put off buying a good chair for years because of the price. Here is the maths I wish someone had shown me.

I sit at a desk about 250 days a year, usually nine hours. Two years is 500 days. Divided out, the chair has cost me less per working day than my office coffee, and it will keep getting cheaper because it shows no sign of wearing out. The notebook photo has the sums.

The bigger thing does not fit in a sum. With my old chair I had back pain most weeks. In the two years since, I can count the bad days on one hand. I can't prove the chair did that, but I know which way I'd bet.

Nothing has broken. The mesh looks new, the tilt still works, the arms still adjust. The long warranty is part of why I trusted the price.

If you are choosing between this and a cheaper chair you'll replace in two years, work out the cost per day for both. If you sit this much, the number is smaller than it looks.`,
    media: [
      { kind: 'image', file: 'chair-desk.jpg', caption: 'Where I spend nine hours a day' },
      { kind: 'image', file: 'chair-maths.jpg', caption: 'The sums' },
    ],
    comments: [
      ['agree', 'Bought one used for less than half. Same conclusion, even cheaper per day.', ['^Used is the move if you can find one in good shape.']],
      ['disagree', 'Didn\'t fit me at all. Size matters a lot with these, try before buying.', ['^Good point, I should have said that. Mine is the middle size.']],
      [null, 'Cost per day is the right way to think about anything you use daily.', []],
    ],
    votes: 105,
  },
  {
    product: 'kindle-paperwhite-2018', by: 'gadget_nani',
    note: 'Two years and around 80 books. Charge it once a month. Nothing else I own is this reliable.',
    title: '80 books later: an e-reader report from a 68-year-old',
    story: `My grandson set this up for me two years ago and I was sure I'd go back to paper within a month. I have read about 80 books on it.

The things that made me keep using it: I can make the letters as big as I like, which matters more every year. The light means I can read in bed without waking my husband. It weighs nothing, so my wrists don't ache. And it lasts so long on a charge that I only plug it in once a month, usually when it reminds me.

Nothing has gone wrong. It has been dropped twice onto the carpet and once onto the bathroom tiles in its cover.

The only thing I miss is lending a book to a friend.

Would I buy it again? Yes, and I have, for my sister.`,
    media: [
      { kind: 'image', file: 'ereader-bedside.jpg', caption: 'Where it lives' },
    ],
    comments: [
      ['agree', 'Bought one for my mother after reading this. Big text was the reason.', ['^I hope she enjoys it as much as I do.']],
      [null, 'Lending is the one thing I miss too.', []],
    ],
    votes: 90,
  },
  {
    product: 'airpods-pro-1', by: 'audiofile_arjun',
    note: 'Battery went from about 4.5 hours to around 90 minutes by month 20, and they cannot be repaired.',
    title: 'I tested my earbuds\' battery every month for 20 months',
    story: `Every month I played the same playlist at the same volume from a full charge until they died, and wrote down the time. I'm a little obsessive, but it means this is a real curve rather than a feeling.

Month 0: about 4.5 hours. It barely moved for the first six months. Then it fell steadily, and faster in the second year. By month 20: about 90 minutes. The chart is the whole log.

In daily life that means four case charges a day on a long commute. Calls die mid-meeting.

The part that changed my verdict: the buds can't really be repaired, so the battery decides how long they last. At this price, two years of good battery life feels short.

Sound and noise cancelling are still good. If you use earbuds for a couple of hours a day you may never notice. If you're on them half the day like me, plan for about two years.`,
    media: [
      { kind: 'image', file: 'buds-battery.jpg', caption: 'Hours per full charge, tested monthly' },
      { kind: 'image', file: 'buds-case.jpg', caption: 'Back in the case, again' },
    ],
    comments: [
      ['agree', 'My curve looks almost the same, I just never wrote it down. Thanks for doing this.', []],
      ['disagree', 'Mine still do about 3 hours at two years. I use them maybe an hour a day though.', ['^That fits: fewer cycles, slower fade.']],
      [null, 'This kind of data is exactly what this app is for.', []],
    ],
    votes: 130,
  },
  {
    product: 'iphone-12', by: 'gadget_nani',
    note: 'Battery health hit 81% by month 22 and I was charging by mid-afternoon.',
    title: 'What 81% battery health actually feels like',
    story: `The phone itself is lovely and still fast. This post is only about the battery, because the number on the settings screen didn't tell me much until I lived with it.

At 100% I'd finish the day with a third left. At about 90% I'd finish with a little left. At 81%, which is where I was at month 22, I was looking for a charger by about 3pm on any day with video calls or maps.

The screenshot shows 612 charge cycles in 22 months. I charge every night and often top up in the car, so that number is probably higher than most people's.

My advice: when you get near 80%, replace the battery rather than the phone. I didn't, I upgraded, and I think that was the wrong call.`,
    media: [
      { kind: 'image', file: 'phone-battery.jpg', caption: 'Battery health at 22 months' },
    ],
    comments: [
      ['agree', 'Replaced my battery at 79%. Felt like a new phone for a fraction of the price.', []],
      [null, 'Useful to see the cycle count next to the percentage.', []],
    ],
    votes: 70,
  },
  {
    product: 'macbook-air-m1', by: 'minimal_meera',
    note: 'Two years, no fan, no noise, still lasts a full workday. Best money I have spent on a computer.',
    title: 'A full workday on one charge, two years in',
    story: `I filmed a normal workday as a time-lapse because people keep asking whether the battery has held up. It has.

9:00 to 18:30, unplugged: email, two video calls, a lot of spreadsheets, and an hour of photo edits. It finished on 24%. On day one I'd probably have ended on 40%, so there is some wear, but not enough to change how I work.

And it is silent, because there is no fan. After years of laptops that sounded like hairdryers on video calls, I still notice the silence.

Nothing has broken. The only thing I'd change is the memory: I bought the smallest option and I feel it when I have too many tabs and a photo editor open.

Would I buy it again at the same price? Yes, with more memory.`,
    media: [
      { kind: 'video', file: 'laptop-day.webm', poster: 'laptop-day-poster.jpg', caption: 'One workday, 9:00 to 18:30, on battery' },
      { kind: 'image', file: 'laptop-cafe.jpg', caption: 'Its usual office' },
    ],
    comments: [
      ['agree', 'Same experience. The silence is the thing I would miss most.', []],
      ['disagree', 'The small memory option was a real limit for me with video work. I replaced mine for that alone.', ['^Yes, memory is the one thing to get right on this one.']],
      [null, 'The time-lapse is a great idea. More posts should show a real day.', []],
    ],
    votes: 115,
  },
  {
    product: 'northloom-hybrid', by: 'longhaul_lena',
    note: 'A visible dip on my side by month 15. Warranty says 3 cm is "normal".',
    title: 'How I measured my mattress dip (and why the warranty didn\'t cover it)',
    story: `By month 15 I was waking up rolled into a hollow on my side of the bed. My partner's side was fine. The warranty only covers dips deeper than 3 cm, so I measured properly before calling.

How to measure: strip the bed. Stretch a string tight from one edge to the other across the dip. Stand a ruler where the gap is biggest and read it. Mine was 3.2 cm, so just over the line. The video shows the low-tech version too: a ball put on the edge rolls straight into the hollow.

The company asked for photos from three angles, the receipt and the law label. They agreed it was over the limit but said measurements under load don't count, and without load it was "within normal range". We went back and forth for a month.

What I'd tell a buyer: rotate it every month from day one, not when you notice a problem. And read the sag clause in the warranty before you buy, because a few millimetres decide everything.

It also sleeps warm, which I didn't expect from a hybrid.`,
    media: [
      { kind: 'image', file: 'mattress-dip.jpg', caption: 'String across the top, ruler in the dip: 3.2 cm' },
      { kind: 'video', file: 'mattress-ball.webm', poster: 'mattress-ball-poster.jpg', caption: 'The ball test' },
    ],
    comments: [
      ['agree', 'The ball test is brilliant. Doing this tonight.', ['^Let us know what you find.']],
      ['agree', 'Same clause, same argument with the company. Rotate monthly is the right advice.', []],
      ['disagree', 'Some settling in the first year is normal for any foam layer. 3 cm feels like a fair line to me.', ['^Fair, but mine kept getting deeper after that.']],
    ],
    votes: 125,
  },
  {
    product: 'ironhouse-annual', by: 'thrifty_tanvi',
    note: 'I paid for a year and went for six weeks. Buy monthly first.',
    title: 'My gym year in one picture: 11 visits',
    story: `Every square in the picture is a day of my membership year. The pink ones are the days I went. You can see exactly when it fell apart: a strong January, a few visits in February, then one guilty visit in May.

The annual plan was cheaper per month than paying monthly, which is why I bought it. But cheaper per month only matters if you go. Divided by 11 visits it was the most expensive exercise I've ever done.

Nothing was wrong with the gym. It got crowded in the evenings, which gave me an excuse, but I was the problem.

What I do now: a monthly plan at a smaller place near home, and I only renew if I went at least eight times that month. This app's renewal reminder told me my cost per visit before the annual plan renewed, which is the only reason I cancelled in time.`,
    media: [
      { kind: 'image', file: 'gym-visits.jpg', caption: 'One square per day; pink is a visit' },
    ],
    comments: [
      ['agree', 'Mine was 9 visits. The annual discount gets everyone.', []],
      [null, 'The "renew only if I went 8 times" rule is going on my fridge.', []],
    ],
    votes: 100,
  },
  {
    product: 'kettlewise-af4', by: 'thrifty_tanvi',
    note: 'Coating started flaking in the basket around month 13. Replacement basket costs a third of the fryer.',
    title: 'My air fryer basket is flaking. Here\'s what I\'d do differently',
    story: `Around month 13 I noticed dark flecks on my potatoes. The non-stick coating in the basket had started to lift in two places, circled in the photo.

I can't say for sure what caused it. Things I did that probably didn't help: metal tongs sometimes, the scouring side of the sponge on burnt bits, and the dishwasher a few times even though the manual says hand wash.

The replacement basket costs about a third of the price of the whole fryer, which feels like a lot for one part.

The fryer itself still heats perfectly. If you buy one: wooden or silicone tongs only, soft sponge, no dishwasher, and a paper liner for anything sticky. And check whether replacement baskets are sold at all before you choose a model.`,
    media: [
      { kind: 'image', file: 'fryer-basket.jpg', caption: 'Two flaking patches, month 13' },
    ],
    comments: [
      ['agree', 'Same thing at about a year. Silicone tongs from day one on the new one.', []],
      ['disagree', 'Mine has been in the dishwasher weekly for two years and is fine. Maybe the coating varies.', ['^Possibly. I only have the one to compare.']],
    ],
    votes: 75,
  },
  {
    product: 'foldone-14', by: 'fixit_farhan',
    note: 'The hinge cracked at month ten. Repair took three weeks.',
    title: 'The hinge on my thin laptop cracked at month ten',
    story: `I open and close this laptop maybe ten times a day, always from the middle of the lid. At month ten I heard a crack and the hinge cover on the right split, circled in the photo. The lid still opened, but it wobbled and the cover kept catching.

The repair was under warranty but took three weeks because the part had to be ordered. I had no backup laptop for work.

After the repair the hinge is stiffer than it was new, which I actually prefer.

My guess is the thin design puts a lot of force on a small hinge. If you're choosing between this and a slightly thicker model, that's worth weighing. And if you buy it, register the warranty on day one; it made the repair much quicker to start.`,
    media: [
      { kind: 'image', file: 'laptop-hinge.jpg', caption: 'Right hinge cover, cracked at month ten' },
    ],
    comments: [
      ['agree', 'Mine went at 14 months, left side. Same three-week wait.', []],
      [null, 'Did they replace just the cover or the whole hinge?', ['^The whole hinge assembly, both sides.']],
    ],
    votes: 85,
  },
];

module.exports = { STORIES };
