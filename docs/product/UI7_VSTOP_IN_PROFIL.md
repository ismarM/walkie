# UI7 — Welcome, "Kako hodiš?" and Profil

Status: **Approved 2026-12-27, without the home region and with deleting an account. Built; iPhone check pending** ([verification](../testing/UI7_VERIFICATION.md)).
Baseline: `main` @ `dcb1967`. Design: [1 Vstop](../design/openpencil/exports/1-vstop.jpg) and [5 Moje](../design/openpencil/exports/5-moje.jpg)
(fourth screen), approved 2026-12-24.
Builds on: [F1 sign-in](../auth/F1_SETUP.md), [F5P profile](F5P_ONBOARDING.md), [UI4](UI4_VSE_POTI.md), [UI6](UI6_NOVA_POT.md).

## 1. Goal

From opening the app to the first route in under a minute: sign in, answer up to four things on **one** screen or skip them, done.
"Profil" shows the same four answers and the account, nothing else.

## 2. Scope

| Part | Today | UI7 |
|---|---|---|
| First screen | one long form with Google, e-mail, password and three modes | a photo with "Nadaljuj z Googlom" and "Nadaljuj z e-pošto" |
| E-mail | the same form | its own screen: "Prijava", "Ustvari račun", "Pozabljeno geslo?" |
| Questions | 6 steps: welcome, 4 questions, summary | one screen, "Kako hodiš?" |
| Home region | asked | **not asked and not used** (section 4) |
| "Profil" | large cards with explanations | name, 4 answers, "Zasebnost", "Viri in licence", "Odjava", "Izbriši račun" |
| Deleting an account | not possible | possible (section 6) |

No change to the API, the format of saved plans or the catalogue. The Firestore rules already allow everything needed. No new packages and **no new
iPhone build**.

**Not in UI7:** Sign in with Apple, using the app without an account, a public web page with a privacy policy (the App Store needs both a policy and an
Apple review of the sign-in options), and the 3D view.

## 3. Sign-in

1. **Welcome:** photo of Lovrenška jezera (already in the app, CC0), "Walkie", "Pohodi po Sloveniji", two buttons and "Zasebnost".
2. **"Prijava":** e-mail, password with an eye that shows it, "Pozabljeno geslo?", "Prijavi se", "Ustvari račun".
3. **"Ustvari račun":** name, e-mail, password (at least 8 characters). **"Pozabljeno geslo":** e-mail and "Pošlji povezavo".

The e-mail address stays when the user moves between these screens; the password does not. Messages stay next to the button that caused them, and the
keyboard never covers the button. How signing in works does not change.

