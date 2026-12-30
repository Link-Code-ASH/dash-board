import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EDU_VERSION, GRADE_OPTIONS, seoulDateKey, seoulYear, countingAge, currentGrade, gradeLabel,
  normalizeEdu, reconcilePromotions, pendingTransitions, applyEduAction, plannedNextSchools, NEXT_SCHOOL_OPTIONS, schoolOptionsFor, formatPhone, isRegistered, BIRTH_YEAR_OPTIONS, gradeForBirthYear,
} from '../src/edu/model.js';

const NOW = new Date('2026-10-11T00:00:00Z');
const options = { now: NOW, actor: 'account-1' };
const values = { name: '김원생', birthYear: 2011, school: '김천중', grade: 9, studentPhone: '010-1234-5678', guardianPhone: '010-2222-3333' };
const create = (overrides = {}, now = NOW) => applyEduAction(normalizeEdu(), { type: 'student.save', values: { ...values, ...overrides } }, { now, actor: 'account-1' });
const saveProfile = (edu, patch, now = NOW) => {
  const student = edu.students[0];
  return applyEduAction(edu, { type: 'student.save', id: student.id, values: { ...student, grade: currentGrade(student, now), ...patch } }, { now, actor: 'account-1' });
};
const consultationValues = (edu, patch = {}) => ({ studentId: edu.students[0].id, title: '학습 상담', date: '2026-10-12', time: '16:30', notes: '진도 확인', status: 'scheduled', ...patch });

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test('Seoul date, year and counting age change together at Seoul midnight', () => {
  const before = new Date('2026-12-31T14:59:59.999Z');
  const after = new Date('2026-12-31T15:00:00.000Z');
  assert.equal(seoulDateKey(before), '2026-12-31');
  assert.equal(seoulDateKey(after), '2027-01-01');
  assert.equal(seoulYear(after), 2027);
  assert.equal(countingAge(2011, before), 16);
  assert.equal(countingAge('2011', after), 17);
  for (const value of ['', 2028, '2e3', null, 1899, 2000.5]) assert.equal(countingAge(value, after), null);
  assert.throws(() => seoulDateKey(new Date('invalid')), /날짜/);
});

test('grade options cover primary through graduation and never regress before the anchor', () => {
  assert.equal(EDU_VERSION, 1);
  assert.equal(GRADE_OPTIONS.length, 13);
  assert.deepEqual(GRADE_OPTIONS.filter((item) => [1, 6, 7, 9, 10, 12, 13].includes(item.value)).map((item) => item.label), ['초1', '초6', '중1', '중3', '고1', '고3', '졸업']);
  assert.equal(gradeLabel(0), '미정');
  const student = create().students[0];
  assert.equal(currentGrade(student, new Date('2020-01-01T00:00:00Z')), 9);
  assert.equal(currentGrade(student, new Date('2027-01-01T00:00:00Z')), 10);
  assert.equal(currentGrade(student, new Date('2030-01-01T00:00:00Z')), 13);
});

test('registration stores a stable complete profile and atomic creation history without mutating inputs', () => {
  const blank = freeze(normalizeEdu());
  const input = freeze({ ...values, name: '  김원생  ', studentPhone: undefined, guardianPhone: undefined });
  const edu = applyEduAction(blank, { type: 'student.save', values: input }, options);
  const student = edu.students[0];
  assert.equal(blank.students.length, 0);
  assert.equal(student.name, '김원생');
  assert.equal(student.studentPhone, '');
  assert.equal(student.guardianPhone, '');
  assert.equal(student.memo, '');
  assert.deepEqual(student.academic, { referenceGrade: 9, referenceYear: 2026, referenceId: student.academic.referenceId });
  assert.match(student.id, /^[0-9a-f-]{36}$/);
  assert.equal(student.createdAt, NOW.toISOString());
  assert.equal(edu.events[0].studentId, student.id);
  assert.equal(edu.events[0].type, 'student.created');
  assert.equal(edu.events[0].actor, 'account-1');
  assert.deepEqual(edu.events[0].changes.find((item) => item.field === 'name'), { field: 'name', before: null, after: '김원생' });
  assert.strictEqual(normalizeEdu(edu), edu);
});

