import React from "react";
import { Link } from "react-router";
import Logo from "../Brand/Logo";

const Footer = () => {
  return (
    <footer className="bg-navy text-white border-t border-line">
      <div className="w-[min(100%-32px,1200px)] sm:w-[min(100%-48px,1200px)] mx-auto py-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <Link to="/" className="inline-flex items-center rounded-[10px]">
              <Logo size={28} tone="light" />
            </Link>
            <p className="text-white/75 text-sm max-w-md">
              Find verified specialists, book serials, and access your lab reports in one place.
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium">
            <Link to="/" className="inline-flex items-center min-h-[44px] text-white/85 hover:text-white transition-colors">
              Find a doctor
            </Link>
            <Link to="/appointments" className="inline-flex items-center min-h-[44px] text-white/85 hover:text-white transition-colors">
              My appointments
            </Link>
            <Link to="/tests" className="inline-flex items-center min-h-[44px] text-white/85 hover:text-white transition-colors">
              Lab tests
            </Link>
            <Link to="/dashboard/records" className="inline-flex items-center min-h-[44px] text-white/85 hover:text-white transition-colors">
              Medical records
            </Link>
          </nav>
        </div>

        <div className="border-t border-white/15 mt-6 pt-5 text-[13px] text-white/70">
          © {new Date().getFullYear()} MediCare. All rights reserved.
        </div>
      </div>
    </footer>
  );
};

export default Footer;
