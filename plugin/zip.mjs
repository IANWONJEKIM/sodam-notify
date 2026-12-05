/* dist/main.js → sodam-app-store-stock-버전.zip (개발자센터에 올리는 파일 · 안에 dist/main.js)
   윈도에 zip 명령이 없어서 node 로 만들어요 (PowerShell 7 Compress-Archive · 5.1은 경로를  로 넣어서 안 씀) */
import { execFileSync } from 'child_process';
import { readFileSync, existsSync, rmSync } from 'fs';
const v = JSON.parse(readFileSync('package.json', 'utf8')).version;
const out = 'sodam-app-store-stock-' + v + '.zip';
if (!existsSync('dist/main.js')) throw new Error('dist/main.js 가 없어요 (npm run build 먼저)');
if (existsSync(out)) rmSync(out);
if (process.platform === 'win32')
  execFileSync('pwsh', ['-NoProfile', '-Command', `Compress-Archive -Path dist -DestinationPath ${out}`], {
    stdio: 'inherit',
  });
else execFileSync('zip', ['-r', out, 'dist', '-x', '*.DS_Store'], { stdio: 'inherit' });
console.log('만들었어요:', out);
