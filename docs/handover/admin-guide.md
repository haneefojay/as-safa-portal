# Admin guide

For the school's Admins and the Super Admin. It follows the school year: set up the session, add people, watch score entry, publish results, then move students up at the end of the session.

The screenshots come from practice data. The names in them are invented, not real students.

Words used in this guide:

- **Session**: a school year, such as 2026/2027. It has three **terms**: First, Second and Third.
- **Class**: JSS1, Primary 4, SS2 and so on. Each class has a **class teacher**, and a subject teacher for each subject.
- **Report card**: one student's results for one term.
- **Broadsheet**: every student and every subject in one class, on one sheet.

## 1. Logging in

![The login page](images/login-desktop.jpg)

1. Open the school portal and enter your **Login ID** and **Password**, then **Log in**.
2. The first time you log in, the portal asks you to choose a new password. Choose one you have not used elsewhere, and do not share it.

Forgotten your password? Ask another Admin or the Super Admin to reset it for you. There is no email reset.

## 2. Finding your way around

![The admin home page](images/admin-home.jpg)

The menu on the left groups the pages:

| Group | Pages |
|---|---|
| People | Students, Teachers, Admins (Super Admin only), Imports |
| Academics | Sessions and terms, Classes, Subjects, Departments, Assignments |
| Results | Results, Promotion |
| Messages | SMS log, Announcements |
| Website | News, Enquiries |
| School | Settings, Audit log |

The term at the top of the menu, such as **First Term, 2026/2027**, is the current term. Scores are entered for that term. The home page shows how far each class is with its results, and has **Add student** and **Import from spreadsheet** for the jobs you do most.

Your name is at the bottom of the menu; open it to log out. To change your own password, open `/change-password` on the portal's address. On a phone the menu is behind the menu button at the top.

## 3. Setting up a session

Do this once at the start of each session, in this order.

### Sessions and terms

1. Go to **Sessions and terms** and choose **Add session**. Enter the name (for example `2026/2027`), then **Save session**.
2. For each term, choose **Edit term** and enter the start and end dates, **Days school opened** and **Next term begins**. The last two appear on the report card.
3. When a term starts, choose **Make active** on it. Only one term is active at a time.

### Classes, subjects and departments

![The classes page](images/admin-classes.jpg)

- **Subjects** lists every subject the school teaches. **Departments** (Science, Arts, Commercial and so on) apply to SS classes.
- Open a class from **Classes**. The class has five tabs: **Subjects**, **Students**, **Teachers**, **Subject groups** and **Subject selection**.
- Added a class or department by mistake? A department no student was ever placed in can be deleted with the bin button beside it; otherwise rename it. The Super Admin can delete a class that was never used (no students, published results or promotion into it) from its **More actions** menu, **Delete permanently**; its subjects and teachers go with it. A class that was used is deactivated instead.

### Subject selection (SS classes)

![Subject selection for an SS class](images/admin-subject-selection.jpg)

In SS classes, students do not all take the same subjects. On the **Subject selection** tab:

1. Tick the subjects each student takes this session. A student appears on a subject's score sheet and report card only if it is ticked here.
2. Subjects under a blue top line are a choose-one group (for example Agric or Fishery). A student takes at most one subject from a group, and a student with none from a group is flagged.
3. Starting a new session? **Copy previous session for all** ticks the same subjects as last session for every student who had them. Check the result before saving.
4. Nothing is saved until you choose **Save subjects**. If you untick a subject that already has scores, the portal asks first, because saving deletes those scores.

Open **How subject selection works** on the page for a short reminder.

### Assignments

![The assignments page](images/admin-assignments.jpg)

**Assignments** shows who teaches each subject in each class this session, and warns about class subjects that have no teacher: nobody can enter scores for those. To assign a teacher, use the class's **Teachers** tab (class teacher and subject teachers) or the teacher's profile. Teachers see only the classes and subjects assigned to them, so if a teacher says a class is missing from their home page, check the assignment first.

