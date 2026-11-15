import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

export const ThemeToggle = ({ className = "", testid = "theme-toggle-button" }) => {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = !mounted || resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      data-testid={testid}
      className={`relative inline-flex h-9 w-16 items-center border border-border bg-secondary px-1 transition-colors hover:border-primary ${className}`}
    >
      <span
        className={`grid h-7 w-7 place-items-center bg-primary text-primary-foreground transition-transform duration-200 ${dark ? "translate-x-0" : "translate-x-7"}`}
      >
        {dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      </span>
    </button>
  );
};
