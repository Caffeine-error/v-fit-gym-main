import { useEffect, useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { Eraser } from "lucide-react";

export const SignaturePad = ({ onChange, invalid }) => {
  const wrap = useRef(null);
  const pad = useRef(null);
  const [width, setWidth] = useState(280);

  useEffect(() => {
    const measure = () => wrap.current && setWidth(wrap.current.clientWidth);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const clear = () => {
    pad.current?.clear();
    onChange("");
  };

  return (
    <div>
      <div ref={wrap} className={`relative border-2 border-dashed bg-white ${invalid ? "border-warn" : "border-input"}`} data-testid="signature-pad">
        <SignatureCanvas
          ref={pad}
          penColor="#0b0f0e"
          canvasProps={{ width, height: width < 360 ? 140 : 180, className: "block touch-none", "aria-label": "Signature pad" }}
          onEnd={() => onChange(pad.current.isEmpty() ? "" : pad.current.toDataURL("image/png"))}
        />
        <span className="pointer-events-none absolute bottom-3 left-4 right-4 border-t border-neutral-300 pt-1 text-[10px] uppercase tracking-widest text-neutral-500">Sign above the line</span>
      </div>
      <button type="button" onClick={clear} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-primary" data-testid="signature-clear-button">
        <Eraser className="h-3.5 w-3.5" /> Clear signature
      </button>
    </div>
  );
};
