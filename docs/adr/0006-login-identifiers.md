# ADR-0006: Login identifiers per role

- **Status:** Proposed (working default)
- **Date:** 2026-12-02
- **Deciders:** Haneef (waiting on the school, open question Q1)
- **Related:** brief §5.1, §13 Q1

## Context

The school has not said what each role logs in with. Students have both a Student ID and an Admission Number. Teachers have a phone number. Admins may also be teachers.

## Decision

- `User.loginId` is a single unique, normalised column. The login form has one "Login ID" field.
- **Students:** Admission Number. **Teachers:** phone number. **Admins and Super Admin:** a username chosen by the Super Admin.
- Normalisation (`packages/shared/src/login-id.ts`): trim; if the value parses as a valid Nigerian mobile number, convert to E.164; otherwise uppercase it. Login applies the same function before lookup.
- Each `User` has exactly one role. A person who is both an Admin and a teacher has two accounts (an Admin username and a teacher phone login). There are at most three Admins, so this is acceptable and keeps permissions simple.
- When a student's Admission Number or a teacher's phone number changes, `loginId` changes with it (in the same transaction) and the change is audited.

## Consequences

- Good: the school's answer changes only which field is copied into `loginId`; no schema change.
- Bad: if an Admission Number looks like a Nigerian phone number (11 digits starting with 0) it would be misread. Check the sample spreadsheet; if this happens, switch students to an `S-` prefix or to Student ID.
- Follow-up: when the school answers Q1, update this ADR's status.

## Alternatives considered

- **Separate login forms per role:** more screens, more confusion on a shared phone.
- **Multiple roles per user:** more complex guards for three people.
