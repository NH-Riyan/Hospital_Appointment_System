/* eslint-disable react/prop-types */
import { useContext } from "react";
import { Navigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import useMe from "../Hooks/useMe";
import FinishRegistration from "../../pages/Register/FinishRegistration";
import { ErrorState, LoadingState } from "../UI";

export const RetryView = ({ onRetry }) => (
  <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
    <div className="w-full max-w-md">
      <ErrorState
        title="Couldn't load your account"
        description="Something went wrong while contacting the server."
        onRetry={() => onRetry()}
      />
    </div>
  </div>
);

export const Spinner = () => (
  <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
    <LoadingState label="Loading" />
  </div>
);

// For a signed-in user: handles loading, error, disabled and not-registered states.
// Returns null when the account is ready (render the real content).
export const useAccountGate = () => {
  const { user, loading, logOut } = useContext(AuthContext);
  const { isLoading, isError, notRegistered, disabled, emailNotVerified, refetch } = useMe();

  if (!user) return null;
  if (loading || isLoading) return <Spinner />;
  if (isError) return <RetryView onRetry={refetch} />;
  if (emailNotVerified) return <Navigate to="/auth/verify-email" replace />;
  if (disabled) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
        <div className="w-full max-w-md app-surface p-6 sm:p-8 text-center space-y-3">
          <h1 className="text-xl font-bold text-ink">Account disabled</h1>
          <p className="text-sm text-muted">This account has been disabled. Please contact the hospital administrator.</p>
          <div className="pt-1">
            <button type="button" onClick={logOut} className="app-action app-action-secondary">Sign out</button>
          </div>
        </div>
      </div>
    );
  }
  if (notRegistered) return <FinishRegistration />;
  return null;
};
