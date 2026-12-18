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
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-4 text-center">
        <h1 className="text-2xl font-bold text-slate-900">You don&apos;t have access</h1>
        <p className="text-slate-500">Your account can&apos;t open this page.</p>
        <Link to="/" className="text-sky-600 font-semibold hover:underline">
          Back to home
        </Link>
      </div>
    );
  }

  return children;
};

export default RoleRoute;
