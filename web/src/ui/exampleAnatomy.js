/**
 * The "How it works" example: the anatomy of fixtures/images/gps_full.jpg (a test photo
 * with fake data) before and after cleaning with the default options. Generated from the
 * engine; tests/anatomyBar.test.js checks it is still what the engine produces.
 */
export const EXAMPLE_ANATOMY = {
  before: {
    format: 'jpeg',
    total: 10840,
    segments: [
      {
        block: 'structure',
        offset: 0,
        length: 2,
        labels: ['SOI'],
      },
      {
        block: 'jfif',
        offset: 2,
        length: 18,
        labels: ['APP0'],
      },
      {
        block: 'exif',
        offset: 20,
        length: 580,
        labels: ['APP1:exif'],
      },
      {
        block: 'thumbnail',
        offset: 600,
        length: 2149,
        labels: ['APP1:exif'],
      },
      {
        block: 'structure',
        offset: 2749,
        length: 603,
        labels: ['DQT', 'SOF0', 'DHT', 'SOS'],
      },
      {
        block: 'image',
        offset: 3352,
        length: 7486,
        labels: ['scan data'],
      },
      {
        block: 'structure',
        offset: 10838,
        length: 2,
        labels: ['EOI'],
      },
    ],
    malformed: false,
  },
  after: {
    format: 'jpeg',
    total: 8111,
    segments: [
      {
        block: 'structure',
        offset: 0,
        length: 2,
        labels: ['SOI'],
      },
      {
        block: 'jfif',
        offset: 2,
        length: 18,
        labels: ['APP0'],
      },
      {
        block: 'structure',
        offset: 20,
        length: 603,
        labels: ['DQT', 'SOF0', 'DHT', 'SOS'],
      },
      {
        block: 'image',
        offset: 623,
        length: 7486,
        labels: ['scan data'],
      },
      {
        block: 'structure',
        offset: 8109,
        length: 2,
        labels: ['EOI'],
      },
    ],
    malformed: false,
  },
  removed: [
    {
      label: 'APP1:exif',
    },
  ],
  severities: {
    exif: 'critical',
    thumbnail: 'medium',
  },
};
