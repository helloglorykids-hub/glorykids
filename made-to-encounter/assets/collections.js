/* The six ways (called "collections" in code). Names, senses, Scripture and
   sample activities from the blueprint; `blurb` = result explanations RES-01..06 (copy v2). */
export const COLLECTIONS = [
  { slug: 'dreamer',  name: 'The Dreamer',  sense: 'I see',        ref: 'Joseph · Genesis 37',
    activities: ['Draw a scene from a Bible story', 'Retell it with puppets', 'Make a gratitude collage'], blurb:
      "The Dreamer way is full of drawing, puppets and storytelling. God spoke to Joseph in dreams (Genesis 37:5), so these activities also help children draw and tell what they dream, and bring it to Jesus. Try one this week." },
  { slug: 'listener', name: 'The Listener', sense: 'I hear',       ref: 'Samuel · 1 Samuel 3',
    activities: ['Listen to a Bible story', 'Sing a worship song', 'Enjoy a quiet moment of prayer'], blurb:
      "The Listener way is full of stories, songs and quiet prayer. God spoke to Samuel in a voice he could hear (1 Samuel 3:4–10), and He often speaks as a low whisper (1 Kings 19:12), so these activities help children listen for Jesus, with a trusted adult." },
  { slug: 'feeler',   name: 'The Feeler',   sense: 'I feel',       ref: 'Jesus welcomes children · Mark 10:13–16',
    activities: ['Make an encouragement card', 'Name feelings during prayer', 'Thank God for a friend'], blurb:
      "The Feeler way is full of encouragement, honest prayer and time with others. These activities help children bring their feelings to Jesus, who welcomed the little ones (Matthew 19:14). Try one this week." },
  { slug: 'knower',   name: 'The Knower',   sense: 'I understand', ref: 'Jesus in the temple · Luke 2:41–52',
    activities: ['Ask a question about a Bible passage', 'Explore a verse', 'Discuss what a story teaches'], blurb:
      "The Knower way is full of questions, verses and conversation. These activities help children search Scripture for answers, as the Bereans did (Acts 17:11). Choose one to try this week." },
  { slug: 'wonderer', name: 'The Wonderer', sense: 'I discover',   ref: 'Psalm 19:1 · Psalm 104',
    activities: ['Take a nature walk', 'Notice textures and colours', 'Keep a gratitude collection'], blurb:
      "The Wonderer way is full of nature, colour and curiosity. The heavens declare the glory of God (Psalm 19:1), so these activities help children notice His creation and thank Him for it. Take one outside this week." },
  { slug: 'explorer', name: 'The Explorer', sense: 'I do',         ref: 'The Good Samaritan · Luke 10:25–37',
    activities: ['Act out a Bible story', 'Help with a family task', 'Make a practical kindness plan'], blurb:
      "The Explorer way is full of movement, helping and doing. Jesus said, \"You go, and do likewise\" (Luke 10:37), so these activities help children act out Bible stories and practise kindness. Try one this week." },
];

export const bySlug = Object.fromEntries(COLLECTIONS.map(c => [c.slug, c]));

/* "Dreamer" from "The Dreamer" — for "Try the Dreamer way!" */
export const shortName = c => c.name.replace(/^The /, '');
