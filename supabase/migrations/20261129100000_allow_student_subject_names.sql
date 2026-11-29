-- Keep student subject labels flexible as the learning UI adds course names.
-- Ownership remains enforced by the existing RLS policies; this only validates the label itself.
alter table public.student_study_sessions
  drop constraint if exists student_study_sessions_subject_name_check;
alter table public.student_study_sessions
  add constraint student_study_sessions_subject_name_check
  check (char_length(btrim(subject_name)) between 1 and 100);

alter table public.student_test_subjects
  drop constraint if exists student_test_subjects_subject_check;
alter table public.student_test_subjects
  add constraint student_test_subjects_subject_check
  check (char_length(btrim(subject)) between 1 and 100);
