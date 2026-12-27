import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { HiOutlineClipboardDocumentList } from "react-icons/hi2";
import useT from "../../i18n/useT";
import PrescriptionEditor from "./PrescriptionEditor";
import PrescriptionView from "./PrescriptionView";
import OrderPrescribedTests from "./OrderPrescribedTests";
import usePreviousVisits from "./usePreviousVisits";
import { dhakaToday } from "../../utils/dhakaDate";
import { formatTimestamp12 } from "../../utils/appointmentDisplay";

const EDIT_HOURS = 24;

/** When the doctor may still write or correct this visit's prescription (mirrors the server rule). */
const editableUntil = (apt) => {
  if (apt.status === "in_progress") return Infinity;
  if (apt.status === "completed" && apt.completedAt) {
    const until = Date.parse(apt.completedAt) + EDIT_HOURS * 3600_000;
    return Date.now() < until ? until : null;
  }
  return null;
};

/** The visit's prescription: an editor for the visit's doctor, a printable slip for everyone else. */
const PrescriptionSection = ({ appointment, role }) => {
  const { t } = useT();
  const ref = useRef(null);
  const { hash } = useLocation();
  const { status, prescription } = appointment;
  const isDoctor = role === "doctor";
  // A saved prescription opens as the printable slip; the doctor switches to the form to change it.
  const [editing, setEditing] = useState(false);
  const until = isDoctor ? editableUntil(appointment) : null;
  // Only fetched while the doctor can write: the newest earlier visit is offered to copy from.
  const { data: previous } = usePreviousVisits(appointment.id, until !== null);
  const lastVisit = previous?.find((v) => v.prescription?.medicines?.length) ?? null;

  let body = null;
  let note = "";
  if (isDoctor) {
    if (until !== null) {
      body =
        prescription && !editing ? (
          <PrescriptionView
            appointment={appointment}
            actions={
              <button type="button" onClick={() => setEditing(true)} className="app-action app-action-sm">
                Edit prescription
              </button>
            }
          />
        ) : (
          <PrescriptionEditor
            appointment={appointment}
            lastVisit={lastVisit}
            onSaved={() => setEditing(false)}
            onCancel={prescription ? () => setEditing(false) : undefined}
          />
        );
      if (until !== Infinity) {
        note = `${prescription ? "You can correct this prescription" : "You can write a prescription for this visit"} until ${formatTimestamp12(new Date(until).toISOString())}.`;
      }
    } else if (prescription) {
      body = <PrescriptionView appointment={appointment} />;
    } else if (status === "completed") {
      note = "No prescription was written for this visit.";
    } else if (status === "booked" || status === "checked_in") {
      note = "Call the patient in to write a prescription.";
    }
  } else if (prescription) {
    const followUp = prescription.followUpDate;
    const isPatient = role === "patient";
    const canBookFollowUp = isPatient && followUp && followUp >= dhakaToday() && appointment.doctor?.id;
    body = (
      <PrescriptionView
        appointment={appointment}
        actions={
          isPatient ? (
            <>
              {canBookFollowUp && (
                <Link
                  to={`/makeappointment/${appointment.doctor.id}?date=${followUp}`}
                  className="app-action app-action-sm"
                >
                  {t("Book follow-up")}
                </Link>
              )}
              <OrderPrescribedTests appointment={appointment} />
            </>
          ) : null
        }
      />
    );
  } else if (status === "completed") {
    note = t("The doctor did not add a prescription to this visit.");
  }

  const visible = Boolean(body || note);

  useEffect(() => {
    if (visible && hash === "#prescription") ref.current?.scrollIntoView({ block: "start" });
  }, [visible, hash]);

  if (!visible) return null;

  return (
    <section
      id="prescription"
      ref={ref}
      className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24"
      aria-labelledby="prescription-heading"
    >
      <div className="flex items-center gap-2.5">
        <span className="app-icon-chip" aria-hidden="true">
          <HiOutlineClipboardDocumentList className="w-[18px] h-[18px]" />
        </span>
        <h2 id="prescription-heading" className="app-section-title">
          {t("Prescription")}
        </h2>
      </div>
      {note && <p className="text-sm text-muted">{note}</p>}
      {body}
    </section>
  );
};

export default PrescriptionSection;
