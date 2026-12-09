import { existsSync } from 'node:fs';

// Load .env for local runs (Node's built-in loader). Variables already set in the
// environment win, so containers/CI can inject configuration without a .env file.
// Imported first by the entrypoints so config.ts sees the loaded values.
if (existsSync('.env')) process.loadEnvFile('.env');
