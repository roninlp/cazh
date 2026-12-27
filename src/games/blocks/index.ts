import type { GameDefinition } from '../../platform/types';
import { BlocksCover } from './BlocksCover';

const blocksGame: GameDefinition = {
  id: 'blocks',
  title: 'Blocks',
  tagline: 'Three pieces, nine lines, zero chill.',
  description:
    'Drop three shapes onto a 9×9 grid. Fill a row, column or 3×3 box to shatter it — then chain clears for combos and streaks.',
  heroLede:
    'a tactile 9×9 puzzler with three pieces, big combos and suspiciously strong “one more go” energy.',
  genre: 'Puzzle',
  duration: '~3 min',
  tags: ['3D', 'Endless'],
  accent: '#d8f36a',
  order: 1,
  bestKey: 'cazh:blocks:best',
  status: 'live',
  loadComponent: () => import('./BlocksGame').then((module) => ({ default: module.BlocksGame })),
  Cover: BlocksCover,
};

export default blocksGame;