The design shows a one-colour Google logo. [Google's rules](https://developers.google.com/identity/branding-guidelines) ask for the standard coloured
one on white, so the button will use that.

## 4. "Kako hodiš?"

| Question | Answers | What it does |
|---|---|---|
| Tempo | Počasen · Običajen · Hiter | walking time in every **new** plan |
| Dolžina pohoda | Krajši (do 2 h) · Pol dneva (2–5 h) · Cel dan (nad 5 h) | order of suggestions |
| Izkušnje | Malo · Nekaj · Veliko | "Malo" puts easy routes first and demanding ones last; "Nekaj" puts very demanding ones last |
| Kje najraje? | areas that have routes | order of suggestions, and where the map of "Nova pot" starts if one area is chosen |

- One sentence says why we ask: "Po tem razvrstimo predloge in nastavimo tempo novih načrtov."
- "Preskoči" and "Končaj" both open Home. There is no summary screen. "Običajen" is chosen at first, because the app uses it anyway. The rest is empty;
  the design image shows an example with answers.
- A second tap on an answer removes it. Everything can be changed later in "Profil".
- It is shown once per account, as today. Existing users are not asked again.

**Changes from today, and why**
- **Home region goes.** It asks where people live, and its only effects are the order of suggestions and the first view of the map. "Kje najraje?" does
  both better. Old answers stop being used and are cleared the next time the profile is saved. The field stays in the data format, always empty.
- **Three areas instead of eight.** Routes exist only in Julijske Alpe, Pohorje in Kozjak and Kamniško-Savinjske Alpe (Storžič). For the others the
  answer did nothing. An area answered earlier stays visible until it is removed. A new area appears here together with its first route.
- **"Dolžina pohoda" starts to work for all routes.** Today it only orders the four photo routes, by their published time. It will use the walking time
  shown on the card. Of 107 routes that can be suggested, 44 are short, 55 take half a day, 5 a full day, and 3 have no time and get no advantage.
- **"Malo · Nekaj · Veliko"** instead of "Začetnik · Redno · Izkušen", which address only men. For the same reason "Rad hodiš tod" becomes
  "Tvoje območje", and the other gendered texts on these screens change too.

Nothing is hidden by any answer. An unknown difficulty is never called easy.

## 5. "Profil"

1. Photo or initials, name and e-mail. A tap opens "Račun": change the name, how you sign in, and a link for a new password (e-mail accounts only).
2. Tempo, Dolžina, Izkušnje, Območja with their answers. A tap on any of them opens "Kako hodiš?" with "Shrani".
3. "Zasebnost", "Viri in licence", "Poti s spleta" (gRPC, stays for the course).
4. "Odjava" and "Izbriši račun".

If answers wait for a connection, one line says so, as today. "Ponastavi personalizacijo" goes, because each answer can be removed.

**"Zasebnost"** is a short text, also reachable before signing in. It says only what the code does:
- With the account (Google Firebase, stored in Frankfurt): e-mail, name, answers, saved plans and favourites.
- Only on the phone: finished hikes, recorded tracks and packing ticks.
- To our server, without your name or account: points of a route, searched text and the map area of a PDF. It asks openrouteservice, Open-Meteo and
  OpenStreetMap servers.
- Location: only after a tap, and during a hike that you start. Recording continues in the background only during that hike.
- How to delete everything.

Before writing it, each sentence is checked against the code. It is not a legal document.

**"Viri in licence":** photos with authors and licences, OpenStreetMap, openrouteservice, Open-Meteo, elevation data, and the sources of routes.

## 6. "Izbriši račun"

1. A screen says what will be deleted: account, plans, favourites, answers, and the finished hikes and tracks of this account on this phone. It cannot be
   undone.
2. The user confirms who they are (password, or Google again). [Firebase requires a recent sign-in](https://firebase.google.com/docs/auth/web/manage-users)
   for this.
3. Data in the cloud is deleted first, then the account, then the data on the phone. After that the welcome screen opens with "Račun je izbrisan."

- It needs a connection. If a step fails, the message says that the account still exists, and the same button continues.
- During an active hike the app first asks the user to finish it.
- Data of another account on the same phone is not touched. PDF files that the user saved elsewhere stay.

**Why now:** it is in the approved design, "Zasebnost" is not complete without it, and
[Apple requires it](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) for apps in the App Store.

## 7. Special states

| State | What the user sees |
|---|---|
| Signing in | the button shows progress, the others wait |
| Wrong password, taken e-mail, no connection, too many attempts | today's messages |
| Google sign-in closed by the user | nothing; the welcome screen stays |
| Profile cannot be read | the app opens, no questions, as today |
| No connection when saving answers | Home opens; answers are sent later, as today |

## 8. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | Welcome offers Google and e-mail; nothing of the app is visible before sign-in | UI |
| AC2 | Sign-in, registration and password reset send the same data as today; e-mail is kept between screens, the password is not | UI |
| AC3 | Without a record the one screen is shown once; "Končaj" and "Preskoči" both open Home and save the right status; existing users are not asked | UI |
| AC4 | Every answer can be chosen and removed; pace affects only new plans | unit, UI |
| AC5 | The home region affects nothing, and a saved profile contains none; old records are still read | unit, UI |
| AC6 | Offered areas are exactly those with routes; an area answered earlier stays removable | unit |
| AC7 | Length orders all suggestions by the time on the card; routes without a time get no advantage; nothing is hidden | unit |
| AC8 | "Nova pot" starts at the one chosen area, otherwise with all of Slovenia | UI |
| AC9 | "Profil" shows and changes all four answers, name and password; "Poti s spleta" still opens | UI |
| AC10 | Deleting asks for identity, deletes in the order of section 6, continues after a failure and never touches another account | unit, UI, Firestore emulator |
| AC11 | No text on these screens uses a gendered form; "Zasebnost" opens before and after sign-in | unit, UI |
| AC12 | Small screen, large text, VoiceOver and keyboard: every button can be reached | UI, iPhone |

Deleting a real account can only be tried on the iPhone, with a test account.

## 9. Order of work

1. Shared: answers, areas, length by shown time (AC4–AC7).
2. "Kako hodiš?" and the start of "Nova pot" (AC3, AC8).
3. Welcome and e-mail screens (AC1, AC2).
4. "Profil", "Zasebnost", "Viri in licence" (AC9, AC11).
5. Deleting the account (AC10).
6. `npm run verify`, `npm run test:rules` and the verification record, then the iPhone check.

Existing tests change only where this specification changes the behaviour. Each such change is listed in the verification record.
