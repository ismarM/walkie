// F6C/F6b: runs the DC7/D12 acceptance test for the walking-time model against data/catalogue/validation/duration-reference.json.
//   npm run catalogue:validate-duration            prints the verdict
//   npm run catalogue:validate-duration -- --write also commits the verdict to packages/shared/src/route-catalogue/duration-validation-record.ts
// ETAs for catalogue trails are shown only when that record says `validated` for the model version the app uses (fail closed).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateDurationModel, type DurationModelName, type ReferenceRoute } from '../packages/shared/src/route-catalogue/duration-validation';
import { DURATION_VALIDATION_RECORD } from '../packages/shared/src/route-catalogue/duration-validation-record';

// `--fresh` reads the separate validation set for the v2 candidate; `--model walkie-additive` scores the v2 candidate. Neither can write the record (v2 is not wired into the app).
const fresh = process.argv.includes('--fresh');
const modelArg = process.argv.indexOf('--model');
const model = (modelArg >= 0 ? process.argv[modelArg + 1] : 'walkie-din33466') as DurationModelName;
const path = join(__dirname, fresh ? '../data/catalogue/validation/duration-reference-fresh.json' : '../data/catalogue/validation/duration-reference.json');
const text = readFileSync(path, 'utf8');
const file = JSON.parse(text) as {routes: ReferenceRoute[]};
const result = evaluateDurationModel(file.routes, model);
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes('--write')) {
  if (fresh || model !== 'walkie-din33466') { console.error('--write only records walkie-din33466 v1 on the development set; v2 is not wired into the app.'); process.exit(2); }
  const record = {modelId: DURATION_VALIDATION_RECORD.modelId, modelVersion: DURATION_VALIDATION_RECORD.modelVersion, verdict: result.verdict,
    referenceSha256: createHash('sha256').update(text).digest('hex'), routes: result.routes, evaluatedAt: new Date().toISOString().slice(0, 10)};
  const target = join(__dirname, '../packages/shared/src/route-catalogue/duration-validation-record.ts');
  const source = readFileSync(target, 'utf8').replace(/export const DURATION_VALIDATION_RECORD = \{[\s\S]*?\n\};/, `export const DURATION_VALIDATION_RECORD = {
  modelId: '${record.modelId}', modelVersion: ${record.modelVersion},
  verdict: '${record.verdict}' as 'validated' | 'failed' | 'insufficient-data',
  referenceSha256: '${record.referenceSha256}', routes: ${record.routes}, evaluatedAt: '${record.evaluatedAt}',
};`);
  writeFileSync(target, source);
  console.log(`Record written: ${record.verdict} (${record.routes} routes).`);
}
if (result.verdict !== 'validated') { console.error(`Walking time stays PROVISIONAL: ${result.verdict}.`); process.exitCode = 1; }
