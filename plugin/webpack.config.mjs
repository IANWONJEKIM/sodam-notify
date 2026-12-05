/* 토스 공식 템플릿(worker-plugin-ts)과 같은 빌드 설정 */
import test from '@tossplace/pos-plugin-test';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default test.createWebpackConfig(require(path.join(__dirname, 'package.json')));
