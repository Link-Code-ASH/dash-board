# Edu

Edu manages student profiles, freeform memos, consultations, and edit history.
Courses, tuition, and payments are outside this version.

## Student data and saving

The Dashboard snapshot owns `edu: { version: 1, students, consultations, events }`.
It uses existing account-scoped local journals, cloud revision checks, conflict
recovery, and full backups. No additional database table or backup provider is
required. Unsupported Edu data stays in the snapshot; the provider blocks edits
and displays an error instead of replacing the records.

`applyEduAction` produces a complete immutable Edu snapshot containing both the
change and its history. `EduProvider.save(action)` waits for the local journal to
flush and rejects on failure or account change. Cloud delivery follows existing
Dashboard synchronization. Saving is explicit; unchanged saves add no event.

## Age and academic year

Dates use `Asia/Seoul`. Counting age is `currentYear - birthYear + 1`.
Numeric grades 1–6 are primary school, 7–9 middle school, 10–12 high school,
and 13 graduation. Students retain an academic anchor with `referenceGrade`,
`referenceYear`, and `referenceId`; the current grade is derived from that anchor.
The owner does not pick the grade: the form picks a birth year from
`BIRTH_YEAR_OPTIONS` (2009–2020; an older stored year stays selectable) and
`student.save` without `grade` uses `gradeForBirthYear` (Seoul year − birth year − 6,
clamped to 1–13). The memo sits at the bottom of 기본정보 and is saved with the
profile (`values.memo`, recorded as a `memo` change); there is no separate memo tab.
Manual corrections replace the anchor together. The Dashboard merge treats the
whole anchor as one value to avoid mixing different corrections.

Each January 1 transition has deterministic identity
`promotion:<studentId>:<referenceId>:<effectiveYear>` and effective midnight KST
as its timestamp. Startup, date boundaries, resume, and data synchronization
reconcile missing events. Duplicate reconciliation cannot advance grades twice.
Only middle grade 3 to high grade 1 displays the persistent confirmation badge.
Explicit confirmations refer to promotion event IDs, so confirmations survive
sync and do not hide later transitions. Middle and high school students pick their current school from `schoolOptionsFor` (each list ends with `UNKNOWN_SCHOOL`, "알 수 없음"); elementary and graduates type it. The next-school list has no 알 수 없음.

## Unknown birth year

A student can be saved with 출생년도 "모름" (`birthYear: null`, no `academic`). The grade is
미정, no promotions run, and the school is typed in. Picking a year later sets the grade.

## Card checks

Each student card in 원생 관리 has three one-tap checks, 연락처, 카톡 and SIM (`STUDENT_CHECKS`).
They are stored as optional `checks` ({ contact, kakao, sim } booleans; absent = unchecked),
saved at once with `student.check` and logged as `student.checked`.

## Next school (진학 예정학교)

A middle-school grade 3 student can carry an optional `nextSchool` (one of
`NEXT_SCHOOL_OPTIONS`, picked from a list) and `nextSchoolStatus`
(`planned` → `confirmed`). Records without these keys stay valid; a save that
omits them keeps the stored values. Active students with a planned next school
show a `!` mark and a "학교 예정" chip on their card in 원생 관리 until the status is set
to 확정 in the student's 기본정보. The owner wants this reminder only on the student cards:
no box at the top of the list and no badge on the Edu menu.

## Consultations and Flow

Consultations keep a Seoul calendar date and `HH:mm` time, plus title, notes,
student ID, and `scheduled`, `completed`, or `cancelled` status. Edu shows the
monthly calendar and daily agenda. The app-lifetime provider registers one `edu`
Flow source for the active account, using the same snapshot. Flow displays booked
consultations for its selected date, opens `edu/student:<id>`, and completes a
consultation through the same guarded save action. Account changes invalidate
the source and pending UI callbacks.

## Checks

Run `node --test tests/edu*.test.js` for model, Flow, storage, account guards,
backup, and concurrency scenarios. Run `npm test` and `npm run build` for the
whole app. On Windows, sandbox filesystem restrictions may require the Vite/PWA
checks to run outside the sandbox.

## 문항 연구소 (removed)

The 문항 연구소 screen and its code were removed on 2026-10-16. 애쉬 now asks Claude
in the project thread instead, and the records are kept as files in the project
library.

The Supabase tables `edu_notes`, `edu_items` and `edu_lab_logs` were dropped on
2026-12-19 at 애쉬's request (unused data cleanup). Their rows and SQL files were
backed up to the project files (`supabase-backup-2026-12-19/`) and remain in git history.
