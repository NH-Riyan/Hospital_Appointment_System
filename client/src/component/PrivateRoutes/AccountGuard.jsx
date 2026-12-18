/* eslint-disable react/prop-types */
import { useContext } from "react";
import { AuthContext } from "../../Context/AuthContext";
import useMe from "../Hooks/useMe";
import FinishRegistration from "../../pages/Register/FinishRegistration";

export const RetryView = ({ onRetry }) => (
  <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-4 text-center">
    <h1 className="text-2xl font-bold text-slate-900">Couldn&apos;t load your account</h1>
    <p className="text-slate-500">Something went wrong while contacting the server.</p>
    <button type="button" onClick={() => onRetry()} className="text-sky-600 font-semibold hover:underline">
      Retry
    </button>
  </div>
);

export const Spinner = () => (
  <div className="flex h-screen items-center justify-center">
    <span className="loading loading-infinity loading-xl"></span>
  </div>
);

// For a signed-in user: handles loading, error, disabled and not-registered states.
// Returns null when the account is ready (render the real content).
export const useAccountGate = () => {
  const { user, loading, logOut } = useContext(AuthContext);
  const { isLoading, isError, notRegistered, disabled, refetch } = useMe();

  if (!user) return null;
  if (loading || isLoading) return <Spinner />;
  if (isError) return <RetryView onRetry={refetch} />;
  if (disabled) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-4 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Account disabled</h1>
        <p className="text-slate-500">This account has been disabled. Please contact the hospital administrator.</p>
        <button type="button" onClick={logOut} className="text-sky-600 font-semibold hover:underline">Sign out</button>
      </div>
    );
  }
  if (notRegistered) return <FinishRegistration />;
  return null;
};
