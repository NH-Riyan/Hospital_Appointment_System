import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { HiOutlineArrowLeft, HiOutlineCalendar } from "react-icons/hi2";
import { FaCheckCircle } from "react-icons/fa";
import { ErrorState, LoadingState, PageHeader } from "../../component/UI";
import AvailabilityStrip from "../../component/Doctor/AvailabilityStrip";
import useFamily from "../../component/Family/useFamily";
import PatientPicker from "../../component/Family/PatientPicker";
import WaitlistDayPanel from "../../component/Waitlist/WaitlistDayPanel";
import { WAITLIST_QUERY_KEY, useMyWaitlist } from "../../component/Waitlist/useWaitlist";
import { apiErrorMessage, dhakaNowTime, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";
import RecordPicker from "./RecordPicker";
import WizardStepper from "./WizardStepper";
import { BookingSummarySidebar, MobileBookingBar, formatFee } from "./BookingSummary";
import ReviewStep from "./ReviewStep";
import useT from "../../i18n/useT";
import { formatSerial } from "../../utils/serial";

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
  doctor_under_review: "ডাক্তারের প্রোফাইলের পরিবর্তন অনুমোদনের অপেক্ষায়, তাই এখন বুকিং বন্ধ",
  fee_not_set: "এই ধরনের ভিজিটের ফি ডাক্তার এখনো ঠিক করেননি",
  report_review_not_eligible:
    "রিপোর্ট দেখানোর কম ফি শুধু এই ডাক্তারের সাথে গত ১৪ দিনের মধ্যে শেষ হওয়া consultation-এর পরে পাওয়া যায়",
};

const bookingErrorMessage = (err, t) => {
  const code = err?.response?.data?.error?.code;
  if (code && BOOKING_ERRORS[code]) return BOOKING_ERRORS[code];
  return apiErrorMessage(err, t("Failed to book appointment. Please try again."));
};

