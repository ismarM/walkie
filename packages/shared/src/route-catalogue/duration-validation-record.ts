// F6b D12: the committed outcome of the independent walking-time validation for the model version the app uses. It is written by
// `npm run catalogue:validate-duration -- --fresh --model walkie-additive --write` and never by hand.
// ETAs for catalogue trails are shown only when this record says `validated` for exactly the model version the app uses (fail closed);
// a test recomputes the verdict from the committed reference file and compares it (verdict, SHA-256, route count) with this record.
export const DURATION_VALIDATION_RECORD = {
  modelId: 'walkie-additive', modelVersion: 2,
  verdict: 'validated' as 'validated' | 'failed' | 'insufficient-data',
  referenceFile: 'duration-reference-fresh.json',
  referenceSha256: 'd7300e27ea5d01e964b3a19a605a2206c0a0a0a997b274055786bdab7bcac3c6', routes: 91, evaluatedAt: '2026-12-08',
};
/** Earlier outcomes, kept so the evidence trail is in the repository (each is re-checked by a test against its reference file). */
export const DURATION_VALIDATION_HISTORY = [
  {modelId: 'walkie-din33466', modelVersion: 1, verdict: 'failed' as const, referenceFile: 'duration-reference.json',
    referenceSha256: '64f13f110e1daa4c1326fde7b57694927298799987f89fba2154d5cd2729ca50', routes: 40, evaluatedAt: '2026-12-08'},
] as const;
export const TRAIL_DURATION_VALIDATED = DURATION_VALIDATION_RECORD.verdict === 'validated';