test('catch-up promotions are deterministic across tabs, bounded by graduation and immutable', () => {
  const original = freeze(create());
  const future = new Date('2035-01-01T00:00:00Z');
  const promoted = reconcilePromotions(original, future);
  const again = reconcilePromotions(original, future);
  assert.deepEqual(promoted, again);
  assert.equal(original.events.length, 1);
  const events = promoted.events.filter((event) => event.type === 'promotion.auto');
  assert.deepEqual(events.map((event) => event.changes[0]), [
    { field: 'grade', before: 9, after: 10 }, { field: 'grade', before: 10, after: 11 },
    { field: 'grade', before: 11, after: 12 }, { field: 'grade', before: 12, after: 13 },
  ]);
  assert.equal(events[0].at, '2026-12-31T15:00:00.000Z');
  assert.equal(events[0].id, `promotion:${original.students[0].id}:${original.students[0].academic.referenceId}:2027`);
  assert.ok(events.every((event) => event.actor === 'system'));
  assert.strictEqual(reconcilePromotions(promoted, future), promoted);
  assert.equal(currentGrade(promoted.students[0], future), 13);
  const graduated = create({ grade: 13 });
  assert.strictEqual(reconcilePromotions(graduated, future), graduated);
});

test('year-boundary catch-up and manual no-op preserve identity when there is nothing to save', () => {
  const edu = create();
  assert.strictEqual(reconcilePromotions(edu, new Date('2026-12-31T14:59:59Z')), edu);
  const jan = new Date('2026-12-31T15:00:00Z');
  const promoted = reconcilePromotions(edu, jan);
  assert.equal(promoted.events.length, 2);
  assert.strictEqual(saveProfile(edu, {}), edu);
  assert.strictEqual(saveProfile(promoted, {}, jan), promoted);
  const direct = saveProfile(edu, {}, jan);
  assert.equal(direct.events.length, 2);
  assert.equal(direct.events.at(-1).type, 'promotion.auto');
});

test('only middle-school to high-school creates an alert and confirmation preserves the school', () => {
  const future = new Date('2030-10-11T00:00:00Z');
  const edu = reconcilePromotions(create({ grade: 6 }), future);
  const id = edu.students[0].id;
  assert.equal(pendingTransitions(edu, id).length, 1);
  const onlyMiddle = reconcilePromotions(create({ grade: 6 }), new Date('2027-10-11T00:00:00Z'));
  assert.equal(pendingTransitions(onlyMiddle, onlyMiddle.students[0].id).length, 0);
  const onlyGraduation = reconcilePromotions(create({ grade: 12, school: '김천고' }), future);
  assert.equal(pendingTransitions(onlyGraduation, onlyGraduation.students[0].id).length, 0);
  const confirmed = applyEduAction(edu, { type: 'promotion.confirm', studentId: id }, { now: future });
  assert.equal(pendingTransitions(confirmed, id).length, 0);
  assert.equal(confirmed.students[0].school, '김천중');
  assert.deepEqual(confirmed.events.at(-1).promotionIds, pendingTransitions(edu, id).map((item) => item.id));
  assert.strictEqual(applyEduAction(confirmed, { type: 'promotion.confirm', studentId: id }, { now: future }), confirmed);
  assert.equal(pendingTransitions(normalizeEdu(JSON.parse(JSON.stringify(confirmed))), id).length, 0);
});

