// Puts this build into the installed packages of another repository, to see a change there before a
// release: `pnpm try-design ../platform`. Nothing that is committed changes, and `pnpm install --force`
// there brings the released version back.
import { cpSync, globSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';

const NAME = '@boardgame-studio/design-system';
const own = path.resolve(import.meta.dirname, '..');
const target = process.argv[2];
if (target === undefined) {
  console.error('Name the folder of a repository, such as ../platform.');
  process.exit(1);
}
const found = globSync(`{.,*,*/*,*/*/*}/node_modules/${NAME}`, { cwd: path.resolve(target) });
const folders = new Set(found.map((folder) => realpathSync(path.resolve(target, folder))));
if (folders.size === 0) {
  console.error(`${target} has no ${NAME}. Run "pnpm install" there first.`);
  process.exit(1);
}
for (const folder of folders) {
  const { name } = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
  if (name !== NAME || folder === own) throw new Error(`${folder} is not an installed ${NAME}.`);
  // Removed first: pnpm may share the files with its store, and writing into them would change it.
  for (const part of ['dist', 'src']) rmSync(path.join(folder, part), { recursive: true });
  cpSync(path.join(own, 'dist'), path.join(folder, 'dist'), { recursive: true });
  for (const file of globSync('src/*.css', { cwd: own })) {
    cpSync(path.join(own, file), path.join(folder, file));
  }
  console.log(`Updated ${folder}`);
}
