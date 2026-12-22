export interface ExampleModelPreset {
  id: string;
  label: string;
  subtitle: string;
  url: string;
  rigType: string;
}

export const EXAMPLE_MODELS: ExampleModelPreset[] = [
  {
    id: 'bird',
    label: 'Rooster',
    subtitle: 'Bird Rig + Eyelids',
    url: './assets/preview_model_first.xml',
    rigType: 'Bird',
  },
  {
    id: 'quadruped',
    label: 'Quadruped',
    subtitle: '4-Legged Rig',
    url: './assets/preview_model_second.xml',
    rigType: 'Quadruped',
  },
  {
    id: 'biped',
    label: 'Biped Character',
    subtitle: 'Humanoid Rig + 50+ Clips',
    url: './assets/preview_model_third.xml',
    rigType: 'Biped',
  },
  {
    id: 'seagull',
    label: 'Seagull',
    subtitle: 'Bird Rig',
    url: './assets/preview_model_fourth.xml',
    rigType: 'Bird',
  },
];

export const RIG_TEMPLATES: Record<string, string> = {
  Biped: './assets/rig_biped.xml',
  Quadruped: './assets/rig_quadruped.xml',
  Bird: './assets/rig_bird.xml',
  Fish: './assets/rig_fish.xml',
  Snake: './assets/rig_snake.xml',
  Insect: './assets/rig_insect.xml',
  Spider: './assets/rig_spider.xml',
};

export const CUT_FACES = [
  'Quad',
  'Triangle',
  'Pentagon',
  'Hexagon',
  'Octagon',
  'Circle',
  'UserDefined',
];

export const COMBINE_MODES = ['Normal', 'Uncombined', 'Inversion'] as const;

export const PART_TARGETS = [
  { value: 'Model', label: 'Model (Tube)' },
  { value: 'StitchingLoop', label: 'Stitching Loop (Face)' },
  { value: 'StitchingLine', label: 'Stitching Line' },
  { value: 'CutFace', label: 'Cut Face' },
  { value: 'Hair', label: 'Hair Lock' },
] as const;

export const PART_PALETTE = [
  '#e4e2dd',
  '#cb9f74',
  '#e25368',
  '#6ec4a7',
  '#5d9cec',
  '#f2b880',
  '#a682e8',
  '#846751',
  '#3e4652',
  '#1f2523',
];
