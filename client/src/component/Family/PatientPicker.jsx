import { useId } from "react";
import { RELATION_LABELS } from "./useFamily";
import useT from "../../i18n/useT";

const initialOf = (name) => (name || "?").trim().charAt(0).toUpperCase() || "?";

/**
 * "Who is this for?" as one row of compact chips: initial, name and relation.
 * The chosen person's patient code shows once, under the row. Renders nothing
 * for an account without family members.
 */
const PatientPicker = ({ family, value, onChange, legend = "Who is this for?" }) => {
  const { t } = useT();
  const groupName = useId();
  const hintId = useId();

  if (!Array.isArray(family) || family.length < 2) return null;
  const chosen = family.find((p) => p.id === value) || null;

  return (
    <fieldset aria-describedby={chosen ? hintId : undefined}>
      <legend className="text-[15px] font-semibold text-ink">{t(legend)}</legend>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {family.map((person) => {
          const isSelf = person.relation === "self";
          const active = value === person.id;
          const relation = isSelf ? t("You") : t(RELATION_LABELS[person.relation] || person.relation);
          return (
            <label
              key={person.id}
              className={`inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-[10px] border py-1.5 pl-1.5 pr-3.5 transition-[background-color,border-color] duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#147d78] ${
                active ? "border-brand bg-[rgb(20_125_120/0.08)]" : "border-line bg-white hover:bg-canvas"
              }`}
            >
              <input
                type="radio"
                name={groupName}
                value={person.id}
                checked={active}
                onChange={() => onChange(person.id)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold transition-colors duration-150 ${
                  active ? "bg-[#147d78] text-white" : "bg-[#e8f3f2] text-[#147d78]"
                }`}
              >
                {initialOf(person.fullName)}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block max-w-[11rem] truncate text-sm font-semibold text-ink">{person.fullName}</span>
                <span className={`block text-xs ${active ? "text-brand" : "text-muted"}`}>{relation}</span>
              </span>
            </label>
          );
        })}
      </div>
      {chosen && (
        <p id={hintId} className="mt-2 text-xs text-muted">
          {chosen.relation === "self"
            ? t("Patient code for you:")
            : t("Patient code for {name}:", { name: chosen.fullName })}{" "}
          <span className="font-medium text-ink tabular-nums">{chosen.patientCode}</span>
        </p>
      )}
    </fieldset>
  );
};

export default PatientPicker;
