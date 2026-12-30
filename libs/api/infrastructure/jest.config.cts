module.exports = {
  displayName: 'infrastructure',
  preset: '../../../jest.preset.js',
  testEnvironment: 'node',
  // The integration suites need a database: they run through `test:integration`.
  testPathIgnorePatterns: ['/node_modules/', '\\.integration\\.spec\\.ts$'],
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../coverage/libs/api/infrastructure',
};
