// Community versions. Same game, same live chart, same players; their look and words.
// To add one: add it here, put its files in public/brands/<id>/, run `node scripts/brand.mjs`.
const candle = `<defs><linearGradient id="w" x1="0" x2="1"><stop offset="0" stop-color="#2f9e2c"/><stop offset=".45" stop-color="#7be04b"/><stop offset="1" stop-color="#14571c"/></linearGradient><radialGradient id="f" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#fffbe6"/><stop offset=".5" stop-color="#ffd772"/><stop offset="1" stop-color="#ff8a2b"/></radialGradient></defs><path d="M20 31q1-4 12-5q11-3 13 0v32q-1 4-12.500 4t-12.500-4z" fill="url(#w)"/><ellipse cx="32.500" cy="29" rx="11.500" ry="3.600" fill="#a6f07a"/><path d="M24 35v20" stroke="#d9ffc4" stroke-width="2.400" stroke-linecap="round" opacity=".7"/><path d="M27 56v-4M31 53v-6M35 49v-6M39 45v-7" stroke="#c9ff9e" stroke-width="2.600"/><path d="M32.500 29v-6" stroke="#2a1a0c" stroke-width="2" stroke-linecap="round"/><path d="M32.500 1q9 12 6 19q-2 5-6 5t-6-5q-3-7 6-19z" fill="url(#f)"/>`;

export const BRANDS = {
  cfb: {
    name: ['Candle Fart', 'Boom'],
    title: 'Candle Fart Boom: the game',
    about: 'A live chart that burns, dips and mostly climbs, until it goes BOOM. Sell before it does.',
    theme: { id: 'cfb', size: 56, name: 'the CFB candle', art: candle, hat: null, colors: { bg: '#06100c', card: '#0b1a14', edge: '#23483a', gold: '#ffa23f', rug: '#2f8f2c', up: '#5fe45a' } },
    words: {
      crash: 'BOOM', ended: 'Boom! Next round soon', button: 'Boom', after: 'Then it went boom.',
      late: 'Too late. It already went boom.',
      rule: ["Don't go boom.", 'At some random moment it blows up and drops to zero, and anyone still in loses their bet.'],
    },
    puffs: '#8fe08a',             // a little gas on every green candle
    floor: 'wax',
    boom: 'brands/cfb/boom.mp4',  // plays over the chart when it crashes
    note: 'Made by the creator of $CFB, who earns fees when it trades. The chips here are free, have no cash value, and are not $CFB.',
    links: [['Website', 'https://candlefartboom.vision'], ['Telegram', 'https://t.me/candlefartboom1'], ['$CFB on Jupiter', 'https://jup.ag/tokens/8kEE62aCgyRnPTSuqSxZM8jK6TMyi6FPmW3ACKxhjupx']],
  },
};
