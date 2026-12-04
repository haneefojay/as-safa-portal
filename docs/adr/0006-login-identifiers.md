# ADR-0006: Login identifiers per role

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef (Q1 answered 3 Dec 2026)
- **Related:** brief §5.1, §13 Q1

## Context

The school has not said what each role logs in with. Students have both a Student ID and an Admission Number. Teachers have a phone number. Admins may also be teachers.

## Decision

- `User.loginId` is a single unique, normalised column. The login form has one "Login ID" field.
- **Students:** Admission Number. **Teachers:** a Teacher ID that an Admin or the Super Admin types when creating the teacher (for example `T001` or `ASA/T/014`). **Admins and Super Admin:** a username chosen by the Super Admin.
- Teachers do **not** log in with their phone number: typing 11 digits at every login is tiresome. The phone number stays on the teacher's profile for contact only.
- Formats: Teacher ID 2–20 characters (letters, digits, `-`, `/`); Admin username 3–30 characters (letters, digits, `.`, `_`). Neither may parse as a Nigerian mobile number, and an Admission Number that parses as one is rejected (see Consequences). Teacher IDs are not a separate column: the value lives in `User.loginId` and the API calls it `teacherNumber` (label "Teacher ID").
- Normalisation (`packages/shared/src/login-id.ts`): trim; if the value parses as a valid Nigerian mobile number, convert to E.164; otherwise uppercase it. Login applies the same function before lookup.
- Each `User` has exactly one role. A person who is both an Admin and a teacher has two accounts (an Admin username and a Teacher ID). There are at most three Admins, so this is acceptable and keeps permissions simple.
- When a student's Admission Number or a teacher's Teacher ID changes, `loginId` changes with it (in the same transaction) and the change is audited. A teacher's phone number can change without affecting their login.
- `loginId` is unique across all roles, so a Teacher ID cannot equal an Admission Number or a username (409).

## Consequences

- Good: the school's answer changes only which field is copied into `loginId`; no schema change.
- Bad: if an Admission Number looks like a Nigerian phone number (11 digits starting with 0) it would be misread, so the API rejects such Admission Numbers. Check the sample spreadsheet; if the school's numbers look like this, switch students to an `S-` prefix or to Student ID.
- Bad: one more identifier for the school to invent and hand out (the Teacher ID). It is printed on the teacher's credential slip with the one-time password.
- Q1 answered by Haneef on 3 Dec 2026: students Admission Number, teachers Teacher ID, Admins username.

## Alternatives considered

- **Teacher phone number as login ID** (the earlier working default): rejected, too long to type at every login.
- **Separate login forms per role:** more screens, more confusion on a shared phone.
- **Multiple roles per user:** more complex guards for three people.
