import React from 'react'
import { FaHospital, FaFacebook, FaTwitter, FaLinkedin, FaPhone, FaEnvelope, FaMapMarkerAlt } from 'react-icons/fa';

const Footer = () => {
  return (
    <footer className="bg-navy text-slate-100 border-t border-line">
      <div className="w-[min(100%-28px,1440px)] sm:w-[min(100%-48px,1440px)] mx-auto py-12">
        {/* Main Content */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <FaHospital className="text-xl text-brand-soft" aria-hidden="true" />
              <span className="font-bold text-lg text-white">MediCare</span>
            </div>
            <p className="text-slate-300 text-sm mb-4 leading-relaxed">
              Your trusted healthcare platform for finding and booking appointments with qualified specialists.
            </p>
            <div className="flex gap-3">
              <a
                href="#"
                aria-label="Facebook"
                className="p-2 bg-white/10 hover:bg-brand rounded-md transition-colors text-slate-200 hover:text-white"
              >
                <FaFacebook size={18} aria-hidden="true" />
              </a>
              <a
                href="#"
                aria-label="Twitter"
                className="p-2 bg-white/10 hover:bg-brand rounded-md transition-colors text-slate-200 hover:text-white"
              >
                <FaTwitter size={18} aria-hidden="true" />
              </a>
              <a
                href="#"
                aria-label="LinkedIn"
                className="p-2 bg-white/10 hover:bg-brand rounded-md transition-colors text-slate-200 hover:text-white"
              >
                <FaLinkedin size={18} aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Services */}
          <div>
            <h4 className="font-semibold text-white mb-4">Services</h4>
            <ul className="space-y-2 text-sm">
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Book Appointment</a></li>
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Find Doctors</a></li>
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Medical Records</a></li>
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Health Tips</a></li>
            </ul>
          </div>

          {/* Company */}
          <div>
            <h4 className="font-semibold text-white mb-4">Company</h4>
            <ul className="space-y-2 text-sm">
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">About Us</a></li>
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Contact</a></li>
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Careers</a></li>
              <li><a href="#" className="text-slate-300 hover:text-white transition-colors">Blog</a></li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="font-semibold text-white mb-4">Contact</h4>
            <ul className="space-y-3 text-sm">
              <li className="flex items-center gap-2 text-slate-300">
                <FaPhone size={16} className="text-brand-soft shrink-0" aria-hidden="true" />
                <span>+880 1234567890</span>
              </li>
              <li className="flex items-center gap-2 text-slate-300">
                <FaEnvelope size={16} className="text-brand-soft shrink-0" aria-hidden="true" />
                <span>support@medicare.com</span>
              </li>
              <li className="flex items-start gap-2 text-slate-300">
                <FaMapMarkerAlt size={16} className="text-brand-soft mt-0.5 shrink-0" aria-hidden="true" />
                <span>123 Healthcare Ave, Medical City, MC 12345</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  )
}

export default Footer
