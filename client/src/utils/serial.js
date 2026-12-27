// Serial numbers are shown without "#" and with at least two digits: 2 -> "02".
export const formatSerial = (n) =>
  n == null || n === "" ? "" : String(n).padStart(2, "0");
