import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, ArrowUpRight, LogIn, UserRound, ShieldCheck } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/site/Logo";
import { ThemeToggle } from "@/components/site/ThemeToggle";

const LINKS = [
  { href: "/#plans", label: "Plans" },
  { href: "/#floor", label: "The Floor" },
  { href: "/#hours", label: "Hours" },
];

export const Navbar = () => {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-50 print:hidden border-b border-border bg-background/80 backdrop-blur-xl" data-testid="site-navbar">
      <div className="safe-x mx-auto flex max-w-7xl items-center justify-between gap-3 py-3 xs:gap-6 lg:px-8 short:py-2">
        <Logo />
        <nav className="hidden items-center gap-7 lg:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-sm font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-primary" data-testid={`nav-${l.label.toLowerCase().replace(/\s/g, "-")}-link`}>
              {l.label}
            </a>
          ))}
          <NavLink to="/member" className="text-sm font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-primary" data-testid="nav-member-link">
            Members
          </NavLink>
        </nav>
        <div className="flex items-center gap-2 xs:gap-3">
          <ThemeToggle className="hidden sm:inline-flex" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inline-flex h-10 items-center gap-2 border border-border px-3 text-sm font-bold uppercase tracking-wider transition-colors hover:border-primary hover:text-primary sm:px-4" aria-label="Login" data-testid="nav-login-button">
                <LogIn className="h-4 w-4" /> <span className="hidden xs:inline">Login</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 rounded-none" data-testid="nav-login-menu">
              <DropdownMenuItem asChild className="cursor-pointer rounded-none py-2.5">
                <Link to="/member" data-testid="nav-login-member"><UserRound className="mr-2 h-4 w-4 text-primary" /> Member login</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer rounded-none py-2.5">
                <Link to="/admin/login" data-testid="nav-login-staff"><ShieldCheck className="mr-2 h-4 w-4 text-primary" /> Staff / management</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Link to="/register" className="inline-flex h-10 items-center gap-2 bg-primary px-3 text-sm font-bold uppercase tracking-wider text-primary-foreground transition-transform hover:-translate-y-0.5 sm:px-5" data-testid="nav-register-button">
            Register <ArrowUpRight className="hidden h-4 w-4 sm:block" />
          </Link>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button className="grid h-10 w-10 place-items-center border border-border lg:hidden" aria-label="Open menu" data-testid="mobile-menu-button">
                <Menu className="h-5 w-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 bg-background" data-testid="mobile-menu">
              <SheetTitle className="font-display text-3xl">Menu</SheetTitle>
              <div className="mt-8 flex flex-col gap-5">
                {LINKS.map((l) => (
                  <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="font-display text-3xl hover:text-primary">{l.label}</a>
                ))}
                <Link to="/member" onClick={() => setOpen(false)} className="font-display text-3xl hover:text-primary" data-testid="mobile-member-link">Member Area</Link>
                <Link to="/register" onClick={() => setOpen(false)} className="mt-4 bg-primary px-5 py-3 text-center font-bold uppercase tracking-wider text-primary-foreground" data-testid="mobile-register-button">Register Now</Link>
                <Link to="/admin/login" onClick={() => setOpen(false)} className="text-sm uppercase tracking-wider text-muted-foreground" data-testid="mobile-admin-link">Staff login</Link>
                <div className="mt-4 flex items-center justify-between border-t border-border pt-5 sm:hidden">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Dark / light</span>
                  <ThemeToggle testid="mobile-theme-toggle" />
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
};
