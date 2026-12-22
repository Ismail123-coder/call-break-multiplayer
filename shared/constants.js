export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];

export const SUIT_SYMBOLS = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

export const SUIT_ORDER = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

export const RANKS = [
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4', value: 4 },
  { label: '5', value: 5 },
  { label: '6', value: 6 },
  { label: '7', value: 7 },
  { label: '8', value: 8 },
  { label: '9', value: 9 },
  { label: '10', value: 10 },
  { label: 'J', value: 11 },
  { label: 'Q', value: 12 },
  { label: 'K', value: 13 },
  { label: 'A', value: 14 },
];

export const TRUMP_SUIT = 'spades';
export const TOTAL_ROUNDS = 5;
export const PLAYER_COUNT = 4;
export const CARDS_PER_HAND = 13;

export const BOT_PROFILES = [
  { name: 'Waseem', avatar: '🦁', color: '#f59e0b' },
  { name: 'Khadeem', avatar: '🦊', color: '#ec4899' },
  { name: 'ferdeen', avatar: '🦅', color: '#38bdf8' },
];

export const QUICK_REACTIONS = ['👏', '🔥', '😎', '😅', '😱', '🤔', '👑', '💥'];

export const QUICK_MESSAGES = [
  'Nice bid!',
  'Well played!',
  'Oops!',
  'Watch out ♠️',
  'Good luck!',
  'Close round!',
];

export const GAME_PHASES = {
  LOBBY: 'lobby',
  REDEAL_CHECK: 'redeal_check',
  BIDDING: 'bidding',
  PLAYING: 'playing',
  ROUND_END: 'round_end',
  GAME_OVER: 'game_over',
};

export const AUTO_PLAY_TIMEOUT_SECONDS_DEFAULT = 60;
export const AUTO_PLAY_MESSAGE = 'Auto-play is on. Tap anywhere to take control.';

export const DIAMONDS_PER_WIN_DEFAULT = 50;
export const LEADERBOARD_MIN_MATCHES_DEFAULT = 3;
export const SESSION_EXPIRY_DAYS_DEFAULT = 15;
export const DEFAULT_CARD_DESIGN = 'classic-red';

export const PLAYER_AVATARS = [
  '😎',
  '👑',
  '🦁',
  '🦊',
  '🦅',
  '🐯',
  '🐼',
  '🐺',
  '🎴',
  '🃏',
  '🔥',
  '💎',
  '⚡',
  '🌟',
  '🎯',
  '🏆',
];

export const CARD_BACK_DESIGNS = [
  {
    id: 'classic-red',
    name: 'Classic Red',
    description: 'Timeless crimson lattice back included for every player.',
    price: 0,
    animated: false,
    rarity: 'Starter',
  },
  {
    id: 'royal-blue',
    name: 'Royal Blue',
    description: 'Deep sapphire casino weave with crisp silver trim.',
    price: 100,
    animated: false,
    rarity: 'Classic',
  },
  {
    id: 'midnight-black',
    name: 'Midnight Black',
    description: 'Stealth obsidian carbon finish with subtle slate sheen.',
    price: 200,
    animated: false,
    rarity: 'Rare',
  },
  {
    id: 'golden-luxury',
    name: 'Golden Luxury',
    description: 'Champagne gold filigree inspired by high-roller tables.',
    price: 350,
    animated: false,
    rarity: 'Epic',
  },
  {
    id: 'neon-purple',
    name: 'Neon Purple',
    description: 'Vibrant electric violet geometry with glowing borders.',
    price: 400,
    animated: false,
    rarity: 'Epic',
  },
  {
    id: 'emerald-green',
    name: 'Emerald Green',
    description: 'Signature velvet emerald matching the royal felt arena.',
    price: 500,
    animated: false,
    rarity: 'Epic',
  },
  {
    id: 'aurora-prism',
    name: 'Aurora Prism',
    description: 'Animated iridescent wave shimmering across the card back.',
    price: 750,
    animated: true,
    rarity: 'Premium Animated',
  },
  {
    id: 'dragon-ember',
    name: 'Dragon Ember',
    description: 'Animated molten ember pulse with forged crimson glow.',
    price: 900,
    animated: true,
    rarity: 'Premium Animated',
  },
  {
    id: 'celestial-gold',
    name: 'Celestial Gold',
    description: 'Animated starlight sweep over gilded royal navy silk.',
    price: 1200,
    animated: true,
    rarity: 'Legendary Animated',
  },
];

export const CARD_BACK_MAP = Object.fromEntries(CARD_BACK_DESIGNS.map((d) => [d.id, d]));

export const VIRTUAL_CURRENCY_NOTICE =
  'Diamonds are virtual in-game rewards with no cash value and cannot be withdrawn.';

