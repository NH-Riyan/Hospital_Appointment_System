import React from "react";
import { Outlet } from "react-router";
import Navbar from "../component/Navbar/Navbar";
import Footer from "../component/Footer/Footer";

const RootLayout = () => <div className="app-page flex flex-col">
  <Navbar />
  <main className="flex-1"><Outlet /></main>
  <Footer />
</div>;

export default RootLayout;
