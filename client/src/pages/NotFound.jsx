import { Link, isRouteErrorResponse, useRouteError } from "react-router";
import Logo from "../component/Brand/Logo";

export default function NotFound() {
  const error = useRouteError();
  const missing = !error || (isRouteErrorResponse(error) && error.status === 404);

  return (
    <main className="min-h-screen bg-canvas flex items-center justify-center px-4">
      <div className="app-surface w-full max-w-[440px] p-8 text-center grid gap-4 justify-items-center">
        <Link to="/" aria-label="MediCare home">
          <Logo size={32} />
        </Link>
        <h1 className="app-heading">{missing ? "Page not found" : "Something went wrong"}</h1>
        <p className="text-muted">
          {missing
            ? "The page you are looking for does not exist or has moved."
            : "An unexpected error occurred. Please try again."}
        </p>
        <Link to="/" className="app-action">
          Back to home
        </Link>
      </div>
    </main>
  );
}