test('confirmation catches an unrecorded annual transition and confirmation stays scoped to its student', () => {
  const original = create();
  const second = applyEduAction(original, { type: 'student.save', values: { ...values, name: '이원생' } }, options);
  const future = new Date('2027-01-01T00:00:00Z');
  const firstId = second.students[0].id;
  const secondId = second.students[1].id;
  const confirmed = applyEduAction(second, { type: 'promotion.confirm', studentId: firstId }, { now: future });
  assert.equal(pendingTransitions(confirmed, firstId).length, 0);
  assert.equal(pendingTransitions(confirmed, secondId).length, 1);
  assert.equal(confirmed.events.filter((event) => event.type === 'promotion.auto').length, 2);
  assert.equal(confirmed.events.at(-1).type, 'promotion.confirmed');
  const directHigh = saveProfile(original, { grade: 10 });
  assert.equal(pendingTransitions(directHigh, firstId).length, 0);
});

test('profile edits log exact changed values and resetting grade creates a fresh current-year anchor', () => {
  const initial = create();
  const future = new Date('2028-10-11T00:00:00Z');
  const promoted = reconcilePromotions(initial, future);
  const renamed = saveProfile(promoted, { name: '김학생', school: '김천고' }, future);
  assert.strictEqual(renamed.students[0].academic, initial.students[0].academic);
  assert.equal(renamed.students[0].id, initial.students[0].id);
  assert.deepEqual(renamed.events.at(-1).changes, [
    { field: 'name', before: '김원생', after: '김학생' }, { field: 'school', before: '김천중', after: '김천고' },
  ]);
  const corrected = saveProfile(renamed, { grade: 10 }, future);
  assert.equal(corrected.students[0].academic.referenceYear, 2028);
  assert.equal(corrected.students[0].academic.referenceGrade, 10);
  assert.notEqual(corrected.students[0].academic.referenceId, initial.students[0].academic.referenceId);
  assert.deepEqual(corrected.events.at(-1).changes, [{ field: 'grade', before: 11, after: 10 }]);
  assert.equal(currentGrade(corrected.students[0], new Date('2029-01-01T00:00:00Z')), 11);
  assert.equal(reconcilePromotions(corrected, new Date('2029-01-01T00:00:00Z')).events.at(-1).changes[0].after, 11);
});

test('memo saves preserve whitespace and record only explicit changed saves', () => {
  const edu = freeze(create());
  const action = { type: 'memo.save', studentId: edu.students[0].id, memo: '  상담 후 기록\n두 번째 줄  ' };
  const saved = applyEduAction(edu, action, options);
  assert.equal(saved.students[0].memo, action.memo);
  assert.equal(edu.students[0].memo, '');
  assert.deepEqual(saved.events.at(-1).changes, [{ field: 'memo', before: '', after: action.memo }]);
  assert.strictEqual(applyEduAction(saved, action, options), saved);
});

test('consultation creation, edits and status changes save their history atomically', () => {
  const edu = freeze(create());
  const created = applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu) }, options);
  const consultation = created.consultations[0];
  assert.equal(created.events.at(-1).consultationId, consultation.id);
  assert.equal(created.events.at(-1).type, 'consultation.created');
  assert.equal(edu.consultations.length, 0);
  assert.strictEqual(applyEduAction(created, { type: 'consultation.save', id: consultation.id, values: consultationValues(created) }, options), created);
  const updated = applyEduAction(created, { type: 'consultation.save', id: consultation.id, values: consultationValues(created, { time: '18:00', notes: '변경 기록' }) }, options);
  assert.equal(updated.consultations[0].id, consultation.id);
  assert.deepEqual(updated.events.at(-1).changes, [{ field: 'time', before: '16:30', after: '18:00' }, { field: 'notes', before: '진도 확인', after: '변경 기록' }]);
  const completed = applyEduAction(updated, { type: 'consultation.status', id: consultation.id, status: 'completed' }, options);
  assert.deepEqual(completed.events.at(-1).changes, [{ field: 'status', before: 'scheduled', after: 'completed' }]);
  assert.strictEqual(applyEduAction(completed, { type: 'consultation.status', id: consultation.id, status: 'completed' }, options), completed);
  const cancelled = applyEduAction(completed, { type: 'consultation.status', id: consultation.id, status: 'cancelled' }, options);
  assert.equal(cancelled.consultations[0].status, 'cancelled');
});