const MakeAppointment = () => {
  const { t } = useT();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDate = searchParams.get("date") || "";
  const requestedPatientId = searchParams.get("patient") || "";
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  const [pickedDate, setPickedDate] = useState("");
  const [waitDate, setWaitDate] = useState("");
  const [chosenType, setType] = useState("consultation");
  const [recordIds, setRecordIds] = useState([]);
  const [patientId, setPatientId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [needPick, setNeedPick] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);

  const { family, self, members } = useFamily();
  const { entries: waitlistEntries } = useMyWaitlist();
  const hasMembers = members.length > 0;
  const activePatientId = patientId || self?.id || "";
  const isForMember = Boolean(self && activePatientId && activePatientId !== self.id);
  const activePatient = family.find((p) => p.id === activePatientId) || self || null;
  const memberPatientName = isForMember ? activePatient?.fullName : undefined;
  const reviewPatientId = isForMember ? activePatientId : undefined;

  const appliedRequestedPatient = useRef(false);
  useEffect(() => {
    if (appliedRequestedPatient.current || !requestedPatientId || family.length === 0) return;
    appliedRequestedPatient.current = true;
    if (family.some((p) => p.id === requestedPatientId)) {
      setPatientId(requestedPatientId);
    }
  }, [requestedPatientId, family]);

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

  // The lower-fee report review is open only within 14 days of a finished consultation with this doctor.
  const { data: reviewBasis } = useQuery({
    queryKey: ["reportReviewBasis", id, reviewPatientId ?? null],
    queryFn: async () => {
      const params = { doctorId: id };
      if (reviewPatientId) params.patientId = reviewPatientId;
      return (await axiosSecure.get("/appointments/report-review-basis", { params })).data;
    },
    enabled: Boolean(doctor),
    staleTime: 1000 * 60,
  });

  const heldForDoctorPatient = useMemo(
    () =>
      waitlistEntries.filter(
        (e) =>
          e.status === "offered" &&
          e.doctor?.id === id &&
          (activePatientId ? e.patient?.id === activePatientId : e.patient?.relation === "self"),
      ),
    [waitlistEntries, id, activePatientId],
  );
  const heldDates = useMemo(
    () => new Set(heldForDoctorPatient.map((e) => e.date)),
    [heldForDoctorPatient],
  );

  const availability = doctor?.availability || [];
  const isBookableDay = (d) => Boolean((d.open || heldDates.has(d.date)) && !d.onLeave);
  const firstOpen = availability.find(isBookableDay)?.date || "";
  const requestedOpen = availability.find((d) => d.date === requestedDate && isBookableDay(d))?.date || "";
  const pickedOpen = availability.find((d) => d.date === pickedDate && isBookableDay(d))?.date || "";
  const selectedDate = needPick ? pickedOpen : pickedOpen || requestedOpen || firstOpen;
  const selectedDay = availability.find((d) => d.date === selectedDate) || null;
  const activeWaitDate =
    waitDate &&
    !heldDates.has(waitDate) &&
    availability.some((d) => d.date === waitDate && d.full && !d.onLeave)
      ? waitDate
      : "";
  const activeHeldEntry = !activeWaitDate
    ? heldForDoctorPatient.find((e) => e.date === selectedDate) || null
    : null;
  const heldUntilTime = activeHeldEntry?.offerExpiresAt
    ? formatTime12(dhakaNowTime(new Date(activeHeldEntry.offerExpiresAt)))
    : "";
  const heldForFirst = isForMember
    ? (activePatient?.fullName || "").trim().split(/\s+/)[0] || ""
    : "";
  const reviewUntil = reviewBasis?.validUntil || "";
  const reviewOpen = Boolean(reviewUntil && selectedDate && selectedDate <= reviewUntil);
  // A report review picked earlier falls back to a consultation if the chosen date no longer allows it.
  const type = chosenType === "report_review" && !reviewOpen ? "consultation" : chosenType;
  const reviewHelp = !reviewBasis?.visit
    ? t("Only for results of a consultation with this doctor in the last 14 days. Book a consultation first.")
    : reviewOpen
      ? t("For results from your consultation on {visitDate}. Open until {untilDate}.", {
          visitDate: formatDateLabel(reviewBasis.visit.date),
          untilDate: formatDateLabel(reviewUntil),
        })
      : t("Your consultation on {visitDate} allows a report review until {untilDate}. Pick a date by then.", {
          visitDate: formatDateLabel(reviewBasis.visit.date),
          untilDate: formatDateLabel(reviewUntil),
        });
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
      queryClient.invalidateQueries({ queryKey: WAITLIST_QUERY_KEY });
    },
    onError: async (err, payload) => {
      setError(bookingErrorMessage(err, t));
      const code = err?.response?.data?.error?.code;
      if (code === "report_review_not_eligible") {
        queryClient.invalidateQueries({ queryKey: ["reportReviewBasis", id] });
        setType("consultation");
        setCurrentStep(2);
        return;
      }
      // Day state changed under us: refresh availability so the strip is accurate.
      if (code && BOOKING_ERRORS[code]) {
        await Promise.all([
          queryClient.refetchQueries({ queryKey: ["doctor", id] }),
          queryClient.refetchQueries({ queryKey: WAITLIST_QUERY_KEY }),
        ]);
        const fresh = queryClient.getQueryData(["doctor", id]);
        const freshWaitlist = queryClient.getQueryData(WAITLIST_QUERY_KEY);
        const freshHeld = new Set(
          (Array.isArray(freshWaitlist) ? freshWaitlist : [])
            .filter(
              (e) =>
                e.status === "offered" &&
                e.doctor?.id === id &&
                (activePatientId ? e.patient?.id === activePatientId : e.patient?.relation === "self"),
            )
            .map((e) => e.date),
        );
        const stillOpen = fresh?.availability?.some(
          (d) => d.date === payload.date && (d.open || freshHeld.has(d.date)) && !d.onLeave,
        );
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

  const handlePatientChange = (nextId) => {
    if (nextId === activePatientId) return;
    setPatientId(nextId);
    setRecordIds([]);
    setType("consultation");
    setError("");
    setWaitDate("");
  };

  const handleSubmit = () => {
    if (!selectedDate || book.isPending || inFlight.current) return;
    inFlight.current = true;
    setError("");
    const payload = { doctorId: id, date: selectedDate, type };
    if (isForMember) payload.patientId = activePatientId;
    if (notes.trim()) payload.notes = notes.trim();
    if (recordIds.length) payload.recordIds = recordIds;
    book.mutate(payload);
  };

  if (isLoading) return <LoadingState label={t("Loading doctor and available dates")} />;

  if (isError || !doctor) {
    const notFound = loadError?.response?.status === 404;
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content max-w-2xl space-y-4">
          <ErrorState
            title={notFound ? t("Doctor not found") : t("Doctor details couldn’t be loaded")}
            description={
              notFound
                ? t("This doctor is no longer available for booking.")
                : apiErrorMessage(loadError, t("Check your connection and try again."))
            }
            onRetry={notFound ? undefined : refetch}
          />
          <div>
            <button type="button" onClick={() => navigate(-1)} className="app-action app-action-secondary">
              <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
              {t("Go back")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const name = doctorDisplayName(doctor.name);
  const fees = { consultation: doctor.consultationFee, report_review: doctor.reportReviewFee };
  const chosenFee = fees[type];
  const typeLabel = t(TYPE_LABELS[type]);

  const result = book.data;
  if (result) {
    const resultDoctorName = result.doctorName ? doctorDisplayName(result.doctorName) : name;
    const resultForName = isForMember ? result.patient?.fullName || activePatient?.fullName : "";
    const [withBefore, withAfter] = t("with {name}", { name: "\0" }).split("\0");
    const [forBefore, forAfter] = resultForName
      ? t("For {name}", { name: "\0" }).split("\0")
      : ["", ""];
    return (
      <div className="bg-canvas min-h-screen flex items-center justify-center px-4 py-10">
        <div className="app-surface w-full max-w-md p-6 sm:p-8 text-center space-y-5" role="status" aria-live="polite">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#e6f4ec] border border-[#bfe0cd] text-[#1b5e3f] grid place-items-center">
            <FaCheckCircle className="w-7 h-7" aria-hidden="true" />
          </div>

          <div>
            <h1 className="app-heading text-2xl">{t("Appointment booked")}</h1>
            <p className="text-[15px] text-muted mt-1.5">
              {withBefore}
              <span className="font-semibold text-ink">{resultDoctorName}</span>
              {withAfter}
            </p>
            {resultForName && (
              <p className="text-sm font-medium text-muted mt-1">
                {forBefore}
                <span className="font-semibold text-ink">{resultForName}</span>
                {forAfter}
              </p>
            )}
          </div>

          <div className="app-panel-soft py-4 px-4">
            <p className="text-[13px] font-semibold text-navy">{t("Assigned serial")}</p>
            <p className="font-display text-4xl font-bold text-brand tabular-nums mt-1" aria-label={t("Serial number {serial}", { serial: result.serialNo })}>
              {formatSerial(result.serialNo)}
            </p>
          </div>

          <dl className="divide-y divide-line border border-line rounded-[12px] bg-canvas/60 px-4 text-sm text-left">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">{t("Date")}</dt>
              <dd className="font-semibold text-ink">{formatDateLabel(result.date)}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">{t("Estimated time")}</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {result.estimatedTime ? `~${formatTime12(result.estimatedTime) || result.estimatedTime}` : t("Time depends on queue")}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">{t("Type")}</dt>
              <dd className="font-semibold text-ink">{TYPE_LABELS[result.type] ? t(TYPE_LABELS[result.type]) : result.type}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-muted">{t("Fee")}</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {result.fee == null || result.fee === "" ? t("Not listed") : formatTaka(result.fee)}
              </dd>
            </div>
          </dl>

          <p className="app-notice text-[13px] font-medium">
            {t("Please arrive a little before your estimated time.")}
          </p>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <Link to={`/appointment-details/${result.id}`} className="app-action flex-1">
              {t("View appointment")}
            </Link>
            <Link to="/appointments" className="app-action app-action-secondary flex-1">
              {t("My appointments")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const canSubmit = Boolean(selectedDate) && !book.isPending;
  const heldNotice = heldForFirst
    ? heldUntilTime
      ? t("This serial is held for {name} until {time}. Book it before then or it goes to the next person.", {
          name: heldForFirst,
          time: heldUntilTime,
        })
      : t("This serial is held for {name}. Book it before then or it goes to the next person.", {
          name: heldForFirst,
        })
    : heldUntilTime
      ? t("This serial is held for you until {time}. Book it before then or it goes to the next person.", {
          time: heldUntilTime,
        })
      : t("This serial is held for you. Book it before then or it goes to the next person.");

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
            {t("Back")}
          </button>
        </div>

        <PageHeader
          title={t("Book appointment")}
          description={
            doctor.specialty
              ? t("Booking with {name} · {specialty}.", { name, specialty: doctor.specialty })
              : t("Booking with {name}.", { name })
          }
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
                      {t("1. Pick a date")}
                    </h2>
                    {availability.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted">
                        <HiOutlineCalendar className="w-4 h-4 text-brand" aria-hidden="true" />
                        {availability.length === 1 ? t("Today") : t("Next {n} days", { n: availability.length })}
                      </span>
                    )}
                  </div>

                  {hasMembers && (
                    <PatientPicker
                      family={family}
                      value={activePatientId}
                      onChange={handlePatientChange}
                    />
                  )}

                  {doctor?.underReview && (
                    <p className="app-notice app-notice-warning" role="status">
                      {t("This doctor is updating their profile. Booking opens again once the hospital approves the changes.")}
                    </p>
                  )}

                  {requestedNotOpenYet && (
                    <p className="app-notice app-notice-warning" role="status">
                      {t("Booking for {date} hasn't opened yet.", { date: requestedLabel })}
                    </p>
                  )}

                  <div className="booking-date-strip">
                    <AvailabilityStrip
                      availability={availability}
                      selectedDate={activeWaitDate || selectedDate}
                      heldDates={heldDates}
                      disabled={book.isPending}
                      onSelect={(date) => {
                        setWaitDate("");
                        setPickedDate(date);
                        setNeedPick(false);
                        setError("");
                      }}
                      onSelectFull={(date) => {
                        setWaitDate(date);
                        setError("");
                      }}
                    />
                  </div>

                  {activeWaitDate && (
                    <WaitlistDayPanel
                      doctorId={id}
                      doctorName={name}
                      date={activeWaitDate}
                      patientId={activePatientId}
                      patientName={activePatient?.fullName}
                      isForMember={isForMember}
                      entries={waitlistEntries}
                    />
                  )}

                  {needPick && !selectedDate && !activeWaitDate && availability.some(isBookableDay) && (
                    <p className="app-notice app-notice-warning" role="status">
                      এই দিন আর খালি নেই — অন্য দিন বেছে নিন
                    </p>
                  )}

                  {error && (
                    <div className="app-notice app-notice-danger" role="alert" aria-live="assertive">
                      <p className="font-semibold">{t("Booking failed")}</p>
                      <p className="mt-1">{error}</p>
                    </div>
                  )}

                  {activeHeldEntry && (
                    <p className="app-notice" role="status">
                      {heldNotice}
                    </p>
                  )}

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={activeWaitDate ? "" : selectedDate}
                    typeLabel={typeLabel}
                    fee={chosenFee}
                    patientName={memberPatientName}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
                    <button
                      type="button"
                      disabled={!selectedDate || Boolean(activeWaitDate)}
                      onClick={() => goToStep(2)}
                      className="app-action w-full sm:w-auto sm:min-w-[160px]"
                    >
                      {t("Continue")}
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
                      {t("2. Appointment type")}
                    </h2>
                    <p className="text-sm text-muted mt-1">
                      {t("Choose whether this is a new consultation or a report follow-up.")}
                    </p>
                  </div>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                    role="radiogroup"
                    aria-labelledby="wizard-step-heading"
                  >
                    {[
                      ["consultation", t("Consultation"), t("Regular consultation with the doctor"), true],
                      ["report_review", t("Report review"), reviewHelp, reviewOpen],
                    ].map(([value, label, help, allowed]) => {
                      const active = type === value;
                      return (
                        <label
                          key={value}
                          className={`min-h-[96px] flex items-center justify-between gap-3 p-4 sm:p-5 rounded-[12px] border transition-[background-color,border-color,transform] duration-150 ease-out ${
                            !allowed
                              ? "border-dashed border-line bg-canvas cursor-not-allowed"
                              : active
                                ? "border-brand bg-[rgb(20_125_120/0.08)] ring-1 ring-brand cursor-pointer active:scale-[0.99]"
                                : "border-line bg-white hover:bg-canvas cursor-pointer active:scale-[0.99]"
                          }`}
                        >
                          <span className="flex items-start gap-3 min-w-0">
                            <input
                              type="radio"
                              name="appointmentType"
                              value={value}
                              checked={active}
                              disabled={!allowed}
                              onChange={(e) => setType(e.target.value)}
                              className="app-radio mt-0.5"
                            />
                            <span className="min-w-0">
                              <span className={`block text-[15px] font-semibold ${allowed ? "text-ink" : "text-muted"}`}>
                                {label}
                              </span>
                              <span className="block text-[13px] text-muted mt-0.5">{help}</span>
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span className="block text-[12px] text-muted">{t("Fee")}</span>
                            <span className="block text-base font-bold text-ink tabular-nums">
                              {fees[value] == null || fees[value] === "" ? t("Not listed") : formatFee(fees[value])}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={typeLabel}
                    fee={chosenFee}
                    patientName={memberPatientName}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="app-action app-action-secondary w-full sm:w-auto sm:min-w-[120px]"
                    >
                      {t("Back")}
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="app-action w-full sm:w-auto sm:min-w-[160px]"
                    >
                      {t("Continue")}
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
                      {t("3. Notes & records")}
                    </h2>
                    <p className="text-sm text-muted mt-1">
                      {t("Optional details or lab reports to share with the doctor before your visit.")}
                    </p>
                  </div>

                  <div className="app-field">
                    <label htmlFor="appointment-note" className="app-label">
                      {t("Additional note")} <span className="font-normal text-muted ml-1">{t("Optional")}</span>
                    </label>
                    <textarea
                      id="appointment-note"
                      value={notes}
                      maxLength={NOTES_MAX}
                      rows={3}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t("Describe symptoms or what you'd like to discuss…")}
                      className="app-input"
                    />
                    <p className="app-help tabular-nums">
                      {notes.length}/{NOTES_MAX}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-line">
                    <RecordPicker
                      selectedIds={recordIds}
                      onChange={setRecordIds}
                      patientId={hasMembers ? activePatientId : undefined}
                    />
                  </div>

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={typeLabel}
                    fee={chosenFee}
                    patientName={memberPatientName}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="app-action app-action-secondary w-full sm:w-auto sm:min-w-[120px]"
                    >
                      {t("Back")}
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep(4)}
                      className="app-action w-full sm:w-auto sm:min-w-[160px]"
                    >
                      {t("Continue")}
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
                      {t("4. Review & confirm")}
                    </h2>
                    <p className="text-sm text-muted mt-1">
                      {t("Check your appointment details before confirming your serial.")}
                    </p>
                  </div>

                  <ReviewStep
                    doctor={doctor}
                    selectedDate={selectedDate}
                    selectedDay={selectedDay}
                    typeLabel={typeLabel}
                    fee={chosenFee}
                    notes={notes}
                    recordCount={recordIds.length}
                    patientName={memberPatientName}
                    disabled={book.isPending}
                    onEditStep={goToStep}
                  />

                  {error && (
                    <div className="app-notice app-notice-danger" role="alert" aria-live="assertive">
                      <p className="font-semibold">{t("Booking failed")}</p>
                      <p className="mt-1">{error}</p>
                    </div>
                  )}

                  <MobileBookingBar
                    doctorName={name}
                    selectedDate={selectedDate}
                    typeLabel={typeLabel}
                    fee={chosenFee}
                    patientName={memberPatientName}
                  />

                  <div className="pt-2 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      disabled={book.isPending}
                      className="app-action app-action-secondary w-full sm:w-auto sm:min-w-[120px]"
                    >
                      {t("Back")}
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={!canSubmit}
                      className="app-action w-full sm:w-auto sm:min-w-[200px]"
                    >
                      {book.isPending ? t("Booking…") : t("Confirm booking")}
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
            typeLabel={typeLabel}
            fee={chosenFee}
            notes={notes}
            recordCount={recordIds.length}
            patientName={memberPatientName}
          />
        </div>
      </div>
    </div>
  );
};

export default MakeAppointment;
