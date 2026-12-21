import { sha256Words } from './engine.js';
const A = ['Diamond', 'Paper', 'Sleepy', 'Greedy', 'Lucky', 'Salty', 'Turbo', 'Broke', 'Based', 'Jumpy', 'Smooth', 'Rowdy', 'Cosmic', 'Rusty', 'Golden', 'Sneaky'];
const B = ['Ape', 'Whale', 'Bull', 'Bear', 'Shrimp', 'Frog', 'Hound', 'Moose', 'Possum', 'Rooster', 'Goat', 'Badger', 'Catfish', 'Raccoon', 'Mule', 'Falcon'];
export function nameFor(id) {
  const w = sha256Words('name:' + id);
  return `${A[w[0] % 16]}${B[w[1] % 16]}${100 + (w[2] % 900)}`;
}
