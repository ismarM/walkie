# UI7 "Vstop in Profil" verification (2026-12-27)

Specification: [UI7_VSTOP_IN_PROFIL.md](../product/UI7_VSTOP_IN_PROFIL.md). Status: automated checks pass; **iPhone check pending**.
The screens have not been seen on a device yet, and no real account has been deleted. No new EAS build is needed for UI7 itself.

## Commands run (branch `feat/vstop`)

The steps of `npm run verify` were run separately, some at the same time.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `printmap:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 440 passed (437 before) |
| `@walkie/api` tests | 127 passed (no change in the API) |
| mobile unit tests | 213 passed |
| mobile UI tests | 322 passed (292 before), run in two halves |
| `npm run test:rules` (Firestore emulator) | 3 passed (2 before) |
| `npx expo install --check` | up to date |
| `npx expo export` for Android and iOS | both bundles built |
| `npm run mobile:check` | not run: no `apps/mobile/.env` and no tunnel URL in this worktree; `npm run device` provides both |

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `Auth.ui` (only three buttons before sign-in, nothing of the app) |
| AC2 | `Auth.ui` (same data as before, e-mail kept, password cleared, eye, Return, Android Back) |
| AC3 | `Onboarding.ui` (both buttons, right status, saved once on a double tap, existing record, errors, slow network) |
| AC4 | `Onboarding.ui` (choose, remove; new and saved plans keep the F5P tests), `f5p-profile.test.ts` |
| AC5 | `f5p-profile.test.ts`, `Onboarding.ui`, `NewRoute.ui` |
| AC6 | `f5p-profile.test.ts` (against the real routes), `Onboarding.ui` |
| AC7 | `f5p-profile.test.ts`, `ui4-listed-routes.test.ts` (107 routes: 44 short, 55 half a day, 5 a full day, 3 without a time) |
| AC8 | `NewRoute.ui` |
| AC9 | `Profile.ui`, `Catalogue.ui` ("Poti s spleta" from Profil in the whole app) |
| AC10 | `AccountDeletion.ui` (order, wrong password, Google, failures, lost answer, closed app, another account), `Auth.ui`, `Profile.ui` (active hike), `account-deletion.test.cts` (emulator, 403 documents, denied for others) |
| AC11 | `Profile.ui` (all new texts are searched for gendered forms), `Auth.ui` |
| AC12 | `Onboarding.ui` (large text); small screen, VoiceOver and keyboard are **iPhone pending** |

## "Zasebnost" against the code

| Sentence | Checked in |
|---|---|
| E-mail, name, photo link, answers, plans, favourites in the account; Frankfurt | `auth/AuthProvider.tsx`, `saved/cloud.ts`, `profile/cloud.ts`; region in [F2](../product/F2_SAVED_PLANS.md) ("Frankfurt correction") and `firebase.json` |
| Other users cannot read them | `firestore.rules`, `npm run test:rules` |
| Finished hikes, tracks and packing only on the phone | `hike/hike-files.ts`, `packing-progress.tsx`: no code sends them |
| What the server gets, without name or account | every request in `api.ts`, `preparation-api.ts`, `poi-api.ts`, `places-api.ts`, `daylight-api.ts`, `export/map-area-api.ts` has only a content type and these fields |
| Whom the server asks | `apps/api/src/routing`, `places`, `forecast`, `poi-discovery.ts`, `print-map` |
| Apple or Google shows the map | `react-native-maps` without a chosen provider |
| Location only after a tap or during a hike; background only if switched on | `device-location.ts` (called from "Moja lokacija" and "V bližini"), `hike/location-source.ts`, `hike/background/background-gate.ts` |

It is not a legal document. Google Firebase also has its own terms and keeps its own technical records.

## Changed test expectations

Each follows a change in the specification.

| Test file | Change | Spec |
|---|---|---|
| `f5p-profile.test.ts`, `f6c-catalogue-query.test.ts`, `ui4-listed-routes.test.ts` | No home region in answers, reasons and order. One ranking for photo and catalogue routes, by the time on the card. "Rad hodiš tod" is "Tvoje območje" | 4 |
| `Onboarding.ui` | One screen instead of six. Removed: the greeting, back between questions, "Živim zunaj Slovenije", the region chips, the summary with suggestions, "Ponastavi personalizacijo" and editing of one question (all removed from the app) | 4, 5 |
| `Auth.ui` | Welcome first, then the e-mail screens. The same calls with the same data | 3 |
| `CatalogueMobile.ui` | Text "Tvoje območje" | 4 |
| `setup.cjs` | One more mocked boundary: `account/cloud-data` | 6 |

`AuthProvider.ui` is unchanged and passes.

## Found while building

- The Google window was loaded with `import()`, which cannot run in the tests, so its result was never tested. It now uses the same lazy `require` as the PDF
  export; it is loaded at the same moment as before.
- A profile answer that arrived from the server after sign-out could still be written to the phone. It is now ignored.

## Known limits

- If the same account is open on a second phone while it is deleted, that phone can stay signed in for up to an hour. A change made there in that time could
  create a document that no account owns.
- Changes that were waiting for a connection on another phone are lost with the account.
- After a failure in the middle, plans can still be on this phone but no longer in the cloud. The screen says so; "Poskusi znova" finishes the deletion.
- The texts in the iOS permission windows still say "ki ga začneš sam". They are part of the native build, so they change with the next one.
- The App Store also needs a public page with a privacy policy and a decision about Sign in with Apple (not in UI7).

## iPhone steps (`npm run device`, the current development build is enough)

1. Sign out: the photo, "Pohodi po Sloveniji" and both buttons are visible at once. Is "Walkie" easy to read on the sky?
2. "Zasebnost" opens and closes. "Nadaljuj z Googlom" → close Google's window: nothing changes.
3. "Nadaljuj z e-pošto": the keyboard does not cover "Prijavi se". The eye shows the password. The saved password is offered.
4. "Ustvari račun" with a **test e-mail**: "Kako hodiš?" appears once. Choose, remove, "Končaj" → Home.
5. Home: the suggestions say why ("Tvoje območje", "kot želiš"). "+ Nova pot" starts at the chosen area.
6. Profil: change each answer, change the name, ask for a new password (the e-mail arrives in Slovenian).
7. Airplane mode: change an answer. The line about waiting appears and goes away after the connection returns.
8. With the test account save a plan and a favourite and finish a short hike. Start a new hike → "Izbriši račun" asks to finish it first.
9. "Izbriši račun" with a wrong password, then in airplane mode: a clear message, the account still works.
10. "Izbriši račun" with the right password → "Račun je izbrisan." Signing in again fails. In the Firebase console `users/{uid}` is empty.
11. The same with a Google test account. Your own account on the same phone still has its plans and hikes.
12. Largest text size and VoiceOver on the welcome screen, "Kako hodiš?" and Profil: every button can be reached.
