export const GYM = {
  name: "V-Fit Gym",
  fullName: "Villamor Fitness Gym",
  city: "Danao City · 6004",
  cityLong: "Danao City 6004, Cebu, Philippines",
  hours: [
    { days: "Monday to Saturday", time: "8AM – 8:30PM", from: 8 * 60, to: 20 * 60 + 30, match: [1, 2, 3, 4, 5, 6] },
    { days: "Sunday", time: "8AM – 5:30PM", from: 8 * 60, to: 17 * 60 + 30, match: [0] },
  ],
  facebook: { label: "V-Fit Gym Danao", url: "https://www.facebook.com/share/1CHTiFLNgz/" },
  payee: "VFitGymDanao",
  map: "https://www.google.com/maps?q=10.5137%2C124.02667&z=17&output=embed",
};

export const GYM_TIME_ZONE = "Asia/Manila";

export const WHY = [
  { title: "Room to train, all day", text: "Complete equipment and flexible hours throughout the week." },
  { title: "Prices you can keep paying", text: "Most affordable gym in the area, no hidden fees." },
  { title: "A welcoming gym", text: "A practical place to build a routine at your own pace." },
];

export const IMAGES = {
  hero: "https://images.unsplash.com/photo-1689877020200-403d8542d95d?crop=entropy&cs=srgb&fm=jpg&q=80&w=2000",
  weights: "/brand/free-weights.png",
  floor: "/brand/machines.png",
  cyclingBikes: "/brand/cycling-bikes.png",
};

export const WAIVER = {
  title: "Waiver and Release",
  paragraphs: [
    "You agreed that if you engage in any activity or use of my gym equipment, you do so at your own risk, assuming all injury, damage or loss to you or your property including at the parking area. You agree to release and discharge us (V-fit employees & successors) from any and all claims of action known or unknown arising out of your/our negligence. Broken equipment, mirror, and things within gym premises lead by you must be paid.",
    "Monthly Membership is non-Transferable.",
    "You acknowledge that you have carefully read this waiver and release and fully understand that it is a release of liability.",
  ],
};

export function openNow(date = new Date()) {
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: GYM_TIME_ZONE, weekday: "long" }).format(date);
  const dayIndex = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].indexOf(weekday);
  const timeParts = new Intl.DateTimeFormat("en-US", {
    timeZone: GYM_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(timeParts.find((part) => part.type === "hour")?.value);
  const minute = Number(timeParts.find((part) => part.type === "minute")?.value);
  const mins = hour * 60 + minute;
  const slot = GYM.hours.find((h) => h.match.includes(dayIndex));
  return { open: mins >= slot.from && mins < slot.to, slot };
}
