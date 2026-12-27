import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { addDays, apiErrorMessage } from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import usePatientHealth from "../PatientHealth/usePatientHealth";
import { allergyTerms, matchAllergy } from "../PatientHealth/allergyMatch";
import { confirmAiWarnings } from "../PatientHealth/aiAllergyDialog";
import Swal from "../../utils/swal";

const MAX_MEDICINES = 20;
const MAX_TESTS = 20;
const FREQUENCIES = ["1+0+0", "0+0+1", "1+0+1", "1+1+1"];
const INSTRUCTIONS = ["Before meal", "After meal"];

const emptyMedicine = () => ({ name: "", dose: "", frequency: "", duration: "", instructions: "" });

const fromPrescription = (rx) => ({
  diagnosis: rx?.diagnosis ?? "",
  medicines: rx?.medicines?.length
    ? rx.medicines.map((m) => ({
        name: m.name,
        dose: m.dose ?? "",
        frequency: m.frequency,
        duration: m.duration ?? "",
        instructions: m.instructions ?? "",
      }))
    : [emptyMedicine()],
  tests: rx?.tests ?? [],
  advice: rx?.advice ?? "",
  followUpDate: rx?.followUpDate ?? "",
});

const isBlankRow = (m) => !m.name.trim() && !m.dose.trim() && !m.frequency.trim() && !m.duration.trim() && !m.instructions.trim();

const QuickPick = ({ options, onPick, label }) => (
  <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
    {options.map((o) => (
      <button
        key={o}
        type="button"
        onClick={() => onPick(o)}
        className="min-h-[32px] px-2.5 rounded-[8px] border border-line bg-white text-xs font-semibold text-ink tabular-nums hover:border-[var(--teal)] hover:text-brand-strong"
      >
        {o}
      </button>
    ))}
  </div>
);

