const STYLES = {
  active: "bg-primary text-primary-foreground",
  pending: "bg-warn text-black",
  expired: "bg-secondary text-muted-foreground border border-border",
};

export const StatusBadge = ({ status, testid, expiringSoon = false }) => (
  <span className={`inline-block px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${STYLES[status] || STYLES.expired}`} data-testid={testid}>
    {status === "pending" ? "Pending payment" : status}
    {status === "active" && expiringSoon && <span className="ml-1 inline-grid h-4 w-4 place-items-center border border-warn bg-warn text-[11px] leading-none text-black" title="Membership expires within 7 days" aria-label="Membership expires within 7 days">!</span>}
  </span>
);
