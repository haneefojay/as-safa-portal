# ADR-0021: Report card signatures and the class-level publish gate

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Haneef
- **Related:** brief §5.7; open questions Q7, Q9, Q31; ADR-0010 (results lifecycle), ADR-0011 (PDF), ADR-0018 (file storage), ADR-0020 (republish texts)

## Context

The school sent its report card template on 13 Dec 2026. It has signature lines for the class teacher and the head teacher. Haneef wants digital signatures, and has made them compulsory: a class must not be published without them. Once a signature is on file, it should appear on every card without anyone having to sign again.

Haneef's decisions (13 Dec 2026):
- One head of school signs for every level. Their title on the card is a setting (`reportCard.headTitle`, default "Head Teacher").
- Teachers draw their own signature in the portal. An Admin can upload or draw one for a teacher. The head's signature is kept in Settings.
- Attendance (days present out of days school opened) and the affective domain (six traits, 1 to 10) are required for every student before publishing, like the class teacher comment.

Constraints:
- **Signatures are personal data.** They must never be public files and never appear in logs or audit metadata.
- **The parent page `/r/[token]` works without JavaScript and has no session.** A signature cannot be fetched there with a cookie.
- **A published card must not change** when a teacher later replaces their signature or leaves the school (ADR-0010 snapshots).
- **No new dependencies or infrastructure.** sharp (ADR-0018) and PDFKit (ADR-0011) are already in use.

## Decision

**1. Capture.** `components/signature/signature-pad.tsx` is a plain canvas with pointer events, plus an "Upload a photo instead" button for keyboards and paper signatures. Routes:
- `PUT /me/signature` (TEACHER).
- `PUT /teachers/:id/signature` (ADMIN, SUPER_ADMIN).
- `PUT /settings/head-signature` (ADMIN, SUPER_ADMIN).

Each takes a multipart field `signature`: PNG, JPEG or WebP, up to 3 MB, checked by magic bytes. A matching `GET …/image` serves each with `Cache-Control: private, no-store`. `GET /settings/head-signature` returns `{ hasSignature, updatedAt }`.

**2. Cleaning.** `signatures/signature.ts` (`normaliseSignature`) cleans every upload with sharp:
1. Rotate, flatten on white, then grayscale.
2. Threshold, so a phone photo of ink on paper becomes clean black on white.
3. Trim, then fit within 600×200 with a 4 px margin.
4. Save as a palette PNG, a few KB.

A blank drawing is refused with 400 `INVALID_FILE`.

**3. Storage.** Files are written through `FileStorage` to `private/signatures/<uuid>.png`, a new private folder alongside those listed in ADR-0018.
- A teacher's file key is `Teacher.signatureKey`, with the time it changed in `signatureUpdatedAt`.
- The head's file key is the internal setting `reportCard.headSignatureKey`, which is not in `SETTING_KEYS`, the same pattern as `school.logoKey`.
- Replacing a signature deletes the old file after the transaction commits.
- Every change is audited as `signature.changed`, with only `added` or `replaced` and `self` or `admin` in the metadata. No image or key is recorded.

**4. Embedding.**
- `ReportCardService` reads the class teacher's signature and the head's once per class, and puts them in the view model as `data:image/png;base64,…` URIs (`signatures.classTeacher { name, image }`, `signatures.head { title, image }`).
- The class teacher is the class's active `ClassTeacherAssignment` for the session, or, if none is active, the most recently ended one: they wrote the remarks.
- **Publishing snapshots the whole view model, signatures included.** A published card keeps the signatures it was published with, and the PDF, the portal and the parent page can all show them without another request.
- The web card shows the data URI in an `<img>`, so the parent page still needs no JavaScript.

**5. The class-level publish gate.** `publishBlockers()` in `report-card.service.ts` reports these blockers, each with a plain message:

| Code | When |
|---|---|
| `DAYS_OPENED_MISSING` | The term's `daysOpened` is not set. |
| `NO_CLASS_TEACHER` | The class has never had a class teacher this session. |
| `CLASS_TEACHER_SIGNATURE_MISSING` | The class teacher has no signature on file. |
| `HEAD_SIGNATURE_MISSING` | The head's signature is not set in Settings. |
| `DAYS_PRESENT_EXCEED_OPENED` | A student's days present are more than the days school opened. |

- Publishing refuses with 409 `RESULTS_INCOMPLETE` and detail paths `["blockers", code]`. **`force` cannot skip these.** They are class-level gaps an Admin fixes in a minute, unlike a missing student's score.
- The review page lists them with a link to fix each one, and a class with blockers is never `READY`, so "Publish all ready classes" skips it.
- Missing attendance or affective ratings for a student counts as incomplete (`missingConduct`), like a missing comment, and can be forced with a reason.

**6. Republish texts (ADR-0020).** In `report-card-diff.ts`:
- A changed signature or head title is **ignored**. Both change for the whole class at once, and parents should not be texted for them.
- Attendance, trait and head-remark changes count as `RESULTS`.
- A subject position change counts as `POSITION`.

## Consequences

- **Good:**
  - Cards are signed with no manual step once each signature is on file.
  - Published cards are immutable, signatures included.
  - The parent page still works without JavaScript or a session.
- **Good:** no new dependency, table or storage location beyond one private folder.
- **Bad:** each published snapshot carries two small images, about 5–15 KB per student. That is about 20 MB for 1,500 students over three terms, which is acceptable.
- **Bad:**
  - Existing databases cannot publish until an Admin sets each term's days opened and uploads the head's signature, and each class teacher adds theirs.
  - Staging and production need this done once before the first publish.
- **Follow-up:**
  - The seed writes sample signatures (made-up squiggles) for the class teachers and the head.
  - The e2e fixtures give every teacher one.
  - CI's seed step needs `STORAGE_DIR`.

## Alternatives considered

- **Typed name in a script font instead of an image:** rejected. The school wants the real signature, and a typed name proves nothing.
- **Signature images as public files with unguessable names (like the logo):** rejected. A signature is personal data and must not be public, even by obscurity.
- **Fetching signatures by URL when rendering:** rejected. The parent page has no session, and a published card would change when a teacher replaced their signature.
- **Letting `force` skip missing signatures:** rejected by Haneef. Signatures are compulsory.
- **A drawing library (e.g. signature_pad):** not needed. Fifty lines of pointer-event code do the job and add no dependency.
