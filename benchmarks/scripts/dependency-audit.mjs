import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { root } from './env.mjs';
const results = {};
for (const scope of ['root','backend','frontend','benchmarks']) {
  const cwd = scope === 'root' ? root : path.join(root, scope);
  const run = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['audit','--json','--fetch-retries=0'], {
      cwd, shell:process.platform === 'win32', encoding:'utf8',
      maxBuffer:16*1024*1024, timeout:45000
    });
  try { results[scope] = JSON.parse(run.stdout); }
  catch { results[scope] = { error:'Registry scan failed', exitCode:run.status }; }
  console.log(scope, JSON.stringify(results[scope].metadata?.vulnerabilities || results[scope].error));
}
await fs.writeFile(path.join(root,'benchmarks','dependency-audit.json'),JSON.stringify(results,null,2));
