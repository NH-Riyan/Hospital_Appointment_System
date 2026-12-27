import Swal from "sweetalert2";

// App-wide dialog look. Call sites keep using Swal.fire({...}) exactly as before;
// buttons take the app's own button classes, and a red confirmButtonColor marks a
// destructive confirm (solid red button) instead of an inline colour.
const DANGER_COLORS = new Set(["#a33d3d", "#dc2626"]);

const AppSwal = Swal.mixin({
  buttonsStyling: false,
  reverseButtons: true,
  width: 440,
  showClass: { popup: "app-swal-in", backdrop: "swal2-backdrop-show" },
  hideClass: { popup: "app-swal-out", backdrop: "swal2-backdrop-hide" },
});

function classesFor(options) {
  const danger = DANGER_COLORS.has(String(options.confirmButtonColor || "").toLowerCase());
  return {
    container: "app-swal-container",
    popup: "app-swal",
    icon: "app-swal-icon",
    title: "app-swal-title",
    htmlContainer: "app-swal-text",
    input: "app-swal-input",
    validationMessage: "app-swal-validation",
    actions: "app-swal-actions",
    confirmButton: danger ? "app-action app-swal-danger" : "app-action",
    cancelButton: "app-action app-action-secondary",
    denyButton: "app-action app-action-secondary",
    ...(options.customClass || {}),
  };
}

function fire(first, ...rest) {
  if (first == null || typeof first !== "object") {
    // Swal.fire(title, text, icon)
    return AppSwal.fire({ title: first, text: rest[0], icon: rest[1], customClass: classesFor({}) });
  }
  // eslint-disable-next-line no-unused-vars
  const { confirmButtonColor, cancelButtonColor, ...options } = first;
  return AppSwal.fire({ ...options, customClass: classesFor(first) });
}

export default {
  fire,
  close: (...a) => Swal.close(...a),
  isVisible: () => Swal.isVisible(),
  showLoading: (...a) => Swal.showLoading(...a),
  hideLoading: () => Swal.hideLoading(),
  showValidationMessage: (m) => Swal.showValidationMessage(m),
  getPopup: () => Swal.getPopup(),
};
