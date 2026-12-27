import type { GameDefinition } from '../../platform/types';
import { FruitMergeCover } from './FruitMergeCover';
import { FruitMerge } from './FruitMerge';

const fruitMergeGame: GameDefinition = {
  id: 'fruit-merge',
  title: 'Fruit Merge',
  tagline: 'Drop two. Grow a watermelon.',
  description:
    'Drop small fruit into the jar and pair identical ones to merge them into something bigger. Coax a watermelon before the pile crosses the limit line.',
  genre: 'Puzzle',
  duration: '~2 min',
  tags: ['Physics', '2D'],
  accent: '#ff8a6e',
  order: 2,
  bestKey: 'cazh:fruit-merge:best',
  status: 'live',
  loadComponent: () => import('./FruitMerge').then((module) => ({ default: module.FruitMerge })),
  Cover: FruitMergeCover,
};

export default fruitMergeGame;
