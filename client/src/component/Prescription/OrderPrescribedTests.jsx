import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { StatusBadge } from "../UI";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";
import { matchLabTests } from "./labTestMatch";

// Built from DOM nodes with textContent: API and prescription text never becomes HTML.
const buildConfirmContent = (matched, unmatched) => {
  const wrap = document.createElement("div");
  wrap.style.textAlign = "left";

  const ul = document.createElement("ul");
  ul.style.cssText = "list-style:none;padding:0;margin:0;display:grid;gap:8px";
  for (const test of matched) {
    const li = document.createElement("li");
    li.style.cssText =
      "display:flex;justify-content:space-between;align-items:baseline;gap:12px;border:1px solid #dce4e2;border-radius:10px;padding:10px 12px";
    const name = document.createElement("span");
    name.style.cssText = "color:#102a2e;font-weight:500";
    name.textContent = test.name;
    const price = document.createElement("span");
    price.style.cssText =
      "color:#102a2e;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums";
    price.textContent = formatTaka(test.price);
    li.append(name, price);
    ul.appendChild(li);
  }
  wrap.appendChild(ul);

  const total = matched.reduce((sum, t) => sum + (Number(t.price) || 0), 0);
  const totalRow = document.createElement("div");
  totalRow.style.cssText =
    "display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-top:12px;padding-top:10px;border-top:1px solid #dce4e2;font-weight:700;color:#102a2e";
  const totalLabel = document.createElement("span");
  totalLabel.textContent = "Total";
  const totalValue = document.createElement("span");
  totalValue.style.fontVariantNumeric = "tabular-nums";
  totalValue.textContent = formatTaka(total);
  totalRow.append(totalLabel, totalValue);
  wrap.appendChild(totalRow);

  if (unmatched.length > 0) {
    const note = document.createElement("p");
    note.style.cssText = "margin:12px 0 0;font-size:13px;color:#52686d";
    note.textContent = `Not offered here: ${unmatched.join(", ")}. Ask at the lab desk.`;
    wrap.appendChild(note);
  }

  return wrap;
};

const OrderPrescribedTests = ({ appointment }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const prescribedTests = appointment?.prescription?.tests ?? [];
  const hasTests = prescribedTests.length > 0;

  const {
    data: catalog = [],
    isLoading: catalogLoading,
    isError: catalogError,
  } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60_000,
    enabled: hasTests,
  });

  const {
    data: orders = [],
    isLoading: ordersLoading,
    isError: ordersError,
  } = useQuery({
    queryKey: ["labOrders", "mine"],
    queryFn: async () => (await axiosSecure.get("/lab-orders/mine")).data,
    enabled: hasTests,
  });

  const orderMutation = useMutation({
    mutationFn: async (testCodes) =>
      (await axiosSecure.post("/lab-orders", { testCodes, appointmentId: appointment.id })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labOrders"] });
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        timer: 5000,
        showConfirmButton: false,
        text: "Lab order placed. Follow it in Lab orders.",
      });
    },
    onError: (err) => {
      const code = err?.response?.data?.error?.code;
      if (code === "already_ordered") {
        queryClient.invalidateQueries({ queryKey: ["labOrders"] });
        Swal.fire({
          toast: true,
          position: "top-end",
          icon: "info",
          timer: 5000,
          showConfirmButton: false,
          text: "These tests are already ordered.",
        });
        return;
      }
      Swal.fire({
        icon: "error",
        title: "Could not place order",
        text: apiErrorMessage(err, "Could not place the lab order."),
        confirmButtonColor: "#147d78",
      });
    },
  });

  if (!hasTests || catalogLoading || ordersLoading || catalogError || ordersError) {
    return null;
  }

  const existingOrder = orders.find(
    (o) => o.appointmentId === appointment.id && o.status !== "cancelled",
  );

  if (existingOrder) {
    return (
      <>
        <StatusBadge tone="success">Tests ordered</StatusBadge>
        <Link to="/user-reports" className="app-action app-action-secondary app-action-sm">
          View lab orders
        </Link>
      </>
    );
  }

  const { matched, unmatched } = matchLabTests(prescribedTests, catalog);

  if (matched.length === 0) {
    return <p className="app-help">Ask at the lab desk to book these tests.</p>;
  }

  const handleOrder = async () => {
    if (orderMutation.isPending) return;
    const res = await Swal.fire({
      title: "Order these tests?",
      html: buildConfirmContent(matched, unmatched),
      showCancelButton: true,
      confirmButtonText: "Place order",
      cancelButtonText: "Not now",
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
    });
    if (res.isConfirmed) {
      orderMutation.mutate(matched.map((t) => t.code));
    }
  };

  return (
    <button
      type="button"
      onClick={handleOrder}
      disabled={orderMutation.isPending}
      className="app-action app-action-sm"
    >
      {orderMutation.isPending ? "Ordering…" : "Order tests"}
    </button>
  );
};

export default OrderPrescribedTests;
