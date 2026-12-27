import useT from "../../i18n/useT";

export function PageHeader({ title, description, action }) {
  return (
    <header className="app-page-header">
      <div className="min-w-0">
        <h1 className="app-heading">{title}</h1>
        {description && <p className="app-subheading">{description}</p>}
      </div>
      {action && <div className="app-page-header-action">{action}</div>}
      <style>{`
        .app-page-header{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;padding-bottom:20px;border-bottom:1px solid var(--line);margin-bottom:28px}
        .app-page-header-action{flex-shrink:0}
        @media(max-width:640px){
          .app-page-header{align-items:flex-start;flex-direction:column;gap:14px;padding-bottom:16px;margin-bottom:24px}
          .app-page-header-action{width:100%}
          .app-page-header-action>*{width:100%}
        }
      `}</style>
    </header>
  );
}

export function LoadingState({ label }) {
  const { t } = useT();
  return (
    <div className="app-state" role="status" aria-live="polite">
      <span className="app-spinner" aria-hidden="true" />
      <strong>{label ?? t("Loading")}</strong>
      <style>{`
        .app-spinner{width:28px;height:28px;border:3px solid #d5e4e2;border-top-color:var(--teal);border-radius:50%;animation:app-spin .8s linear infinite}
        @keyframes app-spin{to{transform:rotate(360deg)}}
        @media(prefers-reduced-motion:reduce){.app-spinner{animation:none;border-top-color:#d5e4e2;border-right-color:var(--teal)}}
      `}</style>
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="app-surface app-state">
      <strong>{title}</strong>
      {description && <span className="max-w-md text-[15px] text-muted">{description}</span>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  onRetry,
}) {
  const { t } = useT();
  return (
    <div className="app-surface app-state" role="alert">
      <strong>{title ?? t("We couldn't load this information")}</strong>
      <span className="max-w-md text-[15px] text-muted">{description ?? t("Check your connection and try again.")}</span>
      {onRetry && (
        <button type="button" className="app-action app-action-secondary mt-2" onClick={onRetry}>
          {t("Try again")}
        </button>
      )}
    </div>
  );
}

export function StatusBadge({ children, tone = "neutral" }) {
  return (
    <span className={`app-status app-status-${tone}`}>
      {children}
      <style>{`
        .app-status{display:inline-flex;align-items:center;min-height:28px;padding:4px 10px;border:1px solid transparent;border-radius:8px;font-size:.8125rem;font-weight:600;line-height:1.2;white-space:nowrap}
        .app-status-neutral{background:#edf1f0;color:#44595e;border-color:#d6dfdd}
        .app-status-success{background:#e6f4ec;color:#1b5e3f;border-color:#bfe0cd}
        .app-status-warning{background:#fdf2e0;color:#8c4d10;border-color:#f0d7ac}
        .app-status-danger{background:#faeaea;color:#8f2d2d;border-color:#ecc4c4}
      `}</style>
    </span>
  );
}
