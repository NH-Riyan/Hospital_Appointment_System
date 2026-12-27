import { useContext, useEffect, useState } from "react";
import axios from "axios";
import { useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { apiErrorMessage } from "../../utils/dhakaDate";

import useT from "../../i18n/useT";
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const getInitials = (name) => {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

const ProfilePhotoEditor = ({ embedded = false }) => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { updateUserProfile } = useContext(AuthContext);
  const { me } = useMe();

  const [busyAction, setBusyAction] = useState(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [apiError, setApiError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    setPhotoFailed(false);
  }, [me?.photoUrl]);

  const isBusy = busyAction !== null;
  const displayName = me?.name || "";
  const hasPhoto = Boolean(me?.photoUrl);
  const showPhoto = hasPhoto && !photoFailed;

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || isBusy) return;

    setValidationError("");
    setApiError("");
    setSuccessMsg("");

    if (!ALLOWED_TYPES.has(file.type)) {
      setValidationError(t("Please choose a JPG, PNG, or WebP image."));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setValidationError(t("Photo must be 2 MB or smaller."));
      return;
    }

    setBusyAction("uploading");
    try {
      const formData = new FormData();
      formData.append("image", file);
      const imgURL = `https://api.imgbb.com/1/upload?key=${import.meta.env.VITE_imgbb_key}`;
      const res = await axios.post(imgURL, formData);
      const photoUrl = res?.data?.data?.display_url;

      if (typeof photoUrl !== "string" || !photoUrl.startsWith("https://")) {
        throw new Error("Image host did not return a valid HTTPS URL.");
      }

      await axiosSecure.patch("/me", { photoUrl });

      try {
        await updateUserProfile?.({ photoURL: photoUrl });
      } catch {
        // Firebase profile sync is best-effort; the saved photo is already stored on the server.
      }

      queryClient.invalidateQueries({ queryKey: ["me"] });
      setSuccessMsg(t("Photo updated."));
    } catch (err) {
      setApiError(apiErrorMessage(err, t("Could not update photo.")));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemove = async () => {
    if (isBusy || !hasPhoto) return;
    setValidationError("");
    setApiError("");
    setSuccessMsg("");

    const result = await Swal.fire({
      title: t("Remove profile photo?"),
      text: t("Your initials will be shown instead."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#5d7079",
      confirmButtonText: t("Remove photo"),
      cancelButtonText: t("Cancel"),
    });
    if (!result.isConfirmed) return;

    setBusyAction("removing");
    try {
      await axiosSecure.patch("/me", { photoUrl: null });

      try {
        await updateUserProfile?.({ photoURL: null });
      } catch {
        // Firebase profile sync is best-effort; the server photo is already cleared.
      }

      queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setApiError(apiErrorMessage(err, t("Could not update photo.")));
    } finally {
      setBusyAction(null);
    }
  };

  const content = (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-20 h-20 rounded-full overflow-hidden border border-line bg-brand-soft text-brand flex items-center justify-center shrink-0">
          {showPhoto ? (
            <img
              src={me.photoUrl}
              alt={displayName || t("Profile photo")}
              className="w-full h-full object-cover"
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <span className="text-xl font-bold select-none" aria-hidden="true">
              {getInitials(displayName)}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div>
            {displayName && (
              <p className="font-semibold text-ink break-words">{displayName}</p>
            )}
            <p className="app-help">{t("JPG, PNG or WebP, up to 2 MB.")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label
              aria-disabled={isBusy ? "true" : undefined}
              className={`app-action app-action-secondary app-action-sm focus-within:outline-3 focus-within:outline-[#e19b37] ${
                isBusy ? "pointer-events-none" : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isBusy}
                onChange={handleFileChange}
                className="sr-only"
              />
              <span>{busyAction === "uploading" ? t("Uploading…") : t("Change photo")}</span>
            </label>

            {hasPhoto && (
              <button
                type="button"
                disabled={isBusy}
                onClick={handleRemove}
                className="app-action app-action-danger app-action-sm"
              >
                {busyAction === "removing" ? t("Removing…") : t("Remove photo")}
              </button>
            )}
          </div>
        </div>
      </div>

      {validationError && (
        <p role="alert" className="app-error-text">
          {validationError}
        </p>
      )}
      {apiError && (
        <p role="alert" className="app-notice app-notice-danger">
          {apiError}
        </p>
      )}
      {successMsg && (
        <p role="status" className="app-notice app-notice-success">
          {successMsg}
        </p>
      )}
    </>
  );

  if (embedded) {
    return <div className="space-y-4">{content}</div>;
  }

  return (
    <section className="app-surface p-5 sm:p-6 space-y-4">
      <h2 className="app-section-title">{t("Profile photo")}</h2>
      {content}
    </section>
  );
};

export default ProfilePhotoEditor;
