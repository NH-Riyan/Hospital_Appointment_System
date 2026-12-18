import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FaSearch, FaFlask, FaCheckCircle, FaTimes, FaReceipt } from "react-icons/fa";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { ErrorState, LoadingState } from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";

const MAX_TESTS = 10;

// Patient lab-test booking page (lives in the admin folder for historical reasons).
const Test = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [selected, setSelected] = useState([]);
  const [message, setMessage] = useState("");

  const { data: catalog = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60 * 1000,
  });

  const order = useMutation({
    mutationFn: async () => (await axiosSecure.post("/lab-orders", { testCodes: selected.map((t) => t.code) })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labOrders"] });
      setSelected([]);
      setSearchTerm("");
      setMessage("");
      Swal.fire({
        icon: "success",
        title: "Order placed",
        text: "Your lab order has been placed. You can follow it under My lab orders.",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => setMessage(apiErrorMessage(err, "Failed to place the order. Please try again.")),
  });

  const filtered = catalog.filter((t) => t.name.toLowerCase().includes(searchTerm.toLowerCase()));
  const isSelected = (t) => selected.some((s) => s.code === t.code);
  const total = selected.reduce((sum, t) => sum + t.price, 0);

  const toggle = (test) => {
    setMessage("");
    if (isSelected(test)) setSelected(selected.filter((s) => s.code !== test.code));
    else if (selected.length >= MAX_TESTS) setMessage(`You can order at most ${MAX_TESTS} tests at a time.`);
    else setSelected([...selected, test]);
  };

  const submit = (e) => {
    e.preventDefault();
    if (selected.length === 0) return setMessage("Please select at least one test.");
    if (order.isPending) return;
    order.mutate();
  };

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5">
          <form onSubmit={submit} className="bg-white rounded-3xl shadow-xl p-8 sticky top-8 border border-slate-100">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
                <div className="p-2 bg-blue-100 rounded-lg text-blue-600"><FaReceipt /></div>
                Your order
              </h2>
              <p className="text-slate-500 text-sm mt-2 ml-1">Tests are ordered on your account. Pick the tests you need.</p>
            </div>

            {selected.length === 0 ? (
              <p className="text-sm text-slate-500">No tests selected yet.</p>
            ) : (
              <ul className="flex flex-wrap gap-3 max-h-48 overflow-y-auto">
                {selected.map((test) => (
                  <li key={test.code} className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg text-sm font-medium text-emerald-900 shadow-sm">
                    <span>{test.name}</span>
                    <span className="text-emerald-600 font-bold ml-1">৳{test.price}</span>
                    <button type="button" aria-label={`Remove ${test.name}`} onClick={() => toggle(test)}
                      className="ml-2 text-emerald-400 hover:text-red-500 transition-colors p-1 rounded-full hover:bg-red-50">
                      <FaTimes size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-8 p-5 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl border border-blue-100 shadow-inner">
              <div className="flex justify-between items-center mb-3">
                <span className="text-sm font-bold text-blue-800 uppercase tracking-wide">Items Selected</span>
                <span className="font-bold text-blue-900 bg-white px-3 py-1 rounded-full text-xs shadow-sm">{selected.length}</span>
              </div>
              <div className="flex justify-between items-center pt-3 border-t border-blue-200/50">
                <span className="text-base font-bold text-slate-700">Total Estimate</span>
                <span className="text-2xl font-extrabold text-blue-600">৳{total}</span>
              </div>
            </div>

            {message && <p role="alert" className="mt-4 text-sm text-red-700">{message}</p>}

            <button
              type="submit"
              disabled={order.isPending || selected.length === 0}
              className={`w-full py-4 rounded-xl font-bold text-white shadow-lg transition-all duration-300 flex items-center justify-center gap-2 mt-4 ${
                order.isPending || selected.length === 0
                  ? "bg-slate-300 cursor-not-allowed shadow-none"
                  : "bg-gradient-to-r from-blue-600 to-cyan-500 hover:shadow-blue-500/30 hover:-translate-y-1 active:translate-y-0"
              }`}
            >
              {order.isPending ? "Placing order…" : <>Place order <FaCheckCircle /></>}
            </button>
            <Link to="/user-reports" className="block text-center mt-4 text-sm font-semibold text-blue-700 hover:underline">
              View my lab orders
            </Link>
          </form>
        </div>

        <div className="lg:col-span-7">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 min-h-[600px] flex flex-col">
            <div className="p-6 border-b border-slate-100 bg-white rounded-t-3xl">
              <h2 className="text-2xl font-bold text-slate-800 mb-4 flex items-center gap-3">
                <div className="p-2 bg-cyan-100 rounded-lg text-cyan-600"><FaFlask /></div>
                Diagnostic Tests
              </h2>
              <div className="relative">
                <FaSearch className="absolute left-4 top-4 text-slate-400" />
                <input
                  type="text"
                  aria-label="Search tests"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search for a test (e.g., CBC, Lipid)..."
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 outline-none transition-all"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-slate-50/30">
              {isLoading ? (
                <LoadingState label="Loading tests" />
              ) : isError ? (
                <ErrorState title="Failed to load the test list" onRetry={refetch} />
              ) : filtered.length > 0 ? (
                filtered.map((test) => {
                  const on = isSelected(test);
                  return (
                    <button
                      type="button"
                      key={test.code}
                      aria-pressed={on}
                      onClick={() => toggle(test)}
                      className={`w-full text-left group flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer transition-all duration-200 ${
                        on ? "border-cyan-500 bg-cyan-50/50 shadow-md" : "border-transparent bg-white hover:border-cyan-200 hover:shadow-lg"
                      }`}
                    >
                      <span className="flex items-center gap-4">
                        <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${on ? "border-cyan-500 bg-cyan-500" : "border-slate-300 group-hover:border-cyan-400"}`}>
                          {on && <FaCheckCircle className="text-white text-xs" />}
                        </span>
                        <span className={`font-semibold text-lg ${on ? "text-cyan-900" : "text-slate-700"}`}>{test.name}</span>
                      </span>
                      <span className={`font-bold text-lg ${on ? "text-cyan-700" : "text-slate-500"}`}>৳{test.price}</span>
                    </button>
                  );
                })
              ) : (
                <div className="text-center py-20 text-slate-400">
                  <p className="text-lg font-medium">
                    {catalog.length === 0 ? "No tests are available right now." : `No tests found matching "${searchTerm}"`}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Test;
