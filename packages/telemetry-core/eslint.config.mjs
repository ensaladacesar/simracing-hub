import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    // telemetry-core is shared by Node (ingest) and the browser (dashboard).
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*'],
              message: 'telemetry-core must not depend on Node.',
            },
            {
              group: ['@angular/*'],
              message: 'telemetry-core must not depend on Angular.',
            },
          ],
          paths: ['buffer', 'fs', 'path', 'os', 'dgram', 'events', 'net'],
        },
      ],
    },
  },
];
