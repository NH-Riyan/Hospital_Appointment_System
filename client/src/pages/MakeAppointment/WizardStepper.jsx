import { HiCheck } from "react-icons/hi2";
import useT from "../../i18n/useT";

export const WIZARD_STEPS = [
  { number: 1, label: "Pick a date" },
  { number: 2, label: "Appointment type" },
  { number: 3, label: "Notes & records" },
  { number: 4, label: "Review & confirm" },
];

const WizardStepper = ({ currentStep, onStepClick, disabled = false, stepperRef }) => {
  const { t } = useT();
  return (
    <nav ref={stepperRef} aria-label={t("Booking steps")} className="app-surface p-3.5 sm:p-4 scroll-mt-24">
      <ol className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {WIZARD_STEPS.map((step) => {
          const isDone = step.number < currentStep;
          const isCurrent = step.number === currentStep;

          const badgeClass = isCurrent
            ? "bg-brand text-white border-brand"
            : isDone
              ? "bg-brand-soft text-brand-strong border-[rgb(20_125_120/0.35)]"
              : "bg-canvas text-muted border-line";

          const cardClass = isCurrent
            ? "bg-[rgb(20_125_120/0.07)] border-[rgb(20_125_120/0.35)] text-ink"
            : isDone
              ? "bg-white border-line text-ink hover:border-brand/50 hover:bg-canvas/70 cursor-pointer active:scale-[0.98]"
              : "bg-canvas/60 border-line/70 text-muted";

          const content = (
            <>
              <span
                aria-hidden="true"
                className={`w-7 h-7 rounded-full border text-xs font-bold inline-flex items-center justify-center shrink-0 tabular-nums transition-colors duration-150 ease-out ${badgeClass}`}
              >
                {isDone ? <HiCheck className="w-4 h-4" /> : step.number}
              </span>
              <span
                className={`min-w-0 text-left text-[13px] sm:text-sm font-semibold leading-snug ${
                  isCurrent || isDone ? "text-ink" : "text-muted"
                }`}
              >
                {t(step.label)}
              </span>
            </>
          );

          return (
            <li key={step.number} className="min-w-0">
              {isDone ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onStepClick(step.number)}
                  aria-label={t("Go back to step {n}: {label}", { n: step.number, label: t(step.label) })}
                  className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-[10px] border transition-[transform,background-color,border-color] duration-150 ease-out ${cardClass}`}
                >
                  {content}
                </button>
              ) : (
                <div
                  aria-current={isCurrent ? "step" : undefined}
                  className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-[10px] border ${cardClass}`}
                >
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default WizardStepper;
