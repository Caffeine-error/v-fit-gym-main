import { IMAGES } from "@/data/gym";

const ITEMS = ["Complete equipment", "Open long hours", "Free WiFi on 6-month & 1-year plans", "Cycling bikes", "Free weights"];

export const Facilities = () => (
  <section id="floor" className="scroll-mt-20 py-16 sm:py-20 lg:py-28 short:py-12" data-testid="facilities-section">
    <div className="overflow-hidden border-y border-border bg-primary py-4 text-primary-foreground" aria-hidden="true">
      <div className="marquee-track flex w-max gap-10 whitespace-nowrap font-display text-2xl uppercase sm:text-3xl">
        {[...ITEMS, ...ITEMS].map((t, i) => <span key={i} className="flex items-center gap-10">{t} <span>✦</span></span>)}
      </div>
    </div>
    <div className="safe-x mx-auto mt-12 max-w-7xl sm:mt-16 lg:px-8">
      <div className="mb-10 max-w-2xl">
        <p className="eyebrow mb-3">The floor</p>
        <h2 className="font-display text-5xl uppercase sm:text-6xl lg:text-7xl">Complete equipment, <span className="text-primary">open long hours.</span></h2>
        <p className="mt-4 text-sm text-muted-foreground">Sample photos for this prototype. Swap in real photos of the V-Fit floor before launch.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 md:h-[600px] md:grid-cols-3 md:grid-rows-2 3xl:h-[44rem] short:h-auto">
        <figure className="group relative overflow-hidden sm:col-span-2 md:row-span-2" data-testid="floor-photo-weights">
          <img src={IMAGES.weights} alt="Dumbbell rack" className="h-full h-64 sm:h-80 md:h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
          <figcaption className="absolute bottom-0 left-0 bg-ink/80 px-4 py-2 font-display text-2xl uppercase text-white backdrop-blur">Free weights</figcaption>
        </figure>
        <figure className="group relative overflow-hidden" data-testid="floor-photo-cycling-bikes">
          <img src={IMAGES.cyclingBikes} alt="Members using stationary cycling bikes" className="h-full h-56 md:h-full w-full object-cover object-[center_20%] transition-transform duration-700 group-hover:scale-105" />
          <figcaption className="absolute bottom-0 left-0 bg-ink/80 px-4 py-2 font-display text-2xl uppercase text-white backdrop-blur">Cycling bikes</figcaption>
        </figure>
        <figure className="group relative overflow-hidden" data-testid="floor-photo-floor">
          <img src={IMAGES.floor} alt="Weight machines and benches on the training floor" className="h-full h-56 md:h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
          <figcaption className="absolute bottom-0 left-0 bg-ink/80 px-4 py-2 font-display text-2xl uppercase text-white backdrop-blur">Machines</figcaption>
        </figure>
      </div>
    </div>
  </section>
);
