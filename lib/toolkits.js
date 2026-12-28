/* The Made to Encounter family toolkits: what each pack page says. Price and files come from the shop.
   Each one is also a pack in the member library with the same id as its slug (section: activities). */
const way = (key, name, follow, d, five, steps, stories) => ({ key, name, slug: `made-to-encounter-${name.toLowerCase()}-toolkit`, follow, d, five, steps, stories });
const WAYS = [
  way('explorer', 'Explorer', 'Follow where Jesus leads', 'For the child who’s always first to help. Thirty days of Bible stories, prayers and small kindnesses to do with Jesus.', 'Go with Jesus', 'Look, Ask, Go and Tell Him',
    ['Bartimaeus calls out (Mark 10:46–52)', 'Zacchaeus in the tree (Luke 19:1–10)', 'A boy shares his lunch (John 6:1–13)', 'Jesus washes feet (John 13:1–15)', 'Ananias visits Saul (Acts 9:10–19)', 'The Good Samaritan (Luke 10:33–35)', 'Through the roof (Mark 2:1–12)', 'Mary and Martha (Luke 10:38–42)']),
  way('feeler', 'Heart-Keeper', 'Open your heart to Jesus', 'For the child who feels everything deeply. Thirty days of Bible stories and prayers for bringing every feeling to Jesus.', 'Tell Jesus how you feel', 'Notice, Tell, Stay and Carry',
    ['Jesus welcomes the children (Mark 10:13–16)', 'David’s honest prayer (Psalm 13)', 'Jesus calms the storm (Mark 4:35–41)', 'Jesus cries with Mary (John 11:32–36)', 'Hand Him your worries (1 Peter 5:7)', 'Jesus heals a man’s hand (Mark 3:1–5)', 'The lost son comes home (Luke 15:11–24)', 'Abba, Father (Romans 8:15–16)']),
  way('listener', 'Listener', 'Listen with the Holy Spirit', 'For the child who loves songs, stories and quiet moments. Thirty days of Scripture, worship and listening prayer.', 'Listen with the Holy Spirit', 'Settle, Hear, Ask, then Check and thank',
    ['God calls Samuel (1 Samuel 3:1–10)', 'Elijah on the mountain (1 Kings 19:11–13)', 'Jesus promises the Helper (John 14:16–17, 26)', 'Supper at Emmaus (Luke 24:30–32)', 'A psalm of thanks (Psalm 100)', '“Teach us to pray” (Luke 11:1–4)', 'The Good Shepherd (John 10:14, 27)', 'Hold on to what is good (1 Thessalonians 5:21)']),
  way('knower', 'Word-Lover', 'Learn from His Word', 'For the child who asks “why?” about everything. Thirty days in the Bible with Jesus, with room for every question.', 'Open His Word with Him', 'Ask, Read, Wonder and Keep',
    ['Jesus in the temple at twelve (Luke 2:41–52)', 'Ezra reads to the crowd (Nehemiah 8:1–12)', 'Nicodemus asks Jesus (John 3:1–10)', 'The road to Emmaus (Luke 24:13–35)', 'Thomas and his doubts (John 20:24–29)', 'The people of Berea (Acts 17:10–12)', 'The tree by the stream (Psalm 1:1–3)', 'Ask God for wisdom (James 1:5)']),
  way('dreamer', 'Dreamer', 'Offer Jesus your dreams and pictures', 'For the child who thinks in pictures. Thirty days of Bible stories to imagine, draw and talk over with Jesus.', 'Show Jesus what you see', 'Hear, Picture, Show and Check',
    ['Jacob’s stairway (Genesis 28:10–17)', 'Bezalel the artist (Exodus 35:30–35)', 'Peter at Pentecost (Acts 2:14–21)', 'Jesus calms the storm (Mark 4:35–41)', 'Joseph and Pharaoh’s dreams (Genesis 41:14–16)', 'Daniel and the king’s dream (Daniel 2:26–28)', 'Peace at bedtime (Psalm 4:8)', 'Daniel writes his dream down (Daniel 7:1)']),
  way('wonderer', 'Wonderer', 'Wonder at what He made', 'For the child who stops to look at snails. Thirty days of noticing what Jesus made and thanking Him for it.', 'Look at it with Jesus', 'Stop, Look, Ask and Praise',
    ['The sky speaks (Psalm 19:1–6)', 'All made through Jesus (Colossians 1:15–17)', '“Look at the birds” (Matthew 6:25–34)', 'In the beginning (Genesis 1:1–5)', 'Four small creatures (Proverbs 30:24–28)', 'Creation praises God (Psalm 148)', 'The growing seed (Mark 4:26–29)', 'Not one sparrow forgotten (Matthew 10:29–31)'])
];
const BUNDLE = 'made-to-encounter-toolkit-bundle', QUIZ = '/made-to-encounter/quiz/';
const pic = (k, n) => `/images/packs/toolkits/${k}-${n}.webp`;
const faq = one => [
  ['What ages is it for?', 'Ages 3 to 13. One page shows you how to use it with ages 3 to 5, 6 to 8 and 9 to 13.'],
  ['How much time does it take?', 'A few minutes a day is enough. There is nothing to prepare for most days, and if you miss one, you carry on with the next.'],
  ['What do I need?', 'A Bible, a printer and a few things you already have at home, like paper and crayons.'],
  ['How is the toolkit different from the free guide?', 'The free guide is six pages with one Bible story. ' + (one ? 'The toolkit is 32 pages' : 'Each toolkit is 32 pages') + ', with ten guides, a 30-day plan, a family week, conversation starters, cards and a chart.'],
  ['I’m a member. Do I need to buy it?', 'No. All six toolkits are included in Membership. Log in and download them from your library.'],
  ['Is it a subscription?', 'No. You pay once and keep it. You can download it again anytime from your account.'],
  ['Can I get a refund after purchase?', 'Digital downloads are generally non-refundable once delivered, since the files are instantly accessible. If something is genuinely wrong with your download, contact us and we’ll make it right.']
];
const howTo = ['Download the PDF right after checkout and print the pages you want.', 'Read the first guide yourself. It takes a few minutes.', 'Start the 30-day plan on any day, and put the chart on the fridge.', 'Keep the cards by the bed or in a lunch box.'];
// keep a Bible reference on one line
const whole = t => t.replace(/\([^)]*\)$/, r => r.replace(/ /g, '\u00a0').replace(/–/g, '\u2060–\u2060'));
const pages = {}, copy = {};
WAYS.forEach((w, i) => {
  const full = `The ${w.name} Toolkit`, p = n => pic(w.key, n);
  pages[w.slug] = {
    kit: true, member: true, dir: 'toolkits', cover: p(1), h1: full, sub: `Made to Encounter: ${w.follow}`, name: full, d: w.d, bundle: BUNDLE,
    pics: [[p(1), 'Cover'], [p(2), 'The first of ten guides'], [p(12), `Five minutes with Jesus: ${w.five}`], [p(13), 'Ideas for every age'], [p(14), 'Days 1 to 3 of the 30-day plan'], [p(24), 'Things to talk about'], [p(26), '7-day family week'], [p(29), 'Cut-out Bible cards'], [p(31), 'A page of their own']], fan: [2, 7, 4],
    head: 'What’s inside', word: '', weeks: [
      [p(2), 'Ten guides for you', '', '', 'Each one has a Bible story, ideas for home and a prayer to pray together.'],
      [p(12), w.five, '', '', `Four small steps your child can do any day: ${w.steps}.`],
      [p(14), 'A 30-day plan', '', '', 'A Bible moment, a prayer and something to enjoy together, every day.'],
      [p(24), '20 things to talk about', '', '', 'Good questions for the car, the table or bedtime.'],
      [p(26), 'A 7-day family week', '', '', 'One short Bible moment a day for everybody at home.'],
      [p(29), 'Cards and a fridge chart', '', '', 'Bible truths to cut out and keep, and a star for every day.']],
    inTitle: 'It all starts with the Bible', inLead: 'These are some of the stories and passages you’ll read together.', list: w.stories.map(whole)
  };
  copy[w.slug] = {
    metaTitle: `The ${w.name} Toolkit: 30-Day Family Devotions for Kids`,
    metaDesc: `${w.d.split('. ')[0]}: a 32-page printable toolkit with a 30-day devotional plan, prayers, Bible cards and a family week. Ages 3 to 13.`,
    desc: [`Every child is made to encounter Jesus, and children often enjoy time with Him in different ways. The ${w.name} Toolkit is for parents who’ve noticed that one of those ways fits their child well.`,
      'It’s 32 pages to print and use at home. You don’t have to do all of it. Open the Bible together, choose one thing and enjoy being with Jesus.',
      'Children grow and change, so you’re not putting your child in a box. If you’re not sure where to begin, the free quiz can help you choose.'],
    howTo, faq: faq(true), relatedPacks: [BUNDLE, WAYS[(i + 1) % 6].slug, WAYS[(i + 2) % 6].slug]
  };
});
pages[BUNDLE] = {
  kit: true, member: true, dir: 'toolkits', cover: pic('bundle', 1), h1: 'All six Made to Encounter toolkits', sub: 'One for every way your child enjoys time with Jesus', name: 'All Six Toolkits', all: true,
  d: 'For families with more than one child, or one child who loves a bit of everything. You get all six toolkits, 192 pages in total, to print as you need them.',
  pics: [[pic('bundle', 1), 'All six toolkits'], ...WAYS.map(w => [pic(w.key, 1), `The ${w.name} Toolkit`]), [pic('explorer', 12), 'Five minutes with Jesus'], [pic('wonderer', 29), 'Cut-out Bible cards']], fan: [7, 8, 5],
  head: 'Six ways to be with Jesus', word: '', weeks: WAYS.map(w => [pic(w.key, 1), `The ${w.name}`, '', '', w.d.split('. ')[0] + '.']),
  inTitle: 'In every toolkit', inLead: 'Each one is a separate 32-page PDF, so you can print one now and save the rest.', list: ['Ten guides for parents', 'A five-minute time with Jesus', 'Ideas for every age', 'A 30-day plan', '20 things to talk about', 'A 7-day family week', 'Bible cards to cut out', 'A 30-day fridge chart', 'A page for your child to fill']
};
copy[BUNDLE] = {
  metaTitle: 'Family Devotions for Kids: All Six Printable Toolkits',
  metaDesc: 'Six printable family devotional toolkits for kids ages 3 to 13. Each has a 30-day plan, Bible stories, prayers, cards and a family week. 192 pages.',
  desc: ['Every child is made to encounter Jesus. One loves to help, another asks questions all day and another wants to draw. These six toolkits give you a way to begin with each of them.',
    'Brothers and sisters can each have their own, and you can swap when one of them wants something new. Every toolkit opens the Bible first and keeps the time together short.'],
  howTo: ['Download the six PDFs right after checkout.', 'Choose one toolkit to begin with. The free quiz can help you.'].concat(howTo.slice(1)), faq: faq(false), relatedPacks: WAYS.slice(0, 3).map(w => w.slug)
};
module.exports = { WAYS, BUNDLE, QUIZ, pages, copy };
