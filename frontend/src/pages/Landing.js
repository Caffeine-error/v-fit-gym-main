import { useEffect } from "react";
import { Navbar } from "@/components/site/Navbar";
import { Footer } from "@/components/site/Footer";
import { Hero } from "@/components/landing/Hero";
import { WhyUs } from "@/components/landing/WhyUs";
import { Plans } from "@/components/landing/Plans";
import { Facilities } from "@/components/landing/Facilities";
import { HoursPayment } from "@/components/landing/HoursPayment";
import { CtaBand } from "@/components/landing/CtaBand";

export default function Landing() {
  useEffect(() => {
    if (window.location.hash) setTimeout(() => document.querySelector(window.location.hash)?.scrollIntoView(), 300);
  }, []);
  return (
    <div className="min-h-screen" data-testid="landing-page">
      <Navbar />
      <main>
        <Hero />
        <WhyUs />
        <Plans />
        <Facilities />
        <HoursPayment />
        <CtaBand />
      </main>
      <Footer />
    </div>
  );
}