## 4. Students and teachers

### Adding one student

![Adding a student](images/admin-student-new.jpg)

1. Go to **Students** and choose **Add student**.
2. Fill in the form. The parent's phone number can be typed as `0803…`, `803…` or `+234…`; the portal stores it the same way each time. That is the number results texts go to, so check it.
3. Save. The portal shows the student's login ID and a 6-character password **once**. Write it down or print it for the student before leaving the page. The student chooses a new password at first login.

![The students list](images/admin-students.jpg)

Search the **Students** list by name, Student ID or Admission Number. The list has three tabs: **Active** (the school's current students, shown first), **Graduated** and **Withdrawn**. Open a student to see their record, **Edit details**, or **Reset password**. A reset shows a new one-time password in the same way.

When a student leaves, open them and choose **More actions**, **Deactivate**. They can no longer log in, they move to the **Withdrawn** tab, and teachers stop seeing them in their class lists and score sheets. Their records and results are kept, and **Reactivate** brings them back. On a class page, deactivated students are listed apart under **Withdrawn**.

A record added by mistake (a duplicate or a test entry) can be removed for good by the Super Admin: **More actions**, **Delete permanently**. This only works while the student has no scores, comments, report cards or texts and has never logged in. Otherwise, deactivate them.

To add a photo, open the student and choose **Add photo** (JPEG, PNG or WebP, up to 3 MB). A clear, front-facing passport-style photo prints best. Photos are optional. They appear on report cards only when **Student photos** is turned on in **Settings**, **Report card**. To take one student's photo off their report cards, choose **Remove** on their profile; it disappears from every report card at once, published ones included.

### Adding many students or teachers at once

![The imports page](images/admin-import.jpg)

1. Go to **Imports** and choose **Import students** (or **Import teachers**).
2. Download the template, fill in one row per person, and upload it.
3. The portal checks every row and shows you the problems before anything is saved. Fix them in the spreadsheet and upload again, or choose **Import N valid rows** to save the good rows now. **Download rows with errors** gives you just the rows to fix.
4. After the import, **Download login details (one time only)** gives you every new login ID and password. It can be downloaded only once, so save it somewhere safe and print slips for each class.

### Teachers who leave

Open the teacher from **Teachers** and choose **Revoke access**. You can hand their classes over to another teacher in the same dialog. They are logged out at once and cannot log in again. Their past work and history are kept, and access can be restored later.

Revoked someone by mistake? Open them and choose **Restore access**. They get a new one-time password, and their classes and subjects for this session come back. Any that were handed over or reassigned in the meantime stay with the new teacher; the profile lists them so you can decide.

## 5. While teachers enter scores

![The results overview](images/admin-results.jpg)

**Results** shows every class for the current term: how many scores, class teacher comments, and attendance and ratings are done. Open a class to see exactly what is missing and who to ask.

Admins cannot enter or change scores. Only the subject teacher can. If a score is wrong, ask the teacher to correct it.

After a term ends, teachers can no longer change it. If a teacher needs to fix something in a closed term, open the class on **Results** and choose **Open for corrections** (up to 7 days).

## 6. Publishing results

![A class ready to publish](images/admin-class-results.jpg)

Open **How publishing works** on the class page for a short reminder.

1. Go to **Results** and open the class.
2. Check the progress. Publishing needs every score, the class teacher's comment, and attendance and ratings for every student. Anything missing is listed, with who to ask. If something is still missing when you publish, the dialog asks for a reason and the button becomes **Publish anyway**. Use it only when you know why the result is missing.
3. Choose **Preview report cards** to look at a few report cards before anyone else sees them.
4. Choose **Publish results**. Tick **Text parents** to send each parent one text with a link to their child's results. The dialog shows how many texts and roughly how many SMS units will be used **before** anything is sent.
5. Confirm. Students can now see their report cards, teachers can no longer change scores, and the texts go out.

When **Student photos** is on, the class page also lists students who have no photo yet. This never stops publishing. A photo added later appears on the student's report card straight away, even after publishing.

![A report card](images/admin-report-card.jpg)

### Printing and the broadsheet

- **Print all report cards** builds one PDF with every report card in the class. Large classes take a minute; **Download PDF** appears when it is ready.
- **Open broadsheet** shows every student and subject for the class, with totals and positions. **Download Excel** or **Download PDF** saves it.

![The broadsheet](images/admin-broadsheet.jpg)

### Correcting a published result

![The unpublish dialog](images/admin-unpublish-dialog.jpg)

1. Choose **Unpublish results** and give a reason. The reason is kept in the audit log. Choose **Keep published** if you opened it by mistake.
2. Ask the teacher to make the correction.
3. Choose **Publish again**. Only parents whose child's results changed are texted again, so parents are not texted twice for nothing.

### A parent did not get the text

Open the student from the class results page and choose **Resend results link**. Check the phone number on the student's record first: most missed texts are a wrong number.

## 7. Texts to parents

![The SMS log](images/admin-sms-log.jpg)

**SMS log** lists every text the portal has sent, with its status. Texts that failed can be sent again with **Retry N failed texts**. Phone numbers are shown partly hidden.

**Announcements** (Super Admin only) sends one short text to every parent, for example a resumption date.

![Writing an announcement](images/admin-announcement-new.jpg)

Write the message and check the number of parents and the cost shown before you choose **Send announcement**. Every text costs the school money, so keep messages short.

## 8. End of the session: promotion

After Third Term results are published:

1. Go to **Promotion** and open each class. For every student choose an outcome: Promoted, Repeating, Graduated (the final class) or Withdrawn. The portal suggests one; change it where needed. Each class page says **Record a decision for every student before the rollover.**
2. When every class is decided, open the rollover. It shows what will happen to each class in the new session. Choose **Apply rollover**.
3. Afterwards the page shows **What the rollover did** and the next steps: check the new session's terms, class teachers, assignments and SS subject selection (section 3).

## 9. The website

![News posts](images/admin-news.jpg)

- **News**: write a post, then **Save draft** or **Publish post** to put it on the website. A published post can be edited or taken down with **Unpublish**.
- **Enquiries**: admissions enquiries sent from the website's form. Call the parent back, then move the enquiry from New to Contacted, and to Closed when it is dealt with.

![Admissions enquiries](images/admin-enquiries.jpg)

## 10. Settings

![Settings](images/admin-settings.jpg)

**Settings** has five tabs:

- **School**: the school's name, tagline, motto, address and phone number, shown on report cards and the login page.
- **Report card**: what the report card shows, the head of school's title, and their signature. Results cannot be published until the signature is saved. **Student photos** is off until you turn it on. When it is on, every report card shows the student's photo, where they have one, including on the page parents open from their text. Check that the school is happy to share photos with parents this way before turning it on.
- **Grading**: the grade bands and their remarks, and suggested comments.
- **SMS**: the wording of results texts (when results are published, and when they are corrected) and the parent results page.
- **Data export**: downloads every student, teacher, class, result and comment as Excel files in one zip. Use it for the school's own records. The download is available for 24 hours, and it holds students' personal data, so keep it somewhere safe and delete copies you no longer need.

Every change to settings is recorded in the **Audit log**, with who made it and when.

## 11. The audit log

**Audit log** records who did what and when: score changes, publishing and unpublishing, password resets, imports, exports, settings changes and new or removed accounts. Use it to answer "who changed this?". Nothing in it can be edited or deleted.

## 12. Getting help

- Something does not work as this guide says: note the page, what you did and what happened, with a screenshot if you can, and send it to Haneef. See [support.md](support.md) for how support works.
- A teacher cannot log in: reset their password from **Teachers**.
- A student cannot log in: reset their password from **Students**.
