#!/usr/bin/env bun
import { createCli } from '../src/cli';

const program = createCli();

const argv = process.argv;
if (!argv[0].endsWith('bun') && !argv[0].endsWith('node')) {
  program.parse(argv, { from: 'user' });
} else {
  program.parse(argv);
}
