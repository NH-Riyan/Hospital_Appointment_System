/* eslint-disable react/prop-types */
import { Link } from "react-router";
import useMe from "../Hooks/useMe";
import { RetryView, Spinner } from "./AccountGuard";

const RoleRoute = ({ roles, children }) => {
  const { me, isLoading, isError, refetch } = useMe();

  if (isLoading) return <Spinner />;
  if (isError) return <RetryView onRetry={refetch} />;

  if (!me || !roles.includes(me.role)) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
        <div className="w-full max-w-md app-surface p-6 sm:p-8 text-center space-y-3">
          <h1 className="text-xl font-bold text-ink">You don&apos;t have access</h1>
          <p className="text-sm text-muted">Your account can&apos;t open this page.</p>
          <div className="pt-1">
            <Link to="/" className="app-action app-action-secondary">
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
};

export default RoleRoute;
