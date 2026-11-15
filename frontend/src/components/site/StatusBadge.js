const STYLES = {
  active: "bg-primary text-primary-foreground",
  pending: "bg-warn text-black",
  expired: "bg-secondary text-muted-foreground border border-border",
};

export const StatusBadge = ({ status, testid }) => (
  <span className={`inline-block px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${STYLES[status] || STYLES.expired}`} data-testid={testid}>
    {status === "pending" ? "Pending payment" : status}
  </span>
);
