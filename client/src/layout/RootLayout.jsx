import React from "react";
import { Outlet } from "react-router";
import Navbar from "../component/Navbar/Navbar";
import Footer from "../component/Footer/Footer";

const RootLayout = () => (
  <div className="app-page flex flex-col min-h-screen bg-canvas">
    <Navbar />
    <main className="flex-1 bg-canvas"><Outlet /></main>
    <Footer />
  </div>
);

export default RootLayout;
