import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './env.mjs';

const testRuns = [
  ['benchmarks/scripts/run.mjs'],
  ['--test', 'backend/test/regressions.test.js'],
];
for (const args of testRuns) {
  const unit = args[0] === '--test';
  const run = spawnSync(process.execPath, args, {
    cwd: root, env: { ...process.env, BENCH_PROFILE: 'coverage' },
    stdio: unit ? 'pipe' : 'inherit', encoding:'utf8'
  });
  if(unit){
    process.stdout.write(run.stdout||'');process.stderr.write(run.stderr||'');
    const report={exitCode:run.status};
    for(const key of ['tests','pass','fail','skipped']){
      const match=(run.stdout||'').match(new RegExp('^# '+key+' (\\d+)$','m'));
      if(match)report[key]=Number(match[1]);
    }
    writeFileSync(path.join(root,'benchmarks','coverage-unit-tests.json'),JSON.stringify(report,null,2));
  }
  if (run.status !== 0) process.exit(run.status || 1);
}
