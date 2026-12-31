import nx from '@nx/eslint-plugin';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          // Tags, by dependency direction (lower in this list can depend on
          // higher, never the other way): type:core (telemetry-core: shared
          // types, no deps) -> type:parsers (game UDP parsers) -> type:tool
          // (the lap simulator, used by analysis only for its test fixtures)
          // -> type:analysis (corner detection, lap comparison) / type:llm
          // (the debrief LLM provider, deliberately isolated: no deps on
          // analysis or telemetry-core, so it stays swappable/testable on
          // its own) -> type:app (ingest, dashboard: may depend on any of
          // the above, nothing may depend on an app).
          depConstraints: [
            {
              sourceTag: 'type:core',
              onlyDependOnLibsWithTags: [],
            },
            {
              sourceTag: 'type:parsers',
              onlyDependOnLibsWithTags: ['type:core'],
            },
            {
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: [
                'type:core',
                'type:parsers',
                'type:analysis',
                'type:llm',
                // The eval harness (ingest) reuses the simulator's fault
                // injection to generate golden-set cases with known ground
                // truth, same purpose as analysis's own test fixtures.
                'type:tool',
              ],
            },
            {
              sourceTag: 'type:tool',
              onlyDependOnLibsWithTags: ['type:core', 'type:parsers'],
            },
            {
              // `type:tool` only for tests: the simulator generates laps
              // with known corner geometry to check detection against.
              sourceTag: 'type:analysis',
              onlyDependOnLibsWithTags: ['type:core', 'type:tool'],
            },
            {
              sourceTag: 'type:llm',
              onlyDependOnLibsWithTags: [],
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {},
  },
];
