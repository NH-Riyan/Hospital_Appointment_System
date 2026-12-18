import { useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { HiArrowLeft, HiOutlineClock, HiOutlineCalendar } from "react-icons/hi";
import { MdVerified, MdOutlineWorkOutline } from "react-icons/md";
import { RiStethoscopeLine } from "react-icons/ri";
import { TbCurrencyTaka } from "react-icons/tb";
import { FaCheckCircle } from "react-icons/fa";
import { LoadingState } from "../../component/UI";
import { WEEKDAYS, apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import RecordPicker from "./RecordPicker";

const NOTES_MAX = 1000;
const TYPE_LABELS = { consultation: "Consultation", report_review: "Report review" };

// Exact Bangla copy for known server error codes. Unknown codes use the server's own message.
const BOOKING_ERRORS = {
  doctor_full: "এই দিনের সব সিরিয়াল শেষ",
  already_booked: "আপনি এই দিনে এই ডাক্তারের সিরিয়াল আগেই নিয়েছেন",
  closed_for_today: "আজকের চেম্বার সময় শেষ",
  outside_window: "শুধু সামনের ৭ দিনের মধ্যে বুক করা যায়",
  not_working_day: "ডাক্তার এই দিনে বসেন না",
};

const bookingErrorMessage = (err) => {
  const code = err?.response?.data?.error?.code;
  if (code && BOOKING_ERRORS[code]) return BOOKING_ERRORS[code];
  return apiErrorMessage(err, "Failed to book appointment. Please try again.");
};

const weekdayShort = (dateStr) => WEEKDAYS[new Date(`${dateStr}T00:00:00Z`).getUTCDay()].slice(0, 3);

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
  const inFlight = useRef(false);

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
  const selectedDay = availability.find((d) => d.date === selectedDate);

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
      <div className="booking-state-wrap" role="alert">
        <p className="booking-state-title">{notFound ? "Doctor not found" : "Doctor details couldn’t be loaded"}</p>
        <p className="booking-state-copy">
          {notFound ? "This doctor is no longer available for booking." : apiErrorMessage(loadError, "Check your connection and try again.")}
        </p>
        {!notFound && <button type="button" onClick={() => refetch()} className="booking-secondary-action">Try again</button>}
        <button type="button" onClick={() => navigate(-1)} className="booking-secondary-action">
          <HiArrowLeft aria-hidden="true" /> Go back
        </button>
        <BookingStyles />
      </div>
    );
  }

  const name = doctor.name ? `Dr. ${doctor.name}` : "Doctor";
  const initials = (doctor.name || "D").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const fees = { consultation: doctor.consultationFee, report_review: doctor.reportReviewFee };
  const chosenFee = fees[type];

  const result = book.data;
  if (result) {
    return (
      <div className="booking-state-wrap booking-success-wrap">
        <div className="booking-success-panel" role="status" aria-live="polite">
          <div className="booking-success-icon"><FaCheckCircle aria-hidden="true" /></div>
          <h2 className="text-2xl font-extrabold text-gray-800">Appointment booked</h2>
          <p className="text-gray-500 text-sm mt-2 mb-1">with <span className="font-semibold text-gray-700">{result.doctorName ? `Dr. ${result.doctorName}` : name}</span></p>
          <p className="booking-serial" aria-label={`Serial number ${result.serialNo}`}>#{result.serialNo}</p>
          <div className="mb-6 text-left bg-gray-50 rounded-xl p-4 space-y-2">
            {successRow("Date", formatDateLabel(result.date))}
            {successRow("Estimated time", result.estimatedTime)}
            {successRow("Type", TYPE_LABELS[result.type] || result.type)}
            {successRow("Fee", formatTaka(result.fee))}
          </div>
          <div className="booking-arrival-note">Please arrive a little before your estimated time.</div>
          <div className="flex gap-3">
            <Link to="/" className="booking-secondary-action">Home</Link>
            <Link to={`/appointment-details/${result.id}`} className="booking-primary-action is-ready">View appointment</Link>
          </div>
        </div>
        <BookingStyles />
      </div>
    );
  }

  const canSubmit = Boolean(selectedDate) && !book.isPending;

  return (
    <div className="booking-page">
      <div className="booking-doctor-heading">
        <div className="booking-doctor-summary">
          <div className="flex items-center gap-5">
            {doctor.photoUrl ? (
              <img src={doctor.photoUrl} alt={name} className="booking-doctor-photo" />
            ) : (
              <div className="booking-doctor-initials" aria-hidden="true">{initials}</div>
            )}
            <div className="booking-doctor-identity">
              <div className="flex items-center gap-2">
                <h1 className="booking-doctor-name">{name}</h1>
                <MdVerified className="booking-verified-icon" aria-label="Verified doctor" />
              </div>
              <div className="booking-doctor-specialty">
                <RiStethoscopeLine />
                <span className="font-medium text-sm">{doctor.specialty || "Specialty not listed"}</span>
              </div>
              <div className="booking-doctor-meta">
                {doctor.experienceYears != null && <span><MdOutlineWorkOutline /> {doctor.experienceYears} years exp</span>}
                {selectedDay?.startTime && <span><HiOutlineClock /> {selectedDay.startTime} – {selectedDay.endTime}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="booking-content">
        <div className="booking-form-panel">
          <div className="booking-form-body">
            <h2 className="booking-title">Book Your Appointment</h2>
            <p className="booking-intro">Pick a day, choose the visit type and attach any records the doctor should see.</p>

            <fieldset className="booking-section booking-date-section">
              <legend className="booking-section-title">
                <HiOutlineCalendar className="text-lg" />
                Select a date <span className="booking-section-hint">Next 7 days</span>
              </legend>
              {availability.length === 0 ? (
                <p className="booking-field-help">No availability information for this doctor.</p>
              ) : (
                <div className="booking-date-grid">
                  {availability.map((day) => {
                    const isSelected = day.open && day.date === selectedDate;
                    const note = !day.working ? "Off" : day.open ? `${day.remaining} left` : day.remaining === 0 ? "Full" : "Closed";
                    return (
                      <button
                        key={day.date}
                        type="button"
                        disabled={!day.open || book.isPending}
                        onClick={() => { setPickedDate(day.date); setNeedPick(false); setError(""); }}
                        aria-pressed={isSelected}
                        aria-label={`${formatDateLabel(day.date)}, ${note}`}
                        className={`booking-date-option ${!day.open ? "is-disabled" : isSelected ? "is-selected" : "is-open"}`}
                      >
                        <span className="booking-date-day">{weekdayShort(day.date).toUpperCase()}</span>
                        <span className="booking-date-number">{Number(day.date.slice(8, 10))}</span>
                        <span className="booking-date-month">{formatDateLabel(day.date).split(" ").slice(-1)[0]}</span>
                        <span className="text-[10px] mt-1 text-gray-400">{note}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {needPick && !selectedDate && availability.some((d) => d.open) && (
                <p className="booking-field-help" role="status">এই দিন আর খালি নেই — অন্য দিন বেছে নিন</p>
              )}
              {availability.length > 0 && !availability.some((d) => d.open) && (
                <p className="booking-field-help" role="status">This doctor has no open days in the next 7 days.</p>
              )}
            </fieldset>

            <fieldset className="booking-section booking-type-section">
              <legend className="booking-section-title">Appointment type</legend>
              <div className="booking-type-grid">
                {[
                  ["consultation", "General consultation", "Regular consultation with the doctor"],
                  ["report_review", "Report review", "Review existing medical reports"],
                ].map(([value, label, help]) => (
                  <label key={value} className={`booking-type-option ${type === value ? "is-selected" : ""}`}>
                    <div className="flex items-center gap-3 flex-1">
                      <input type="radio" name="appointmentType" value={value} checked={type === value}
                        onChange={(e) => setType(e.target.value)} className="booking-radio" />
                      <div>
                        <p className="booking-type-name">{label}</p>
                        <p className="booking-type-help">{help}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="booking-price-label">Fee</p>
                      <p className="booking-price">{formatTaka(fees[value])}</p>
                    </div>
                  </label>
                ))}
              </div>
            </fieldset>

            <RecordPicker selectedIds={recordIds} onChange={setRecordIds} />

            <div className="booking-field-grid booking-field-single">
              <div className="booking-field">
                <label htmlFor="appointment-note" className="booking-field-label">Additional note <span>Optional</span></label>
                <textarea id="appointment-note" value={notes} maxLength={NOTES_MAX} rows={4}
                  onChange={(e) => setNotes(e.target.value)} placeholder="Describe symptoms..."
                  className="booking-input booking-textarea" />
                <p className="booking-field-help">{notes.length}/{NOTES_MAX}</p>
              </div>
            </div>

            {selectedDate && (
              <div className="booking-summary" aria-live="polite">
                {summaryItem(<HiOutlineCalendar className="text-lg" />, "Date", formatDateLabel(selectedDate))}
                {selectedDay?.startTime && summaryItem(<HiOutlineClock className="text-lg" />, "Clinic hours", `${selectedDay.startTime} – ${selectedDay.endTime}`)}
                {summaryItem(<MdOutlineWorkOutline className="text-lg" />, "Type", TYPE_LABELS[type])}
                {summaryItem(<TbCurrencyTaka className="text-lg" />, "Fee", formatTaka(chosenFee))}
                <p className="booking-field-help booking-summary-note">Your serial number and estimated time are assigned when you confirm.</p>
              </div>
            )}

            {error && (
              <div className="booking-error" role="alert" aria-live="assertive">
                <div>
                  <p className="booking-error-title">Booking failed</p>
                  <p>{error}</p>
                </div>
              </div>
            )}

            <div className="booking-actions">
              <button type="button" onClick={() => navigate(-1)} disabled={book.isPending} className="booking-secondary-action">Cancel</button>
              <button type="button" onClick={handleSubmit} disabled={!canSubmit}
                className={`booking-primary-action ${canSubmit ? "is-ready" : "is-disabled"}`}>
                {book.isPending ? <span className="booking-submit-spinner" aria-hidden="true"></span> : selectedDate ? "Confirm Appointment" : needPick ? "Pick a date to continue" : "No open day to book"}
              </button>
            </div>
          </div>
        </div>
      </div>
      <BookingStyles />
    </div>
  );
};

const successRow = (label, value) => {
  return (
    <div key={label} className="flex justify-between">
      <span className="text-gray-600 text-xs font-semibold">{label}:</span>
      <span className="text-gray-800 font-bold">{value}</span>
    </div>
  );
};

const summaryItem = (icon, label, value) => {
  return (
    <div key={label} className="booking-summary-item">
      <div className="booking-summary-icon">{icon}</div>
      <div>
        <p className="booking-summary-label">{label}</p>
        <p className="booking-summary-value">{value}</p>
      </div>
    </div>
  );
};

function BookingStyles() {
  return <style>{`
    .booking-page{min-height:100vh;background:#f3f6f7;color:#18303b;padding-bottom:40px}
    .booking-doctor-heading{background:#fff;border-bottom:1px solid #d9e2e5}
    .booking-doctor-summary{width:min(100% - 48px,1060px);margin:auto;padding:24px 0}
    .booking-doctor-summary>div{display:flex;align-items:center;gap:18px!important}
    .booking-doctor-photo,.booking-doctor-initials{width:82px;height:90px;flex:none;object-fit:cover;border:1px solid #d9e2e5;border-radius:6px;background:#edf2f3}
    .booking-doctor-initials{display:grid;place-items:center;color:#163d4b;font-size:1.35rem;font-weight:700}
    .booking-doctor-identity{color:#18303b!important}.booking-doctor-name{margin:0;color:#18303b;font-size:1.55rem;line-height:1.3;font-weight:700;letter-spacing:-.025em}
    .booking-verified-icon{color:#147d78;font-size:19px}.booking-doctor-specialty{display:flex;align-items:center;gap:7px;margin-top:5px;color:#14736f}.booking-doctor-specialty svg{font-size:16px}
    .booking-doctor-meta{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:12px;color:#5d7079;font-size:.78rem}.booking-doctor-meta span{display:flex;align-items:center;gap:6px}.booking-doctor-meta svg{color:#68828a}
    .booking-content{width:min(100% - 48px,1060px);margin:22px auto 0}.booking-form-panel{max-width:850px;margin:0 auto;background:#fff;border:1px solid #d9e2e5;border-radius:8px;box-shadow:0 2px 7px #173b4a08}.booking-form-body{padding:26px 30px 28px}
    .booking-title{margin:0;color:#18303b;font-size:1.4rem;line-height:1.35;font-weight:700;letter-spacing:-.02em}.booking-intro{margin:6px 0 24px;color:#5d7079;font-size:.87rem;line-height:1.55}
    .booking-section{min-width:0;margin:0 0 24px;padding:0;border:0}.booking-section-title{display:flex;align-items:center;gap:8px;margin:0 0 12px;padding:0;color:#27434d;font-size:.92rem;font-weight:650}.booking-section-title>svg{color:#147d78}.booking-section-hint{margin-left:2px;color:#74848a;font-size:.76rem;font-weight:400}
    .booking-date-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}.booking-date-option{min-width:0;min-height:89px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:8px 4px;border:1px solid #d9e2e5;border-radius:5px;background:#fff;color:#405962;cursor:pointer;transition:border-color .15s,background-color .15s}.booking-date-option:hover:not(:disabled){border-color:#7aa9a9;background:#f5f9f9}.booking-date-option.is-selected{border:2px solid #147d78;background:#e9f4f2;color:#145c59}.booking-date-option.is-disabled{background:#f5f7f7;color:#94a1a5;cursor:not-allowed}.booking-date-day{font-size:.69rem;font-weight:650;color:#71848b}.booking-date-number{font-size:1.3rem;line-height:1.2;font-weight:700}.booking-date-month{font-size:.7rem;color:#71848b}.booking-date-option>span:last-child{font-size:.65rem}
    .booking-time-slot{display:flex;align-items:center;gap:11px;padding:13px 15px;border:1px solid #d9e2e5;border-radius:5px;background:#f7f9f9;color:#234550;font-size:.88rem;font-weight:600}.booking-time-slot svg{color:#147d78;font-size:18px}
    .booking-queue{display:flex;align-items:center;gap:12px;padding:13px 15px;border:1px solid #cbdcda;border-radius:5px;background:#f1f7f6}.booking-queue.is-busy{border-color:#ead9b7;background:#fff9ee}.booking-queue-count{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:5px;background:#dcecea;color:#176e69;font-size:1.05rem;font-weight:700}.booking-queue.is-busy .booking-queue-count{background:#f7e9cb;color:#80541d}.booking-queue-copy{display:grid;gap:4px;color:#25434c;font-size:.83rem}.booking-queue-copy span{color:#63777e;font-size:.76rem}
    .booking-error{margin:0 0 20px;padding:12px 14px;border:1px solid #e9caca;border-left:4px solid #a33d3d;border-radius:5px;background:#fcf3f3;color:#813737}.booking-error-title{margin:0;font-weight:650;font-size:.86rem}.booking-error p:last-child{margin:4px 0 0;font-size:.82rem;line-height:1.5}
    .booking-field-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:0 0 25px}.booking-field{min-width:0}.booking-field-label{display:flex;align-items:center;gap:7px;margin-bottom:8px;color:#27434d;font-size:.84rem;font-weight:650}.booking-field-label span{color:#77888e;font-size:.75rem;font-weight:400}.booking-field-label svg{color:#147d78}.booking-input{display:block;width:100%;min-height:43px;padding:10px 12px;border:1px solid #cbd7da;border-radius:5px;background:#fff;color:#18303b;font-size:.86rem;line-height:1.5}.booking-input::placeholder{color:#8a999e}.booking-input:focus{border-color:#147d78;outline:3px solid #147d7826;outline-offset:1px}.booking-textarea{min-height:98px;resize:vertical}.booking-field-help{margin:6px 0 0;color:#718188;font-size:.74rem;line-height:1.45}
    .booking-type-section{margin-bottom:21px}.booking-type-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.booking-type-option{min-width:0;display:flex;align-items:center;gap:11px;padding:14px;border:1px solid #d3dfe1;border-radius:5px;background:#fff;color:#263f49;cursor:pointer;transition:border-color .15s,background-color .15s}.booking-type-option:hover{border-color:#8bb2b2;background:#f8fbfb}.booking-type-option.is-selected{border-color:#147d78;background:#eef7f5;box-shadow:inset 0 0 0 1px #147d7830}.booking-type-option>div:first-of-type{display:flex;align-items:center;gap:11px;flex:1;min-width:0}.booking-radio{width:17px;height:17px;accent-color:#147d78;flex:none}.booking-type-name{margin:0;color:#18303b;font-size:.88rem;font-weight:650}.booking-type-help{margin:4px 0 0;color:#62767e;font-size:.74rem;line-height:1.4}.booking-price-label{margin:0;color:#708087;font-size:.69rem}.booking-price{display:flex;align-items:center;justify-content:flex-end;margin:3px 0 0;color:#18303b;font-size:.95rem;font-weight:700}
    .booking-summary{display:flex;flex-wrap:wrap;gap:15px 24px;margin:0 0 20px;padding:13px 14px;border:1px solid #dbe5e6;border-radius:5px;background:#f7f9f9}.booking-summary-item{display:flex;align-items:center;gap:9px}.booking-summary-icon{width:31px;height:31px;display:grid;place-items:center;border-radius:4px;background:#e6f1f0;color:#147d78}.booking-summary-label{margin:0;color:#718188;font-size:.68rem}.booking-summary-value{margin:3px 0 0;color:#243e48;font-size:.8rem;font-weight:650}
    .booking-actions{display:flex;justify-content:flex-end;gap:9px;padding-top:16px;border-top:1px solid #e4eaec}.booking-secondary-action,.booking-primary-action{min-height:43px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:9px 16px;border:1px solid #bdcdd1;border-radius:5px;background:#fff;color:#294b56;font-size:.84rem;font-weight:650;text-decoration:none;cursor:pointer}.booking-secondary-action:hover{background:#f2f7f7}.booking-primary-action{min-width:220px;border-color:#147d78;background:#147d78;color:#fff}.booking-primary-action.is-ready:hover{border-color:#0d6864;background:#0d6864}.booking-primary-action.is-disabled{border-color:#d7dfe1;background:#eef1f2;color:#78868b;cursor:not-allowed}
    .booking-submit-spinner{width:18px;height:18px;border:2px solid #ffffff70;border-top-color:#fff;border-radius:50%;animation:booking-spin .8s linear infinite}@keyframes booking-spin{to{transform:rotate(360deg)}}
    .booking-state-wrap{min-height:60vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;background:#f3f6f7;color:#5d7079;text-align:center}.booking-state-title{margin:0;color:#18303b;font-size:1.2rem;font-weight:700}.booking-state-copy{margin:0 0 6px;font-size:.88rem}.booking-success-wrap{min-height:75vh}.booking-success-panel{width:min(100%,460px);padding:28px;background:#fff;border:1px solid #d9e2e5;border-radius:8px;box-shadow:0 3px 12px #173b4a0c;text-align:center}.booking-success-icon{width:52px;height:52px;display:grid;place-items:center;margin:0 auto 15px;border:1px solid #b9ddd1;border-radius:50%;background:#e8f4ed;color:#28714b;font-size:25px}.booking-arrival-note{margin:0 0 18px;padding:12px;border:1px solid #cbdcda;border-radius:5px;background:#f1f7f6;color:#24524f;font-size:.82rem;font-weight:600}.booking-success-panel>div:last-child{display:flex;gap:9px}.booking-success-panel .booking-primary-action,.booking-success-panel .booking-secondary-action{flex:1;min-width:0}
    @media(max-width:640px){.booking-doctor-summary,.booking-content{width:calc(100% - 28px)}.booking-doctor-summary{padding:18px 0}.booking-doctor-summary>div{align-items:flex-start}.booking-doctor-photo,.booking-doctor-initials{width:64px;height:72px}.booking-doctor-name{font-size:1.25rem}.booking-doctor-meta{gap:7px 12px}.booking-form-body{padding:20px 17px}.booking-date-grid{gap:5px}.booking-date-option{min-height:78px;padding:6px 2px}.booking-date-number{font-size:1.12rem}.booking-field-grid,.booking-type-grid{grid-template-columns:1fr;gap:13px}.booking-queue{align-items:flex-start}.booking-actions{display:grid;grid-template-columns:1fr}.booking-primary-action{min-width:0;grid-row:1}.booking-secondary-action{grid-row:2}.booking-summary{gap:13px 18px}.booking-success-panel{padding:22px 17px}}
    @media(prefers-reduced-motion:reduce){.booking-date-option,.booking-type-option{transition:none}.booking-submit-spinner{animation:none;border-color:#ffffff70}}
  .booking-serial{margin:10px 0 16px;color:#147d78;font-size:2.4rem;font-weight:800;line-height:1}.booking-field-single{grid-template-columns:1fr}.booking-summary-note{flex-basis:100%;margin:0}.booking-success-panel a{text-decoration:none}
  `}</style>;
}

export default MakeAppointment;
