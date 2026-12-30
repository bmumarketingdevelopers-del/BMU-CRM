import { CRAFT_SPECIALTY_OPTIONS, JOB_ROLE_OTHER } from "@bmu/shared";

/** The choices of the Job role field on the forms that add a person (Add person, Start onboarding). */
export function JobRoleOptions({ required }: { required: boolean }) {
  return (
    <>
      <option value="">{required ? "Pick a job role" : "Job role (optional)"}</option>
      {CRAFT_SPECIALTY_OPTIONS.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
      <option value={JOB_ROLE_OTHER}>Other (not in this list)</option>
    </>
  );
}
