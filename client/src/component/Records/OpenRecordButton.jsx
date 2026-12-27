import { useState } from "react";
import Swal from "../../utils/swal";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { openRecordFile } from "../../utils/records";

// Fetches a short-lived signed URL when clicked, then opens it.
const OpenRecordButton = ({ recordId, className = "app-action app-action-secondary", children = "View" }) => {
  const axiosSecure = useAxiosSecure();
  const [busy, setBusy] = useState(false);

  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await openRecordFile(axiosSecure, recordId);
    } catch (err) {
      const text =
        err?.response?.data?.error?.message
          ? apiErrorMessage(err)
          : !err?.isAxiosError && err?.message
            ? err.message
            : apiErrorMessage(err, "The file could not be opened.");
      Swal.fire({ icon: "error", title: "Could not open file", text, confirmButtonColor: "#147d78" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={className} onClick={open} disabled={busy} aria-busy={busy}>
      {busy ? "Opening…" : children}
    </button>
  );
};

export default OpenRecordButton;
