import type { GrovePalette } from './grove';

export interface Look extends GrovePalette {
  id: string;
  name: string;
  sky: string;
  sun: string;
  horizon: string;
  sea: string;
  shallows: string;
  land: string;
  path: string;
  rock: string;
  sand: string;
  light: string;
}
export const looks: Look[] = [
  {
    id: 'cove',
    name: 'Summer Cove',
    shape: 'round',
    sky: '#348fd7',
    horizon: '#ffeac2',
    sun: '#fff9d0',
    sea: '#178ac4',
    shallows: '#54dfcb',
    land: '#97c957',
    path: '#e9b777',
    sand: '#fada99',
    rock: '#83858c',
    leaves: ['#117d58', '#339650', '#7fb837', '#b4d444'],
    bark: '#784838',
    grass: '#80bd38',
    flowers: ['#fffdf0', '#f67a54', '#ffc224', '#896dd5'],
    light: '#fff1ce',
  },
  {
    id: 'ember',
    name: 'Ember Pines',
    shape: 'pine',
    sky: '#655681',
    horizon: '#ffaf64',
    sun: '#fff0ad',
    sea: '#685380',
    shallows: '#efa371',
    land: '#c99642',
    path: '#ffd591',
    sand: '#ffce86',
    rock: '#7d5660',
    leaves: ['#90352a', '#ffae1a', '#c34b1c', '#225950'],
    bark: '#582c2d',
    grass: '#d88227',
    flowers: ['#fed85d', '#e54e34', '#fff6c2'],
    light: '#ffbe73',
  },
  {
    id: 'bits',
    name: 'Pocket Isles',
    shape: 'block',
    sky: '#4573ea',
    horizon: '#c5f9ff',
    sun: '#fff4ac',
    sea: '#2853b4',
    shallows: '#42ded8',
    land: '#76c347',
    path: '#d69766',
    sand: '#fae295',
    rock: '#84758a',
    leaves: ['#34864d', '#236940', '#70c733', '#3fae46'],
    bark: '#804331',
    grass: '#54b534',
    flowers: ['#f54451', '#ffe748', '#faf6fa'],
    light: '#fff5e2',
  },
  {
    id: 'moon',
    name: 'Moonlit Hollow',
    shape: 'willow',
    sky: '#120e38',
    horizon: '#9570ce',
    sun: '#c7ffff',
    sea: '#1a225c',
    shallows: '#15839e',
    land: '#336679',
    path: '#9786b2',
    sand: '#ac98d7',
    rock: '#50476f',
    leaves: ['#145f7e', '#2cbba9', '#6856c3', '#374592'],
    bark: '#352650',
    grass: '#39b9a8',
    flowers: ['#62fcfd', '#f094ff', '#d3bcff'],
    light: '#8ecaff',
  },
  {
    id: 'bloom',
    name: 'Blossom Ridge',
    shape: 'spires',
    sky: '#69b6dd',
    horizon: '#ffe5ea',
    sun: '#fffff8',
    sea: '#5c98d6',
    shallows: '#8bd9e0',
    land: '#a6d6ac',
    path: '#ffdbb6',
    sand: '#f6d4c0',
    rock: '#9c8ba8',
    leaves: ['#ff86a6', '#fdaabd', '#fb638b', '#c9a1e6'],
    bark: '#76586e',
    grass: '#66bd98',
    flowers: ['#ff82b4', '#ffffe6', '#a280da'],
    light: '#ffefe3',
  },
];

export function initialLook(style: string | null): Look {
  return looks.find((look) => look.id === style) ?? looks[0];
}
