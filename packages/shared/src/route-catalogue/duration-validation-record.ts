// F6b D12: the committed outcome of the independent walking-time validation for ONE model version. It is written by
// `npm run catalogue:validate-duration -- --write` from data/catalogue/validation/duration-reference.json and never by hand.
// ETAs for catalogue trails are shown only when this record says `validated` for the model version the app uses (fail closed);
// a test recomputes the verdict from the committed reference data and compares it with this record.
export const DURATION_VALIDATION_RECORD = {
  modelId: 'walkie-din33466', modelVersion: 1,
  verdict: 'failed' as 'validated' | 'failed' | 'insufficient-data',
  referenceSha256: '64f13f110e1daa4c1326fde7b57694927298799987f89fba2154d5cd2729ca50', routes: 40, evaluatedAt: '2026-12-08',
};
export const TRAIL_DURATION_VALIDATED = DURATION_VALIDATION_RECORD.verdict === 'validated';
