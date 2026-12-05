/* 진단용 빌드: src/ping.ts → dist/main.js */
import test from '@tossplace/pos-plugin-test';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = require(path.join(__dirname, 'package.json'));
export default test.createWebpackConfig({ ...pkg, main: 'src/ping.ts' });
