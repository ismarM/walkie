// F6C: runs the DC7 acceptance test for the provisional walking-time model against data/catalogue/validation/duration-reference.json.
//   npm run catalogue:validate-duration      (not part of `verify`: it needs reference data that needs a decision)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateDurationModel, type ReferenceRoute } from '../packages/shared/src/route-catalogue/duration-validation';

const file = JSON.parse(readFileSync(join(__dirname, '../data/catalogue/validation/duration-reference.json'), 'utf8')) as {routes: ReferenceRoute[]};
const result = evaluateDurationModel(file.routes);
console.log(JSON.stringify(result, null, 2));
if (result.verdict !== 'validated') { console.error(`Walking time stays PROVISIONAL: ${result.verdict}.`); process.exitCode = 1; }