test('completing a consultation requires notes and consultations can be deleted', () => {
  const edu = freeze(create());
  const created = applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu, { notes: '  ' }) }, options);
  const id = created.consultations[0].id;
  assert.throws(() => applyEduAction(created, { type: 'consultation.status', id, status: 'completed' }, options), /상담 내용을 입력/);
  assert.throws(() => applyEduAction(created, { type: 'consultation.save', id, values: consultationValues(created, { notes: '', status: 'completed' }) }, options), /상담 내용을 입력/);
  const completed = applyEduAction(created, { type: 'consultation.save', id, values: consultationValues(created, { notes: '결과 기록', status: 'completed' }) }, options);
  assert.equal(completed.consultations[0].status, 'completed');
  // Older completed consultations without notes stay editable.
  const legacy = freeze({ ...completed, consultations: [{ ...completed.consultations[0], notes: '' }] });
  assert.equal(applyEduAction(legacy, { type: 'consultation.save', id, values: consultationValues(legacy, { notes: '', status: 'completed', time: '17:00' }) }, options).consultations[0].time, '17:00');
  const deleted = applyEduAction(completed, { type: 'consultation.delete', id }, options);
  assert.equal(deleted.consultations.length, 0);
  assert.equal(deleted.events.at(-1).type, 'consultation.deleted');
  assert.equal(deleted.events.at(-1).consultationId, id);
  assert.throws(() => applyEduAction(deleted, { type: 'consultation.delete', id }, options), /상담을 찾을 수 없습니다/);
});

test('withdrawing a student keeps all records and can be undone', () => {
  const edu = freeze(create());
  const student = edu.students[0];
  const withConsultation = applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu) }, options);
  const withdrawn = applyEduAction(withConsultation, { type: 'student.withdraw', id: student.id }, options);
  assert.ok(withdrawn.students[0].withdrawnAt);
  assert.equal(withdrawn.students[0].name, student.name);
  assert.equal(withdrawn.consultations.length, withConsultation.consultations.length);
  assert.equal(withdrawn.events.at(-1).type, 'student.withdrawn');
  assert.strictEqual(applyEduAction(withdrawn, { type: 'student.withdraw', id: student.id }, options), withdrawn);
  const returned = applyEduAction(withdrawn, { type: 'student.withdraw', id: student.id, withdrawn: false }, options);
  assert.equal('withdrawnAt' in returned.students[0], false);
  assert.equal(returned.events.at(-1).type, 'student.returned');
  assert.equal(edu.students[0].withdrawnAt, undefined, 'input stays untouched');
});

test('failed optimistic creation can be retried with stable IDs without duplicating entities or events', () => {
  const studentId = globalThis.crypto.randomUUID();
  const action = { type: 'student.save', createId: studentId, values };
  // The dashboard keeps this state after its durable write fails.
  const optimistic = applyEduAction(normalizeEdu(), action, options);
  const retried = applyEduAction(optimistic, action, options);
  assert.strictEqual(retried, optimistic);
  assert.equal(retried.students.length, 1);
  assert.equal(retried.students[0].id, studentId);
  assert.equal(retried.events.filter((event) => event.type === 'student.created').length, 1);

  const changed = applyEduAction(retried, { ...action, values: { ...values, name: '김학생' } }, options);
  assert.equal(changed.students.length, 1);
  assert.equal(changed.students[0].id, studentId);
  assert.equal(changed.students[0].name, '김학생');
  assert.equal(changed.events.filter((event) => event.type === 'student.created').length, 1);
  assert.deepEqual(changed.events.at(-1).changes, [{ field: 'name', before: '김원생', after: '김학생' }]);

  const consultationId = globalThis.crypto.randomUUID();
  const consultationAction = { type: 'consultation.save', createId: consultationId, values: consultationValues(changed) };
  const scheduled = applyEduAction(changed, consultationAction, options);
  assert.strictEqual(applyEduAction(scheduled, consultationAction, options), scheduled);
  const moved = applyEduAction(scheduled, { ...consultationAction, values: { ...consultationAction.values, time: '17:00' } }, options);
  assert.equal(moved.consultations.length, 1);
  assert.equal(moved.consultations[0].id, consultationId);
  assert.equal(moved.consultations[0].time, '17:00');
  assert.equal(moved.events.filter((event) => event.type === 'consultation.created').length, 1);
  assert.deepEqual(moved.events.at(-1).changes, [{ field: 'time', before: '16:30', after: '17:00' }]);
});

