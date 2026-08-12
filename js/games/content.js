/* Bundled text content for Verbal Memory (word pool) and the Typing Test
   (passages). Kept local — no external fetch (static-site requirement). */

export const WORDS = [
  'river', 'candle', 'mirror', 'garden', 'pocket', 'thunder', 'velvet', 'anchor',
  'lantern', 'meadow', 'pebble', 'copper', 'silent', ' member', 'orbit', 'pillow',
  'ribbon', 'saddle', 'timber', 'walnut', 'basket', 'cactus', 'dolphin', 'ember',
  'falcon', 'glacier', 'harbor', 'island', 'jacket', 'kettle', 'ladder', 'magnet',
  'noodle', 'острів', 'olive', 'parlor', 'quartz', 'rocket', 'saloon', 'tunnel',
  'umbrella', 'violet', 'wander', 'yellow', 'zephyr', 'almond', 'bridge', 'clover',
  'domino', 'engine', 'feather', 'gravel', 'hollow', 'indigo', 'jungle', 'kitten',
  'lily', 'marble', 'nectar', 'pigeon', 'quiver', 'rustle', 'summit', 'tomato',
  'urchin', 'vessel', 'wallet', 'yonder', 'zigzag', 'apricot', 'blanket', 'compass',
  'diamond', 'echo', 'forest', 'grotto', 'helmet', 'igloo', 'jasmine', 'koala',
  'lagoon', 'mosaic', 'needle', 'oyster', 'palace', 'quilt', 'ranch', 'sparrow',
  'trophy', 'unicorn', 'violin', 'willow', 'yogurt', 'zebra', 'acorn', 'basil',
].filter((w) => /^[a-z]+$/.test(w)); // keep it clean/ASCII

export const PASSAGES = [
  'The quick brown fox jumps over the lazy dog while the morning sun rises slowly above the quiet hills.',
  'Focus is a skill you can train. A calm mind moves faster than a busy one, and small steady habits win.',
  'Every expert was once a beginner who refused to give up. Practice with patience and the results will follow.',
  'Deep work happens when distractions fade away. Clear your desk, silence your phone, and begin the next task.',
  'A gentle rain fell over the sleeping town as the last train slipped quietly into the empty station.',
  'Speed comes from precision, not from panic. Type the words you see and let your rhythm carry the rest.',
];