/** The doctor's prescription form for one visit; saves with PUT and refreshes the visit. */
/** `lastVisit`: the patient's previous visit with this doctor, offered as a source to copy medicines from. */
const PrescriptionEditor = ({ appointment, lastVisit, onSaved, onCancel }) => {
  const { data: health } = usePatientHealth(appointment.id);
  const terms = allergyTerms(health?.allergies);
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { data: labTests = [] } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60_000,
  });
  const [form, setForm] = useState(() => fromPrescription(appointment.prescription));
  const [testDraft, setTestDraft] = useState("");
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);
  const [checking, setChecking] = useState(false);

  const setField = (key, value) => {
    setSaved(false);
    setFormError("");
    setForm((f) => ({ ...f, [key]: value }));
  };
  const setMedicine = (index, key, value) => {
    setSaved(false);
    setFormError("");
    setForm((f) => ({ ...f, medicines: f.medicines.map((m, i) => (i === index ? { ...m, [key]: value } : m)) }));
  };
  const addMedicine = () => setField("medicines", [...form.medicines, emptyMedicine()]);
  const removeMedicine = (index) => {
    const next = form.medicines.filter((_, i) => i !== index);
    setField("medicines", next.length ? next : [emptyMedicine()]);
  };
  const lastMedicines = lastVisit?.prescription?.medicines ?? [];
  const copyLastMedicines = () => {
    const kept = form.medicines.filter((m) => !isBlankRow(m));
    const have = new Set(kept.map((m) => m.name.trim().toLowerCase()));
    const copied = fromPrescription({ medicines: lastMedicines }).medicines.filter(
      (m) => !have.has(m.name.trim().toLowerCase()),
    );
    const next = [...kept, ...copied].slice(0, MAX_MEDICINES);
    setField("medicines", next.length ? next : [emptyMedicine()]);
  };

  const addTest = () => {
    const t = testDraft.trim();
    if (!t) return;
    if (form.tests.length >= MAX_TESTS) return;
    if (!form.tests.some((x) => x.toLowerCase() === t.toLowerCase())) setField("tests", [...form.tests, t]);
    setTestDraft("");
  };

  const save = useMutation({
    mutationFn: async (body) =>
      (await axiosSecure.put(`/doctor/appointments/${appointment.id}/prescription`, body)).data,
    onMutate: () => {
      setFormError("");
      setSaved(false);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["appointment", appointment.id], data);
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      queryClient.invalidateQueries({ queryKey: ["doctorHistory"] });
      setSaved(true);
      onSaved?.();
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
      setFormError(apiErrorMessage(err, "Could not save the prescription."));
    },
  });

  // Advisory AI check of the medicines against the patient's notes. Never blocks saving on its own.
  const aiCheck = async (medicines) => {
    if (medicines.length === 0) return { proceed: true, note: "" };
    setChecking(true);
    try {
      const { data } = await axiosSecure.post(`/doctor/appointments/${appointment.id}/allergy-check`, {
        medicines: medicines.map((m) => (m.dose ? { name: m.name, dose: m.dose.slice(0, 40) } : { name: m.name })),
      });
      if (data.status === "checked" && data.warnings.length > 0) {
        setChecking(false);
        return { proceed: await confirmAiWarnings(data.warnings), note: "" };
      }
      if (data.status === "unavailable") {
        return { proceed: true, note: "The AI allergy check couldn't run this time. Check the patient's allergies yourself." };
      }
      return { proceed: true, note: "" };
    } catch {
      return { proceed: true, note: "The AI allergy check couldn't run this time. Check the patient's allergies yourself." };
    } finally {
      setChecking(false);
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (checking || save.isPending) return;
    const medicines = form.medicines.filter((m) => !isBlankRow(m));
    const half = medicines.findIndex((m) => !m.name.trim() || !m.frequency.trim());
    if (half !== -1) {
      setFormError(`Medicine ${half + 1} needs both a name and how often to take it.`);
      return;
    }
    const body = {
      diagnosis: form.diagnosis.trim(),
      medicines: medicines.map((m) => ({
        name: m.name.trim(),
        dose: m.dose.trim(),
        frequency: m.frequency.trim(),
        duration: m.duration.trim(),
        instructions: m.instructions.trim(),
      })),
      tests: form.tests,
      advice: form.advice.trim(),
      followUpDate: form.followUpDate || null,
    };
    if (!body.diagnosis && body.medicines.length === 0 && body.tests.length === 0 && !body.advice) {
      setFormError("Add a diagnosis, a medicine, a test or advice.");
      return;
    }
    setFormError("");
    const { proceed, note } = await aiCheck(body.medicines);
    if (!proceed) return;
    save.mutate(body, {
      onSuccess: () => {
        if (note) {
          Swal.fire({ toast: true, position: "top-end", icon: "info", text: note, timer: 7000, showConfirmButton: false });
        }
      },
    });
  };

  const minFollowUp = addDays(appointment.date, 1);
  const maxFollowUp = addDays(appointment.date, 365);

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div className="app-field">
        <label htmlFor="rx-diagnosis" className="app-label">
          Diagnosis
        </label>
        <input
          id="rx-diagnosis"
          className="app-input"
          maxLength={500}
          value={form.diagnosis}
          onChange={(e) => setField("diagnosis", e.target.value)}
          placeholder="e.g. Acute pharyngitis"
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="font-display text-lg font-bold text-ink">Rx</legend>
        {lastMedicines.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-brand-soft px-3 py-2">
            <p className="text-sm text-ink">
              Last visit on {formatLongDate(lastVisit.date)}: {lastMedicines.length}{" "}
              {lastMedicines.length === 1 ? "medicine" : "medicines"}
            </p>
            <button
              type="button"
              onClick={copyLastMedicines}
              className="app-action app-action-secondary app-action-sm sm:ml-auto"
            >
              Copy medicines
            </button>
          </div>
        )}
        <ol className="space-y-3">
          {form.medicines.map((m, i) => {
            const n = i + 1;
            return (
              <li key={i} className="rounded-[12px] border border-line bg-canvas/50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-muted tabular-nums">Medicine {n}</p>
                  <button
                    type="button"
                    onClick={() => removeMedicine(i)}
                    aria-label={`Remove medicine ${n}`}
                    className="app-action app-action-secondary app-action-sm"
                  >
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="app-field md:col-span-7">
                    <label htmlFor={`rx-name-${i}`} className="app-label">
                      Name
                    </label>
                    <input
                      id={`rx-name-${i}`}
                      className="app-input"
                      maxLength={120}
                      value={m.name}
                      onChange={(e) => setMedicine(i, "name", e.target.value)}
                      placeholder="e.g. Paracetamol"
                      aria-describedby={matchAllergy(m.name, terms) ? `rx-allergy-${i}` : undefined}
                    />
                    {matchAllergy(m.name, terms) && (
                      <p id={`rx-allergy-${i}`} className="app-notice app-notice-danger text-[13px] mt-1.5" role="alert">
                        Check first: the patient lists an allergy to &ldquo;{matchAllergy(m.name, terms)}&rdquo;.
                      </p>
                    )}
                  </div>
                  <div className="app-field md:col-span-5">
                    <label htmlFor={`rx-dose-${i}`} className="app-label">
                      Dose
                    </label>
                    <input
                      id={`rx-dose-${i}`}
                      className="app-input"
                      maxLength={40}
                      value={m.dose}
                      onChange={(e) => setMedicine(i, "dose", e.target.value)}
                      placeholder="500 mg"
                    />
                  </div>
                  <div className="app-field md:col-span-4">
                    <label htmlFor={`rx-freq-${i}`} className="app-label">
                      How often
                    </label>
                    <input
                      id={`rx-freq-${i}`}
                      className="app-input tabular-nums"
                      maxLength={40}
                      value={m.frequency}
                      onChange={(e) => setMedicine(i, "frequency", e.target.value)}
                      placeholder="1+0+1"
                    />
                    <QuickPick
                      options={FREQUENCIES}
                      label={`How often for medicine ${n}`}
                      onPick={(v) => setMedicine(i, "frequency", v)}
                    />
                  </div>
                  <div className="app-field md:col-span-3">
                    <label htmlFor={`rx-dur-${i}`} className="app-label">
                      Duration
                    </label>
                    <input
                      id={`rx-dur-${i}`}
                      className="app-input"
                      maxLength={40}
                      value={m.duration}
                      onChange={(e) => setMedicine(i, "duration", e.target.value)}
                      placeholder="7 days"
                    />
                  </div>
                  <div className="app-field md:col-span-5">
                    <label htmlFor={`rx-ins-${i}`} className="app-label">
                      Instructions
                    </label>
                    <input
                      id={`rx-ins-${i}`}
                      className="app-input"
                      maxLength={120}
                      value={m.instructions}
                      onChange={(e) => setMedicine(i, "instructions", e.target.value)}
                      placeholder="After meal"
                    />
                    <QuickPick
                      options={INSTRUCTIONS}
                      label={`Instructions for medicine ${n}`}
                      onPick={(v) => setMedicine(i, "instructions", v)}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {form.medicines.length < MAX_MEDICINES && (
          <button type="button" onClick={addMedicine} className="app-action app-action-secondary app-action-sm">
            Add medicine
          </button>
        )}
      </fieldset>

      <div className="app-field">
        <label htmlFor="rx-test" className="app-label">
          Tests advised
        </label>
        <div className="flex gap-2">
          <input
            id="rx-test"
            list="rx-test-options"
            className="app-input"
            maxLength={120}
            value={testDraft}
            disabled={form.tests.length >= MAX_TESTS}
            onChange={(e) => setTestDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTest();
              }
            }}
            placeholder="e.g. CBC"
          />
          <datalist id="rx-test-options">
            {labTests.map((t) => (
              <option key={t.code} value={t.name} />
            ))}
          </datalist>
          <button
            type="button"
            onClick={addTest}
            disabled={!testDraft.trim() || form.tests.length >= MAX_TESTS}
            className="app-action app-action-secondary shrink-0"
          >
            Add
          </button>
        </div>
        <p className="app-help">
          Pick from the list so patients can order the test online. You can also type any other test.
        </p>
        {form.tests.length > 0 && (
          <ul className="flex flex-wrap gap-2 pt-1">
            {form.tests.map((t) => (
              <li
                key={t}
                className="inline-flex items-center gap-1 rounded-[8px] border border-line bg-white pl-2.5 pr-1 py-1 text-sm text-ink"
              >
                <span className="break-all">{t}</span>
                <button
                  type="button"
                  onClick={() => setField("tests", form.tests.filter((x) => x !== t))}
                  aria-label={`Remove test ${t}`}
                  className="min-w-[28px] min-h-[28px] rounded-[6px] text-muted hover:text-ink hover:bg-canvas"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="app-field">
        <label htmlFor="rx-advice" className="app-label">
          Advice
        </label>
        <textarea
          id="rx-advice"
          className="app-input"
          maxLength={2000}
          value={form.advice}
          onChange={(e) => setField("advice", e.target.value)}
          placeholder="e.g. Rest, drink plenty of water"
        />
      </div>

      <div className="app-field max-w-xs">
        <label htmlFor="rx-follow" className="app-label">
          Follow-up date
        </label>
        <input
          id="rx-follow"
          type="date"
          className="app-input"
          min={minFollowUp}
          max={maxFollowUp}
          value={form.followUpDate}
          onChange={(e) => setField("followUpDate", e.target.value)}
        />
        {form.followUpDate && (
          <button
            type="button"
            onClick={() => setField("followUpDate", "")}
            className="justify-self-start text-sm font-semibold text-brand-strong hover:text-brand min-h-[32px]"
          >
            Clear
          </button>
        )}
      </div>

      {formError && (
        <p role="alert" className="app-notice app-notice-danger">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={save.isPending || checking} className="app-action">
          {checking ? "Checking allergies…" : save.isPending ? "Saving…" : "Save prescription"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={save.isPending || checking} className="app-action app-action-secondary">
            Cancel
          </button>
        )}
        <p role="status" className="text-sm font-semibold text-brand-strong">
          {saved ? "Saved" : ""}
        </p>
      </div>
    </form>
  );
};

export default PrescriptionEditor;