test('stable creation IDs are validated and cannot be combined with edit IDs', () => {
  const edu = create();
  for (const createId of ['', ' bad ', null, 123]) {
    assert.throws(() => applyEduAction(edu, { type: 'student.save', createId, values }, options), /등록 ID/);
    assert.throws(() => applyEduAction(edu, { type: 'consultation.save', createId, values: consultationValues(edu) }, options), /등록 ID/);
  }
  assert.throws(() => applyEduAction(edu, { type: 'student.save', id: edu.students[0].id, createId: globalThis.crypto.randomUUID(), values }, options), /동시에/);
  assert.throws(() => applyEduAction(edu, { type: 'consultation.save', id: 'edit', createId: globalThis.crypto.randomUUID(), values: consultationValues(edu) }, options), /동시에/);
});

test('invalid profile, date, time, status and targets are rejected without altering saved data', () => {
  const edu = freeze(create());
  for (const patch of [{ name: ' ' }, { school: '' }, { birthYear: 2027 }, { birthYear: 1899 }, { grade: 0 }, { grade: 14 }, { studentPhone: 123 }]) {
    assert.throws(() => applyEduAction(edu, { type: 'student.save', values: { ...values, ...patch } }, options), TypeError);
  }
  for (const date of ['2026-02-29', '2026-04-31', '2026-1-1', 'invalid']) {
    assert.throws(() => applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu, { date }) }, options), /날짜/);
  }
  for (const time of ['24:00', '12:60', '9:00', '12:30:00', '']) {
    assert.throws(() => applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu, { time }) }, options), /시간/);
  }
  assert.doesNotThrow(() => applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu, { date: '2028-02-29' }) }, options));
  assert.throws(() => applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu, { status: 'pending' }) }, options), /상태/);
  assert.throws(() => applyEduAction(edu, { type: 'memo.save', studentId: 'missing', memo: '' }, options), /원생/);
  assert.throws(() => applyEduAction(edu, { type: 'student.save', id: 'missing', values }, options), /원생/);
  assert.throws(() => applyEduAction(edu, { type: 'consultation.status', id: 'missing', status: 'completed' }, options), /상담/);
  assert.throws(() => applyEduAction(edu, { type: 'unknown' }, options), /알 수 없는/);
  assert.equal(edu.events.length, 1);
});

test('normalization migrates missing Edu and backup round trips preserve unknown fields and histories', () => {
  assert.deepEqual(normalizeEdu(), { version: 1, students: [], consultations: [], events: [], admissions: [] });
  assert.deepEqual(normalizeEdu(null), normalizeEdu());
  let edu = create();
  edu = applyEduAction(edu, { type: 'memo.save', studentId: edu.students[0].id, memo: '기록' }, options);
  edu = applyEduAction(edu, { type: 'consultation.save', values: consultationValues(edu) }, options);
  edu = reconcilePromotions(edu, new Date('2028-10-11T00:00:00Z'));
  const extended = { ...edu, futureField: { preserve: true }, students: edu.students.map((student) => ({ ...student, futureProfile: 'retained' })) };
  const restored = normalizeEdu(JSON.parse(JSON.stringify(extended)));
  assert.deepEqual(restored, extended);
  assert.strictEqual(reconcilePromotions(restored, new Date('2028-10-11T00:00:00Z')), restored);
});

