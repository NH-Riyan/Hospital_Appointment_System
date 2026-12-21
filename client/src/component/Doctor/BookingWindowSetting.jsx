import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";

const DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

const normalizeDays = (value) =>
  Number.isInteger(value) && value >= 1 && value <= 7 ? value : 7;

const BookingWindowSetting = ({
  bookingDays = 7,
  id = "section-booking-window",
}) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const currentDays = normalizeDays(bookingDays);

  const [selectedDays, setSelectedDays] = useState(currentDays);
  const [saveError, setSaveError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    setSelectedDays(currentDays);
  }, [currentDays]);

  const saveMutation = useMutation({
    mutationFn: async (days) =>
      (await axiosSecure.put("/doctor/me/booking-days", { days })).data,
    onSuccess: (res) => {
      const nextDays = normalizeDays(res?.bookingDays ?? selectedDays);
      setSelectedDays(nextDays);
      setSaveError("");
      setSavedMsg("Advance booking saved.");
      queryClient.setQueryData(["doctorProfile"], (old) =>
        old ? { ...old, bookingDays: nextDays } : old,
      );
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
    },
    onError: (err) => {
      setSavedMsg("");
      setSaveError(apiErrorMessage(err, "Could not save advance booking."));
    },
  });

  const isUnchanged = selectedDays === currentDays;
  const isLowering = selectedDays < currentDays;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isUnchanged || saveMutation.isPending) return;
    setSavedMsg("");
    setSaveError("");
    saveMutation.mutate(selectedDays);
  };

  return (
    <section id={id} className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24">
      <div>
        <h2 className="app-section-title">Advance booking</h2>
        <p className="text-sm text-muted mt-0.5">
          How many days ahead patients can book, today included.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 border-t border-line pt-4"
        noValidate
      >
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <div className="app-field sm:max-w-[260px] w-full">
            <label htmlFor="booking-window-days" className="app-label">
              Booking window
            </label>
            <select
              id="booking-window-days"
              className="app-input app-select tabular-nums"
              value={selectedDays}
              disabled={saveMutation.isPending}
              onChange={(e) => {
                setSelectedDays(Number(e.target.value));
                setSaveError("");
                setSavedMsg("");
              }}
            >
              {DAY_OPTIONS.map((days) => (
                <option key={days} value={days}>
                  {days === 1 ? "Today only" : `${days} days`}
                </option>
              ))}
            </select>
            {isLowering && (
              <p className="app-help">
                Patients already booked further ahead keep their visits.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isUnchanged || saveMutation.isPending}
            className="app-action sm:mt-[26px]"
          >
            {saveMutation.isPending ? "Saving…" : "Save"}
          </button>
        </div>

        {saveError && (
          <div role="alert" className="app-notice app-notice-danger">
            {saveError}
          </div>
        )}
        {savedMsg && (
          <div role="status" className="app-notice app-notice-success">
            {savedMsg}
          </div>
        )}
      </form>
    </section>
  );
};

export default BookingWindowSetting;
