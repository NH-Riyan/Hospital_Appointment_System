import { Outlet, ScrollRestoration } from "react-router";
import { scrollKey } from "../utils/scrollKey";
import Navbar from "../component/Navbar/Navbar";
import Footer from "../component/Footer/Footer";

const RootLayout = () => (
  <div className="app-page flex flex-col min-h-screen bg-canvas">
    <Navbar />
    <main className="flex-1 bg-canvas"><Outlet /></main>
      <ScrollRestoration getKey={scrollKey} />
    <Footer />
  </div>
);

export default RootLayout;