test('normalization refuses malformed or future payloads rather than silently dropping records', () => {
  for (const invalid of [[], 'text', {}, { version: 2, students: [], consultations: [], events: [] }, { version: 1, students: [], consultations: null, events: [] }]) {
    assert.throws(() => normalizeEdu(invalid), TypeError);
  }
  const edu = create();
  assert.throws(() => normalizeEdu({ ...edu, students: [...edu.students, edu.students[0]] }), /중복/);
  assert.throws(() => normalizeEdu({ ...edu, students: [{ ...edu.students[0], academic: { ...edu.students[0].academic, referenceGrade: 20 } }] }), /학년/);
  assert.throws(() => normalizeEdu({ ...edu, students: [{ ...edu.students[0], birthYear: '2011' }] }), /출생년도/);
  assert.throws(() => normalizeEdu({ ...edu, events: [{ ...edu.events[0], changes: [{ field: 'name', after: 'new' }] }] }), /변경 전후/);
  assert.throws(() => normalizeEdu({ ...edu, consultations: [{ ...consultationValues(edu), id: 'consultation', studentId: 'missing', createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() }] }), /원생/);
});

test('grade 3 middle schooler gets a planned next school that shows as a reminder until confirmed', () => {
  assert.deepEqual([...NEXT_SCHOOL_OPTIONS], ['김천고', '성의고', '김천여고', '한일고', '김천중앙고', '율곡고']);
  const plain = create();
  assert.equal(Object.hasOwn(plain.students[0], 'nextSchool'), false, 'no empty keys on students without a next school');
  assert.equal(plain.events[0].changes.some((change) => change.field.startsWith('nextSchool')), false);
  const edu = create({ nextSchool: '김천고' });
  const [student] = edu.students;
  assert.equal(student.nextSchool, '김천고');
  assert.equal(student.nextSchoolStatus, 'planned');
  assert.deepEqual(plannedNextSchools(edu).map((item) => item.id), [student.id]);
  assert.throws(() => create({ nextSchool: '서울고' }), /목록에서 선택/);
  const confirmed = applyEduAction(edu, { type: 'nextSchool.confirm', studentId: student.id }, options);
  assert.equal(confirmed.students[0].nextSchoolStatus, 'confirmed');
  assert.equal(plannedNextSchools(confirmed).length, 0);
  assert.equal(confirmed.events.at(-1).type, 'nextSchool.confirmed');
  assert.equal(applyEduAction(confirmed, { type: 'nextSchool.confirm', studentId: student.id }, options), confirmed, 'confirming twice adds no history');
  // Saving the profile without the next-school fields keeps them.
  const kept = applyEduAction(confirmed, { type: 'student.save', id: student.id, values: { ...values, name: '김원생2' } }, options);
  assert.equal(kept.students[0].nextSchool, '김천고');
  assert.equal(kept.students[0].nextSchoolStatus, 'confirmed');
  // Back to planned, then cleared.
  const replanned = saveProfile(confirmed, { nextSchool: '율곡고', nextSchoolStatus: 'planned' });
  assert.equal(replanned.students[0].nextSchool, '율곡고');
  assert.equal(plannedNextSchools(replanned).length, 1);
  const cleared = saveProfile(replanned, { nextSchool: '' });
  assert.equal(cleared.students[0].nextSchool, '');
  assert.equal(plannedNextSchools(cleared).length, 0);
  // Withdrawn students do not raise reminders.
  const withdrawn = applyEduAction(edu, { type: 'student.withdraw', id: student.id }, options);
  assert.equal(plannedNextSchools(withdrawn).length, 0);
  assert.throws(() => normalizeEdu({ ...edu, students: [{ ...student, nextSchoolStatus: 'maybe' }] }), /상태/);
});

test('records saved before next schools existed still load and save unchanged', () => {
  const edu = create();
  const legacy = JSON.parse(JSON.stringify(edu));
  assert.doesNotThrow(() => normalizeEdu(legacy));
  assert.equal(saveProfile(legacy, {}), legacy, 'an unchanged save adds no event');
});

