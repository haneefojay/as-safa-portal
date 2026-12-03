# User acceptance testing (UAT) checklist

For the school's testing window (19–28 Dec 2026). Each line is tested by a named person from the school on a real device, and marked Pass / Fail with a note. Fails become GitHub issues labelled `bug`, `change-request`, `content` or `training` (see FE-9.3).

Tester: ____________ Device: ____________ Date: ____________

## Super Admin and Admins
- [ ] Super Admin creates an Admin; the Admin logs in with the temporary password and must change it
- [ ] Super Admin revokes an Admin; that Admin is logged out immediately
- [ ] Admin creates a student; the temporary password is shown once
- [ ] Student logs in, is forced to change password, sees own profile
- [ ] Admin finds a student by name, by Student ID and by Admission Number
- [ ] Admin edits a student and resets their password
- [ ] Admin imports the student spreadsheet; errors are understandable; credentials download once
- [ ] Admin imports the teacher spreadsheet
- [ ] Admin sets up the session, terms, classes, subjects and SS subject groups
- [ ] Admin ticks SS subjects for students; choose-one groups are enforced
- [ ] Admin assigns teachers (including one teacher to the same subject in several classes)

## Teachers
- [ ] Teacher sees only their own classes and subjects
- [ ] Teacher enters scores on a phone; invalid scores are rejected; ABS works
- [ ] Teacher cannot open another teacher's subject
- [ ] Class teacher writes comments
- [ ] After publishing, the teacher cannot change scores

## Results
- [ ] Admin sees which classes and subjects are incomplete
- [ ] Admin previews report cards for a class
- [ ] Admin publishes a class; parents receive the SMS with a link
- [ ] Parent link opens on a basic Android phone and shows the right child only
- [ ] Student sees published results and downloads the PDF
- [ ] Report card prints on A4
- [ ] Broadsheet shows totals, averages and positions; Excel and PDF exports match
- [ ] Admin unpublishes, teacher corrects, Admin republishes

## Announcements and SMS
- [ ] Admin sees recipients and estimated units before sending
- [ ] Announcement arrives on test phones; no duplicates
- [ ] SMS log shows statuses; retry of a failed SMS works

## Promotion
- [ ] Admin records outcomes for a class and applies the rollover on a test copy
- [ ] Past results remain visible after promotion

## Website
- [ ] All pages load on a phone; content approved by the school
- [ ] Enquiry form submits; Admin sees the enquiry
- [ ] Admin publishes a news post without help

## Sign-off

Accepted by (school): ____________ Date: ____________
