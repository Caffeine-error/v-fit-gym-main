import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock } from "lucide-react";
import { GYM, GYM_TIME_ZONE, IMAGES, openNow } from "@/data/gym";

const CLOCK_FORMATTER = new Intl.DateTimeFormat("en-PH", {
  timeZone: GYM_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const DATE_FORMATTER = new Intl.DateTimeFormat("en-PH", {
  timeZone: GYM_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const Hero = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { open } = openNow(now);
  const time = CLOCK_FORMATTER.format(now);
  const date = DATE_FORMATTER.format(now);
  return (
    <section className="noise relative overflow-hidden bg-ink text-white" data-testid="hero-section">
      <img src={IMAGES.hero} alt="Weights floor at the gym" className="absolute inset-0 h-full w-full object-cover opacity-45" />
      <div className="absolute inset-0 bg-gradient-to-r from-black via-black/80 to-black/20" />
      <div className="safe-x relative mx-auto grid max-w-7xl gap-10 pb-16 pt-12 sm:gap-12 sm:pb-20 sm:pt-16 lg:grid-cols-[1.25fr_0.75fr] lg:px-8 lg:pb-28 lg:pt-24 3xl:pb-36 3xl:pt-32 short:grid-cols-[1.2fr_0.8fr] short:gap-8 short:pb-10 short:pt-8">
        <div>
          <h1 className="reveal font-display text-[clamp(2.6rem,14vw,4.5rem)] uppercase sm:text-7xl lg:text-[8.5rem] short:text-6xl" style={{ animationDelay: "80ms" }}>
            Make your <br /><span className="text-neon">next rep count.</span>
          </h1>
          <p className="reveal mt-6 max-w-xl sm:mt-8 short:mt-4 text-base text-white/80 md:text-lg" style={{ animationDelay: "160ms" }}>
            Train with complete equipment, flexible hours, and straightforward prices.
          </p>
          <div className="reveal mt-8 flex flex-col gap-3 xs:flex-row xs:flex-wrap xs:items-center xs:gap-4 sm:mt-10 short:mt-6" style={{ animationDelay: "240ms" }}>
            <Link to="/register" className="group inline-flex items-center justify-center gap-3 bg-neon text-white px-7 py-4 text-sm font-extrabold uppercase tracking-wider transition-transform hover:-translate-y-0.5" data-testid="hero-register-button">
              Register online <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a href="#plans" className="inline-flex items-center justify-center gap-2 border border-white/30 px-7 py-4 text-sm font-bold uppercase tracking-wider transition-colors hover:border-white" data-testid="hero-plans-button">
              See the rates
            </a>
          </div>
        </div>
        <div className="reveal flex flex-col justify-end gap-4" style={{ animationDelay: "320ms" }}>
          <div className="border border-white/15 bg-black/55 p-5 backdrop-blur-xl sm:p-6 short:p-4" data-testid="hero-clock-card">
            <div className="inline-flex items-center gap-3 border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/90" data-testid="hero-open-status" aria-live="polite">
              <span className={`h-2 w-2 rounded-full ${open ? "animate-pulse bg-neon" : "bg-white/40"}`} />
              {open ? "Open now" : "Closed now"}
            </div>
            <time dateTime={now.toISOString()} className="mt-7 block font-display text-5xl leading-none text-neon xs:text-6xl sm:text-7xl" data-testid="hero-live-clock" aria-label={`Current time in the Philippines: ${time}`}>
              {time}
            </time>
            <p className="mt-4 flex items-center gap-2 text-sm text-white/70" data-testid="hero-live-date">
              <Clock className="h-4 w-4 shrink-0 text-neon" />
              <time dateTime={now.toISOString()}>{date}</time>
            </p>
            <div className="mt-6 border-t border-white/15" data-testid="hero-gym-hours">
              {GYM.hours.map((schedule) => (
                <div key={schedule.days} className="flex items-start gap-4 border-b border-white/15 py-4 last:border-b-0" data-testid={`hero-hours-${schedule.match[0]}`}>
                  <CalendarDays className="mt-1 h-5 w-5 shrink-0 text-neon" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/85">{schedule.days}</p>
                    <p className="mt-1 font-display text-3xl uppercase leading-none text-white xs:text-4xl">{schedule.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