test('middle and high school students pick their school from the list; others type it', () => {
  assert.equal(schoolOptionsFor(9).length, 10);
  assert.equal(schoolOptionsFor(9).at(-1), '알 수 없음');
  assert.equal(schoolOptionsFor(11).at(-1), '알 수 없음');
  assert.ok(!NEXT_SCHOOL_OPTIONS.includes('알 수 없음'));
  assert.equal(schoolOptionsFor(10)[0], '김천고');
  assert.equal(schoolOptionsFor(3), null);
  assert.equal(schoolOptionsFor(13), null);
  assert.throws(() => create({ school: '서울중학교' }), /목록에서 선택/);
  assert.throws(() => create({ school: '김천중', grade: 10 }), /목록에서 선택/);
  assert.equal(create({ school: '김천고', grade: 10 }).students[0].school, '김천고');
  assert.equal(create({ school: '푸른초등학교', grade: 4, birthYear: 2016 }).students[0].school, '푸른초등학교');
  // A school typed before the list existed keeps working on later saves.
  const edu = create();
  const legacy = { ...edu, students: [{ ...edu.students[0], school: '김천중학교' }] };
  const renamed = saveProfile(legacy, { name: '새이름' });
  assert.equal(renamed.students[0].school, '김천중학교');
  assert.equal(saveProfile(legacy, { school: '김천중' }).students[0].school, '김천중');
});

test('phone numbers get hyphens while typing', () => {
  assert.equal(formatPhone('01012345678'), '010-1234-5678');
  assert.equal(formatPhone('010-12'), '010-12');
  assert.equal(formatPhone('0101234'), '010-123-4');
  assert.equal(formatPhone('0212345678'), '02-1234-5678');
  assert.equal(formatPhone('021234567'), '02-123-4567');
  assert.equal(formatPhone('0541234567'), '054-123-4567');
  assert.equal(formatPhone('010 1234 5678 99'), '010-1234-5678');
  assert.equal(formatPhone(''), '');
});

test('registration status defaults to registered and older records stay registered', () => {
  const edu = create();
  assert.equal(Object.hasOwn(edu.students[0], 'registered'), false);
  assert.equal(isRegistered(edu.students[0]), true);
  const prospect = create({ registered: false });
  assert.equal(prospect.students[0].registered, false);
  assert.equal(isRegistered(prospect.students[0]), false);
  const joined = saveProfile(prospect, { registered: true });
  assert.equal(isRegistered(joined.students[0]), true);
  assert.deepEqual(joined.events.at(-1).changes, [{ field: 'registered', before: false, after: true }]);
  const kept = applyEduAction(prospect, { type: 'student.save', id: prospect.students[0].id, values: { ...values, name: '새이름' } }, options);
  assert.equal(kept.students[0].registered, false, 'saves without the field keep it');
  assert.throws(() => normalizeEdu({ ...edu, students: [{ ...edu.students[0], registered: 'yes' }] }), /등록 여부/);
});

test('grade follows the birth year when the form sends none', () => {
  assert.deepEqual([BIRTH_YEAR_OPTIONS[0], BIRTH_YEAR_OPTIONS.at(-1), BIRTH_YEAR_OPTIONS.length], [2009, 2020, 12]);
  assert.equal(gradeForBirthYear(2011, NOW), 9);
  assert.equal(gradeForBirthYear(2009, NOW), 11);
  assert.equal(gradeForBirthYear(2009, new Date('2027-03-01T00:00:00Z')), 12);
  assert.equal(gradeForBirthYear(2020, new Date('2027-03-01T00:00:00Z')), 1);
  assert.equal(gradeForBirthYear(2000, NOW), 13);
  const { grade, ...withoutGrade } = values;
  const edu = applyEduAction(normalizeEdu(), { type: 'student.save', values: { ...withoutGrade, birthYear: 2010, school: '김천고' } }, options);
  assert.equal(currentGrade(edu.students[0], NOW), 10);
});

test('알 수 없음 can be saved as a middle or high school', () => {
  const edu = create({ school: '알 수 없음' });
  assert.equal(edu.students[0].school, '알 수 없음');
});

