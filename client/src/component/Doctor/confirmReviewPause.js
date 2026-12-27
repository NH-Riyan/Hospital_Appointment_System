import Swal from "../../utils/swal";

/**
 * An approved doctor's changes wait for admin review, and booking pauses meanwhile.
 * Ask before the first change goes in; once something already waits, booking is
 * paused anyway, so there is nothing new to warn about.
 */
export default async function confirmReviewPause({ needsReview, alreadyWaiting }) {
  if (!needsReview || alreadyWaiting) return true;
  const result = await Swal.fire({
    title: "Send for admin review?",
    text: "Patients will still see your profile but can't book you until an admin approves this change. Visits already booked stay as they are.",
    icon: "question",
    showCancelButton: true,
    confirmButtonColor: "#147d78",
    cancelButtonColor: "#52686d",
    confirmButtonText: "Send for review",
    cancelButtonText: "Not now",
  });
  return result.isConfirmed;
}
