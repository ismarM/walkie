# F0 integration checkpoint — 2026-11-17

Candidate: feat/3d-navigation-preview, based on 240b09e, whose parent is
origin/main 926100f70743ca3c7e5cbb224eec449a5925f4f0 (PR #4 merge).
PR #4 and its main merge CI completed successfully; remote state fetched.
Foundation, specification checkpoints, compact results, Home, Details/navigation
and gRPC branches are ancestors of this candidate. Do not merge them again.

Preserved checkpoint scope: all 13 previously modified mobile/config/lock files
and 10 untracked source/test/product/checkpoint files, plus this record.
Includes premium Details, preview cache and route identity guards, retained maps,
3D preview and isolated expo-maps experiment, tests, V3 blueprint and roadmap.
No application edits were made during F0; this commit captures existing work.
The prototype 240b09e remains as a separate ancestor, without squash/rebase.

Verification on the captured application source:
- npm run verify: PASS (protobuf drift, workspace TypeScript, dev tests, workspace
  tests and API build); mobile UI 157 tests across 8 suites.
- CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-f0-export: PASS.
- git diff --check: PASS; no unmerged index entries.
- npx expo install --check: FAIL, existing patch drift: expo 58.0.25 expects
  ~58.0.26; expo-file-system 58.0.13 expects ~58.0.14; jest-expo 58.0.14 expects
  ~58.0.15. Dependencies were not modified to address this.
- Bounded changed-file secret-pattern scan found no matches; no environment
  files are included. This scan is not an exhaustive historical secret audit.
- Generated API dist, node_modules, local .env and Expo cache remain ignored.
- Native visual/physical-device acceptance remains pending; exports are not
  native-runtime verification. No live provider or paid Mistral calls.

Original checkout remains on checkpoint/phase-2b-visual-wip-2026-11-13 (87f527c),
with protected apps/api/.env.example and untracked DEVELOPMENT_ROADMAP.md/V2
product documentation. They were not staged, copied over, edited or reset.
Other listed worktrees were clean. Local main was stale at 0626d4c; use fetched
origin/main for review. Protected file SHA-256 before/after:
80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18.

Integration sequence: review this single PR against main, complete iPhone review,
resolve dependency-patch policy if required, require actual candidate CI success,
then obtain user merge approval. No merge occurs in F0. After approved merge,
fetch origin/main and create feat/firebase-auth-profile from its exact resulting
commit in a fresh worktree. If preserving history via a fast-forward is chosen,
the candidate checkpoint SHA is that base; a merge commit creates a different
base that must be read after merge. Never guess the future main SHA or start from
stale local main. Unrelated original-checkout documents remain for separate review.