test('the profile form saves the memo with the rest; other saves keep it', () => {
  const { grade, ...withoutGrade } = values;
  let edu = applyEduAction(normalizeEdu(), { type: 'student.save', values: { ...withoutGrade, memo: '첫 메모' } }, options);
  const id = edu.students[0].id;
  assert.equal(edu.students[0].memo, '첫 메모');
  edu = applyEduAction(edu, { type: 'student.save', id, values: { ...withoutGrade, studentPhone: '010-9999-8888' } }, options);
  assert.equal(edu.students[0].memo, '첫 메모');
  edu = applyEduAction(edu, { type: 'student.save', id, values: { ...withoutGrade, studentPhone: '010-9999-8888', memo: '바뀐 메모' } }, options);
  assert.equal(edu.students[0].memo, '바뀐 메모');
  assert.deepEqual(edu.events.at(-1).changes, [{ field: 'memo', before: '첫 메모', after: '바뀐 메모' }]);
});

test('contact and kakao checks start unchecked and toggle with history', () => {
  let edu = create();
  const id = edu.students[0].id;
  assert.equal(edu.students[0].checks, undefined);
  edu = applyEduAction(edu, { type: 'student.check', id, check: 'kakao', checked: true }, options);
  assert.deepEqual(edu.students[0].checks, { kakao: true });
  assert.deepEqual(edu.events.at(-1).changes, [{ field: 'kakaoCheck', before: false, after: true }]);
  assert.equal(applyEduAction(edu, { type: 'student.check', id, check: 'kakao', checked: true }, options), edu);
  edu = applyEduAction(edu, { type: 'student.check', id, check: 'contact', checked: true }, options);
  edu = applyEduAction(edu, { type: 'student.check', id, check: 'kakao', checked: false }, options);
  assert.deepEqual(edu.students[0].checks, { kakao: false, contact: true });
  assert.doesNotThrow(() => normalizeEdu(edu));
  assert.throws(() => applyEduAction(edu, { type: 'student.check', id, check: 'email', checked: true }, options));
  // A profile save keeps the checks.
  const { grade, ...withoutGrade } = values;
  edu = applyEduAction(edu, { type: 'student.save', id, values: { ...withoutGrade, studentPhone: '010-1111-2222' } }, options);
  assert.equal(edu.students[0].checks.contact, true);
});

test('SIM is a third card check', () => {
  let edu = create();
  edu = applyEduAction(edu, { type: 'student.check', id: edu.students[0].id, check: 'sim', checked: true }, options);
  assert.deepEqual(edu.students[0].checks, { sim: true });
  assert.deepEqual(edu.events.at(-1).changes, [{ field: 'simCheck', before: false, after: true }]);
});

test('a student can be saved with 출생년도 모름 and gets a grade once the year is known', () => {
  const { grade, ...withoutGrade } = values;
  let edu = applyEduAction(normalizeEdu(), { type: 'student.save', values: { ...withoutGrade, birthYear: null, school: '김천여고' } }, options);
  const student = edu.students[0];
  assert.equal(student.birthYear, null);
  assert.equal(student.academic, undefined);
  assert.equal(currentGrade(student, NOW), null);
  assert.equal(gradeLabel(currentGrade(student, NOW)), '미정');
  assert.doesNotThrow(() => normalizeEdu(edu));
  // No promotions for an unknown grade.
  assert.equal(reconcilePromotions(edu, new Date('2028-03-01T00:00:00Z')).events.length, edu.events.length);
  edu = applyEduAction(edu, { type: 'student.save', id: student.id, values: { ...withoutGrade, birthYear: 2010, school: '김천여고' } }, options);
  assert.equal(currentGrade(edu.students[0], NOW), 10);
  // And back to unknown drops the grade anchor.
  edu = applyEduAction(edu, { type: 'student.save', id: student.id, values: { ...withoutGrade, birthYear: null, school: '김천여고' } }, options);
  assert.equal(edu.students[0].academic, undefined);
  assert.throws(() => applyEduAction(normalizeEdu(), { type: 'student.save', values: { ...withoutGrade, birthYear: '' } }, options));
});
