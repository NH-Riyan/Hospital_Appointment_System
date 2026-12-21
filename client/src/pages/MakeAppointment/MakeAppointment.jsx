import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { HiOutlineArrowLeft, HiOutlineCalendar } from "react-icons/hi2";
import { FaCheckCircle } from "react-icons/fa";
import { ErrorState, LoadingState, PageHeader } from "../../component/UI";
import AvailabilityStrip from "../../component/Doctor/AvailabilityStrip";
import { apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";
import RecordPicker from "./RecordPicker";
import WizardStepper from "./WizardStepper";
import { BookingSummarySidebar, MobileBookingBar, formatFee } from "./BookingSummary";
import ReviewStep from "./ReviewStep";

const NOTES_MAX = 1000;
const TYPE_LABELS = { consultation: "Consultation", report_review: "Report review" };

// Exact Bangla copy for known server error codes. Unknown codes use the server's own message.
const BOOKING_ERRORS = {
  doctor_full: "এই দিনের সব সিরিয়াল শেষ",
  already_booked: "আপনি এই দিনে এই ডাক্তারের সিরিয়াল আগেই নিয়েছেন",
  closed_for_today: "আজকের চেম্বার সময় শেষ",
  outside_window: "এই ডাক্তার এত দিন আগে বুকিং নেন না",
  not_working_day: "ডাক্তার এই দিনে বসেন না",
  doctor_on_leave: "ডাক্তার এই দিনে ছুটিতে আছেন",
  fee_not_set: "এই ধরনের ভিজিটের ফি ডাক্তার এখনো ঠিক করেননি",
};

const bookingErrorMessage = (err) => {
  const code = err?.response?.data?.error?.code;
  if (code && BOOKING_ERRORS[code]) return BOOKING_ERRORS[code];
  return apiErrorMessage(err, "Failed to book appointment. Please try again.");
};

const MakeAppointment = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDate = searchParams.get("date") || "";
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  const [pickedDate, setPickedDate] = useState("");
  const [type, setType] = useState("consultation");
  const [recordIds, setRecordIds] = useState([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [needPick, setNeedPick] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);

  const inFlight = useRef(false);
  const stepperRef = useRef(null);
  const stepHeadingRef = useRef(null);
  const lastStep = useRef(null);

  // Same key as DocDetails so a doctor_full refetch refreshes both pages.
  const { data: doctor, isLoading, isError, error: loadError, refetch } = useQuery({
    queryKey: ["doctor", id],
    queryFn: async () => (await axiosSecure.get(`/doctors/${id}`)).data,
    staleTime: 1000 * 30,
    retry: (count, err) => err?.response?.status !== 404 && count < 2,
  });

  const availability = doctor?.availability || [];
  const firstOpen = availability.find((d) => d.open)?.date || "";
  const requestedOpen = availability.find((d) => d.date === requestedDate && d.open)?.date || "";
  const pickedOpen = availability.find((d) => d.date === pickedDate && d.open)?.date || "";
  const selectedDate = needPick ? pickedOpen : pickedOpen || requestedOpen || firstOpen;
  const selectedDay = availability.find((d) => d.date === selectedDate) || null;
  // A follow-up link can ask for a date past the doctor's booking window.
  const lastBookable = availability.length ? availability[availability.length - 1].date : "";
  const requestedNotOpenYet = Boolean(requestedDate && lastBookable && requestedDate > lastBookable);
  const requestedLabel = requestedNotOpenYet
    ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(
        new Date(`${requestedDate}T00:00:00Z`),
      )
    : "";

  useEffect(() => {
    // Scroll only when the step actually changes (StrictMode re-runs effects on mount).
    const prev = lastStep.current;
    lastStep.current = currentStep;
    if (prev === null || prev === currentStep) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    stepperRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
    stepHeadingRef.current?.focus({ preventScroll: true });
  }, [currentStep]);

  const goToStep = (step) => {
    if (book.isPending) return;
    if (step !== 1) setError("");
    setCurrentStep(step);
  };

  const book = useMutation({
    mutationFn: async (payload) => (await axiosSecure.post("/appointments", payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctor", id] });
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["doctorAppointmentsOnDate"] });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["records"] });
    },
    onError: async (err, payload) => {
      setError(bookingErrorMessage(err));
      const code = err?.response?.data?.error?.code;
      // Day state changed under us: refresh availability so the strip is accurate.
      if (code && BOOKING_ERRORS[code]) {
        await queryClient.refetchQueries({ queryKey: ["doctor", id] });
        const fresh = queryClient.getQueryData(["doctor", id]);
        const stillOpen = fresh?.availability?.some((d) => d.date === payload.date && d.open);
        if (!stillOpen) {
          setPickedDate("");
          setNeedPick(true);
          setCurrentStep(1);
        }
      }
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const handleSubmit = () => {
    if (!selectedDate || book.isPending || inFlight.current) return;
    inFlight.current = true;
    setError("");
    const payload = { doctorId: id, date: selectedDate, type };
    if (notes.trim()) payload.notes = notes.trim();
    if (recordIds.length) payload.recordIds = recordIds;
    book.mutate(payload);
  };

  if (isLoading) return <LoadingState label="Loading doctor and available dates" />;

  if (isError || !doctor) {
    const notFound = loadError?.response?.status === 404;
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content max-w-2xl space-y-4">
          <ErrorState
            title={notFound ? "Doctor not found" : "Doctor details couldn’t be loaded"}
            description={
              notFound
                ? "This doctor is no longer available for booking."
                : apiErrorMessage(loadError, "Check your connection and try again.")
            }
            onRetry={notFound ? undefined : refetch}
          />
          <div>
            <button type="button" onClick={() => navigate(-1)} className="app-action app-action-secondary">
              <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
              Go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const name = doctorDisplayName(doctor.name);
  const fees = { consultation: doctor.consultationFee, report_review: doctor.reportReviewFee };
  const chosenFee = fees[type];

  const result = book.data;
  if (result) {
    const resultDoctorName = result.doctorName ? doctorDisplayName(result.doctorName) : name;
    return (
      <div className="bg-canvas min-h-screen flex items-center justify-center px-4 py-10">
        <div className="app-surface w-full max-w-md p-6 sm:p-8 text-center space-y-5" role="status" aria-live="polite">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#e6f4ec] border border-[#bfe0cd] text-[#1b5e3f] grid place-items-center">
            <FaCheckCircle className="w-7 h-7" aria-hidden="true" />
          </div>

          <div>
            <h1 className="app-heading text-2xl">Appointment booked</h1>
            <p className="text-[15px] text-muted mt-1.5">
              with <span className="font-semibold text-ink">{resultDoctorName}</span>
            </p>
          </div>

          <div className="app-panel-soft py-4 px-4">
            <p className="text-[13px] font-semibold text-navy">Assigned serial</p>
            <p className="font-display text-4xl font-bold text-brand tabular-nums mt-1" aria-label={`Serial number ${result.serialNo}`}>
              #{result.serialNo}
            </p>
          </div>

          <dl className="divide-y divide-line border border-line rounded-[12px] bg-canvas/60 px-4 text-sm text-left">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">Date</dt>
              <dd className="font-semibold text-ink">{formatDateLabel(result.date)}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">Estimated time</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {result.estimatedTime ? `~${formatTime12(result.estimatedTime) || result.estimatedTime}` : "Time depends on queue"}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">Type</dt>
              <dd className="font-semibold text-ink">{TYPE_LABELS[result.type] || result.type}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">Fee</dt>
              <dd className="font-semibold text-ink tabular-nums">{formatTaka(result.fee)}</dd>
            </div>
          </dl>

          <p className="app-notice text-[13px] font-medium">
            Please arrive a little before your estimated time.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <Link to={`/appointment-details/${result.id}`} className="app-action flex-1">
              View appointment
            </Link>
            <Link to="/appointments" className="app-action app-action-secondary flex-1">
              My appointments
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const canSubmit = Boolean(selectedDate) && !book.isPending;

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            disabled={book.isPending}
            className="inline-flex items-center gap-2 min-h-[44px] px-1 text-sm font-semibold text-muted hover:text-brand transition-colors cursor-pointer"
          >
            <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back
          </button>
        </div>

        <PageHeader
          title="Book appointment"
          description={`Booking with ${name}${doctor.specialty ? ` · ${doctor.specialty}` : ""}.`}
        />

        <WizardStepper
          stepperRef={stepperRef}
          currentStep={currentStep}
          disabled={book.isPending}
          onStepClick={goToStep}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <section
              key={currentStep}
              className="app-surface p-5 sm:p-6 space-y-5 wizard-step-enter"
              aria-labelledby="wizard-step-heading"
            >
              {currentStep === 1 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="wizard-step-heading"
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="app-section-title focus:outline-none"
                    >
                      1. Pick a date
                    </h2>
                    {availability.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted">
                        <HiOutlineCalendar className="w-4 h-4 text-brand" aria-hidden="true" />
                        {availability.length === 1 ? "Today" : `Next ${availability.length} days`}
                      </span>
                    )}
                  </div>

                  {requestedNotOpenYet && (
                    <p className="app-notice app-notice-warning" role="status">
                      Booking for {requestedLabel} hasn&apos;t opened yet.
                    </p>
                  )}

                  <div className="booking-date-strip">
                    <AvailabilityStrip
                      availability={availability}
                      selectedDate={selectedDate}
                      disabled={book.isPending}
                      onSelect={(date) => {
                        setPickedDate(date);
                        setNeedPick(false);
                        setError("");
                      }}
                    />
                  </div>

                  {needPick && !selectedDate && availability.some((d) => d.open) && (
                    <p className="app-notice app-notice-warning" role="status">
                      এই দিন আর খালি নেই — অন্য দিন বেছে নিন
                    </p>
                  )}

                  {error && (
                    <div className="app-notice app-notice-danger" role="alert" aria-live="assertive">
                      <p className="font-semibold">Booking failed</p>
                      <p className="mt-1">{error}</p>
                    </div>
                  )}

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={TYPE_LABELS[type]}
                    fee={chosenFee}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
                    <button
                      type="button"
                      disabled={!selectedDate}
                      onClick={() => goToStep(2)}
                      className="app-action w-full sm:w-auto sm:min-w-[160px]"
                    >
                      Continue
                    </button>
                  </div>
                </>
              )}

              {currentStep === 2 && (
                <>
                  <div>
                    <h2
                      id="wizard-step-heading"
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="app-section-title focus:outline-none"
                    >
                      2. Appointment type
                    </h2>
                    <p className="text-sm text-muted mt-1">
                      Choose whether this is a new consultation or a report follow-up.
                    </p>
                  </div>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                    role="radiogroup"
                    aria-labelledby="wizard-step-heading"
                  >
                    {[
                      ["consultation", "Consultation", "Regular consultation with the doctor"],
                      ["report_review", "Report review", "Review existing medical reports"],
                    ].map(([value, label, help]) => {
                      const active = type === value;
                      return (
                        <label
                          key={value}
                          className={`min-h-[96px] flex items-center justify-between gap-3 p-4 sm:p-5 rounded-[12px] border cursor-pointer transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.99] ${
                            active
                              ? "border-brand bg-[rgb(20_125_120/0.08)] ring-1 ring-brand"
                              : "border-line bg-white hover:bg-canvas"
                          }`}
                        >
                          <span className="flex items-start gap-3 min-w-0">
                            <input
                              type="radio"
                              name="appointmentType"
                              value={value}
                              checked={active}
                              onChange={(e) => setType(e.target.value)}
                              className="app-radio mt-0.5"
                            />
                            <span className="min-w-0">
                              <span className="block text-[15px] font-semibold text-ink">{label}</span>
                              <span className="block text-[13px] text-muted mt-0.5">{help}</span>
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span className="block text-[12px] text-muted">Fee</span>
                            <span className="block text-base font-bold text-ink tabular-nums">
                              {formatFee(fees[value])}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={TYPE_LABELS[type]}
                    fee={chosenFee}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="app-action app-action-secondary w-full sm:w-auto sm:min-w-[120px]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="app-action w-full sm:w-auto sm:min-w-[160px]"
                    >
                      Continue
                    </button>
                  </div>
                </>
              )}

              {currentStep === 3 && (
                <>
                  <div>
                    <h2
                      id="wizard-step-heading"
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="app-section-title focus:outline-none"
                    >
                      3. Notes &amp; records
                    </h2>
                    <p className="text-sm text-muted mt-1">
                      Optional details or lab reports to share with the doctor before your visit.
                    </p>
                  </div>

                  <div className="app-field">
                    <label htmlFor="appointment-note" className="app-label">
                      Additional note <span className="font-normal text-muted ml-1">Optional</span>
                    </label>
                    <textarea
                      id="appointment-note"
                      value={notes}
                      maxLength={NOTES_MAX}
                      rows={3}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Describe symptoms or what you'd like to discuss…"
                      className="app-input"
                    />
                    <p className="app-help tabular-nums">
                      {notes.length}/{NOTES_MAX}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-line">
                    <RecordPicker selectedIds={recordIds} onChange={setRecordIds} />
                  </div>

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={TYPE_LABELS[type]}
                    fee={chosenFee}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="app-action app-action-secondary w-full sm:w-auto sm:min-w-[120px]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep(4)}
                      className="app-action w-full sm:w-auto sm:min-w-[160px]"
                    >
                      Continue
                    </button>
                  </div>
                </>
              )}

              {currentStep === 4 && (
                <>
                  <div>
                    <h2
                      id="wizard-step-heading"
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="app-section-title focus:outline-none"
                    >
                      4. Review &amp; confirm
                    </h2>
                    <p className="text-sm text-muted mt-1">
                      Check your appointment details before confirming your serial.
                    </p>
                  </div>

                  <ReviewStep
                    doctor={doctor}
                    selectedDate={selectedDate}
                    selectedDay={selectedDay}
                    typeLabel={TYPE_LABELS[type]}
                    fee={chosenFee}
                    notes={notes}
                    recordCount={recordIds.length}
                    disabled={book.isPending}
                    onEditStep={goToStep}
                  />

                  {error && (
                    <div className="app-notice app-notice-danger" role="alert" aria-live="assertive">
                      <p className="font-semibold">Booking failed</p>
                      <p className="mt-1">{error}</p>
                    </div>
                  )}

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={TYPE_LABELS[type]}
                    fee={chosenFee}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      disabled={book.isPending}
                      className="app-action app-action-secondary w-full sm:w-auto sm:min-w-[120px]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={!canSubmit}
                      className="app-action w-full sm:w-auto sm:min-w-[200px]"
                    >
                      {book.isPending ? "Booking…" : "Confirm booking"}
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>

          <BookingSummarySidebar
            doctor={doctor}
            selectedDate={selectedDate}
            selectedDay={selectedDay}
            typeLabel={TYPE_LABELS[type]}
            fee={chosenFee}
            notes={notes}
            recordCount={recordIds.length}
          />
        </div>
      </div>
    </div>
  );
};

export default MakeAppointment;
