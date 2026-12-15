# ADR-0023: Student photos on report cards

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Haneef
- **Related:** brief §5.3 (Photo, optional), §5.7; ADR-0010 (snapshots), ADR-0011 (PDF), ADR-0014 (parent links), ADR-0018 (file storage), ADR-0021 (signatures)

## Context

The school wants each student's photo on their report card. The portal already collects the photo: it is optional (brief §5.3), uploaded by an Admin on the student's profile, and stored privately as WebP up to 600 px wide (ADR-0018). No report card showed it. ADR-0018 also kept photos off the parent page "unless the school asks", and now the school has asked.

Haneef's decisions (15 Dec 2026):
- The photo stays **optional**. A missing photo never blocks publishing.
- **Admins control it with one school-wide switch.** It is off by default. To hide one student's photo, the Admin removes that photo.
- When the switch is on, the photo appears **everywhere a card is shown**: the portal (Admin preview, student view), the PDF, and the parent link page with its PDF.
- A student without a photo gets **today's layout**, with no empty box.
- Having a photo on file is not consent to show it forever. Students who have left still have published cards, so removing a photo or turning the switch off must take it off every card at once.

Constraints:
- Photos are children's personal data: never a public file, never in logs or audit metadata.
- The parent page works without JavaScript and has no session, so the image must travel inside the card.
- PDFKit (ADR-0011) cannot embed WebP.
- No new dependencies and no schema migration. `sharp` and `Student.photoKey` already exist.

## Decision

1. **Setting.** `reportCard.showPhoto` (boolean, default `false`) in `packages/shared/src/settings.ts`. It is switched in Settings → Report card → "Student photos" and audited like every setting change. A key with no row uses its default, so no migration.

2. **Card copy.** `cardPhoto()` in `apps/api/src/modules/students/photo.ts` makes the copy printed on cards. It crops the stored WebP to 3:4 (240×320, `sharp.strategy.attention`) and saves it as JPEG at quality 75, about 10–20 KB. It is made when a card is shown and not stored. Stored photo keys are unique per upload, so the same photo always gives the same copy.

3. **View model.** `reportCardSchema` gains `photo: string | null`, a `data:image/jpeg;base64,…` URI. `publicReportCardSchema` carries it too.

4. **Looked up live, never frozen.**
   - `toReportCard()` always sets `photo: null`, and `snapshotOf()` forces `photo: null`, so **a published snapshot never holds a photo**. `upgradeReportCard()` sets `photo: null` on any stored payload.
   - `ReportCardService.withPhoto(card)` adds the photo when the switch is on and the student has one, reading `Student.photoKey` through the card's enrollment. Every path that shows a card calls it:
     - `ReportCardService.current()`: the Admin card, the Admin PDF and the parent link (`ParentLinkService.open()`).
     - `StudentResultsService.getPublished()`: the student's card and PDF.
     - `classCardsForPrint()`: bulk print, one student at a time.
   - A missing or unreadable photo prints as no photo, with a warning log that holds no key.
   - This differs from signatures (ADR-0021) and is how the school logo already works. Results on a published card never change; only the photo follows the current state.

5. **PDF cache.** `cachedCardKey()` adds a photo tag to the file name: `none`, or the first 16 hex characters of the photo's sha256. A changed or removed photo never serves a stale cached PDF. Old files expire with `tmp/pdf` after 24 hours.

6. **Layout** (design system, "Report card"). The photo goes at the right end of the student details box, directly under the header, at passport proportions.
   - PDF: a 54×72 pt frame (about 19×25 mm). The fields share the width to its left, and the box grows to the photo's height.
   - HTML: 60×80 px on phones, 72×96 px from `sm`, 60×80 px in print. Beside a photo the details take two rows, as on the PDF.
   - Without a photo, both are unchanged.

7. **Review.** `GET /classes/:classId/terms/:termId/review` returns `photosShown` and, per student, `studentId` and `hasPhoto`. When the switch is on, the class review page shows an info notice listing students without a photo, linked to their profiles. It is not a blocker and not a missing item.

8. **ADR-0018** is amended by this ADR on one point: photos appear on the parent page when `reportCard.showPhoto` is on. Everything else in ADR-0018 stands. The photo endpoint `GET /students/:id/photo` keeps its access rules (Admin; the student themself).

## Consequences

- Good:
  - Admins have one clear control. Removing a photo, or turning the switch off, is effective at once on every card, including those of students who have left.
  - Snapshots stay small, and there are no migrations or new routes.
- Bad:
  - A published card's *photo* can differ from what it showed on the day it was published. The results cannot.
  - Each card view decodes and re-encodes one image, a few milliseconds. Bulk print of a class of 40 does this 40 times, one at a time.
  - Anyone holding a parent link sees the child's photo while the switch is on. That is the same reach as the child's name and results today.
- Follow-up:
  - Data model, design system, security doc and admin guide updated.
  - The school should confirm it has parents' agreement to show photos before switching it on. That is the school's decision; the switch is off by default.

## Alternatives considered

- **Freeze the photo in the snapshot, like signatures:** published cards would never change. But a removed photo would stay on old cards until each class was republished, and each publish version would store about 15 KB more per student. Rejected because the school must be able to take a child's photo off.
- **Make the photo required to publish:** Haneef's first idea. Rejected for the brief's "optional" rule and because a missing photo should not hold up a whole class's results.
- **A per-student "show on report card" tick:** more control, but another field and another control to explain. Removing the photo does the same job.
- **Keep photos off the parent page:** parents would get a different card from the one the school prints. Rejected.
