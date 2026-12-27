import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlineBell } from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { formatTimestamp12 } from "../../utils/appointmentDisplay";
import useT from "../../i18n/useT";

const KEY = ["notifications"];

/** Bell with an unread count; the panel lists the newest notifications and opens their page. */
const NotificationBell = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);

  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => (await axiosSecure.get("/notifications")).data,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const items = data?.items ?? [];
  const unread = data?.unreadCount ?? 0;

  const markRead = useMutation({
    mutationFn: async (id) => axiosSecure.post(`/notifications/${id}/read`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const markAll = useMutation({
    mutationFn: async () => axiosSecure.post("/notifications/read-all"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = (n) => {
    if (!n.read) markRead.mutate(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const label = unread > 0 ? t("Notifications, {n} unread", { n: unread }) : t("Notifications");

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex items-center justify-center w-11 h-11 rounded-[10px] border border-line bg-white text-ink hover:bg-canvas transition-colors cursor-pointer"
      >
        <HiOutlineBell className="w-5 h-5" aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[var(--red)] text-white text-[11px] font-bold leading-5 text-center tabular-nums"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notification-panel"
          className="absolute right-0 mt-2 w-[min(92vw,380px)] rounded-[12px] border border-line bg-white shadow-lg z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line">
            <h2 className="text-sm font-semibold text-ink">{t("Notifications")}</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="text-[13px] font-semibold text-brand-strong hover:text-brand min-h-[32px]"
              >
                {t("Mark all as read")}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">
              {t("Nothing yet. Updates about your visits and lab orders show up here.")}
            </p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto divide-y divide-line">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-canvas transition-colors ${n.read ? "" : "bg-brand-soft/40"}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.read ? "bg-transparent" : "bg-[var(--teal)]"}`}
                    />
                    <span className="min-w-0">
                      <span className={`block text-sm break-words ${n.read ? "text-ink" : "font-semibold text-ink"}`}>
                        {n.read ? "" : <span className="sr-only">{t("Unread:")} </span>}
                        {n.title}
                      </span>
                      {n.body && <span className="block text-[13px] text-muted break-words mt-0.5">{n.body}</span>}
                      <span className="block text-xs text-muted mt-1">{formatTimestamp12(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
