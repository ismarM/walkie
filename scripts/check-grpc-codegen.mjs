import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

const temporary = mkdtempSync(join(tmpdir(), 'walkie-codegen-'));
const generated = 'packages/shared/src/gen';
const write = process.argv.includes('--write');
function files(directory) {
  return readdirSync(directory, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile()).map(entry => relative(directory, join(entry.parentPath, entry.name))).sort();
}
try {
  execFileSync('buf', ['build'], {stdio: 'inherit'});
  execFileSync('buf', ['generate', '--output', temporary], {stdio: 'inherit'});
  const expected = join(temporary, generated);
  if (!write && JSON.stringify(files(expected)) !== JSON.stringify(files(generated))) throw Error('Generated file list differs.');
  for (const file of files(expected)) {
    // Protoc-gen-es adds a final empty line; normalize EOF consistently for Git.
    const normalized = Buffer.from(readFileSync(join(expected, file), 'utf8').trimEnd() + '\n');
    if (write) {
      mkdirSync(dirname(join(generated, file)), {recursive:true});
      writeFileSync(join(generated, file), normalized);
    }
    if (!normalized.equals(readFileSync(join(generated, file))))
      throw Error(`Generated file differs: ${file}`);
  }
  console.log(write ? 'Protobuf source generated with normalized file endings.' : 'Protobuf build and generated-source drift check passed.');
} catch (error) {
  console.error(error.message);
  console.error('Run npm run grpc:generate and review the generated changes.');
  process.exitCode = 1;
} finally {rmSync(temporary, {recursive: true, force: true});}
