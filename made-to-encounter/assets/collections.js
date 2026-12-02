/* The six guides (called "collections" in code), copy v3.
   Listed in FOLLOW order (Explorer, Heart-Keeper, Listener, Word-Lover, Dreamer,
   Wonderer): every list of guides on the site uses this order. Only the quiz
   prompts rotate. Slugs are unchanged IDs: feeler = Heart-Keeper, knower = Word-Lover.

   follow      the FOLLOW line ("F · Follow where Jesus leads")
   focus       one-line description
   ref         Scripture references
   parent      results "Parent line"
   invitation  results "Invitation for kids"
   prayer      results "Prayer" (quotation marks added when shown) */
export const COLLECTIONS = [
  { slug: 'explorer', letter: 'F', follow: 'Follow where Jesus leads', name: 'The Explorer',
    focus: 'Responding to Jesus through action', ref: 'Luke 10:25–37; Galatians 5:22–25',
    parent: 'Your child seems to love getting involved and helping. Jesus loves to walk with kids as they do.',
    invitation: 'Think of someone who could use a friend. Ask Jesus, “How do You love them?” Then take one step to show them love, with Him beside you.',
    prayer: 'Jesus, I want to follow You. Holy Spirit, help me love like You do.' },
  { slug: 'feeler', letter: 'O', follow: 'Open your heart to Jesus', name: 'The Heart-Keeper',
    focus: 'The love and comfort of Jesus', ref: 'Mark 10:13–16; Romans 8:15–16',
    parent: 'Your child seems to notice feelings and people. Jesus loves to hold that tender heart.',
    invitation: 'Tell Jesus how you’re feeling, and let Him love you right there. Then pray, “Father, I belong to You. Thank You for loving me.”',
    prayer: 'Father, I belong to You. Holy Spirit, help me know I’m loved.' },
  { slug: 'listener', letter: 'L', follow: 'Listen with the Holy Spirit', name: 'The Listener',
    focus: 'Listening prayer and worship', ref: '1 Samuel 3:1–10; John 14:26',
    parent: 'Your child seems to love songs, stories and quiet moments. The Holy Spirit loves to be with them there.',
    invitation: 'Take a quiet moment with Jesus. You can pray, “Holy Spirit, You’re my Helper. Help me hear what Jesus wants me to know.” Then just be with Him.',
    prayer: 'Jesus, I’m here. Holy Spirit, thank You for being my Helper.' },
  { slug: 'knower', letter: 'L', follow: 'Learn from His Word', name: 'The Word-Lover',
    focus: 'Scripture and honest questions', ref: 'Luke 2:41–52; John 14:26',
    parent: 'Your child seems to love questions and stories. Jesus loves every “why?”',
    invitation: 'Bring a real question to Jesus. Read or remember His words with Him beside you, and ask the Holy Spirit to help you understand. It’s okay to say, “I don’t know yet.”',
    prayer: 'Jesus, thank You that I can ask You anything. Holy Spirit, help me understand.' },
  { slug: 'dreamer', letter: 'O', follow: 'Offer Jesus your dreams and pictures', name: 'The Dreamer',
    focus: 'Pictures, dreams and imagination', ref: 'Genesis 37:5–11; Acts 2:17; 1 Corinthians 2:16',
    parent: 'Your child seems to think in pictures, drawing and imagination. Jesus made that, and He loves to share it with them.',
    invitation: 'Sit with Jesus in a Bible story and picture yourself there. Draw what stands out and show it to Him. Ask the Holy Spirit to help you notice what it shows you about Jesus.',
    prayer: 'Jesus, thank You for my imagination. Show me what You want me to notice.' },
  { slug: 'wonderer', letter: 'W', follow: 'Wonder at what He made', name: 'The Wonderer',
    focus: 'Creation, wonder and worship', ref: 'Psalm 19:1–4; Psalm 104:24; Colossians 1:16',
    parent: 'Your child seems to notice beautiful things. Jesus made all of it and loves to enjoy it with them.',
    invitation: 'When something outside catches your eye, look at it together with Jesus a little longer. Tell Him what you noticed and thank Him for it.',
    prayer: 'Jesus, thank You for making this. I love looking at it with You.' },
];

export const bySlug = Object.fromEntries(COLLECTIONS.map(c => [c.slug, c]));

/** FOLLOW position, for sorting any subset of guides (e.g. a tie) into display order. */
export const followIndex = slug => COLLECTIONS.findIndex(c => c.slug === slug);

/* "Explorer" from "The Explorer" — short chooser buttons */
export const shortName = c => c.name.replace(/^The /, '');
