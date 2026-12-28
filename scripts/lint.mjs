import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
function* files(dir) {
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (/\.(m?js)$/.test(entry.name)) yield path;
  }
}
for (const dir of ['src','public','tests','scripts']) {
  for (const file of files(dir)) {
    const result = spawnSync(process.execPath,['--check',file],{stdio:'inherit'});
    if (result.status !== 0) process.exit(1);
  }
}
