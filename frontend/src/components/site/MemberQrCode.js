import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function MemberQrCode({ token, className = "" }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let current = true;
    setSrc("");
    if (token) QRCode.toDataURL(`VFIT:${token}`, { width: 512, margin: 1, errorCorrectionLevel: "M" })
      .then((dataUrl) => { if (current) setSrc(dataUrl); })
      .catch(() => { if (current) setSrc(""); });
    return () => { current = false; };
  }, [token]);

  return src
    ? <img src={src} alt="Member check-in QR code" className={className} data-testid="success-qr-image" />
    : <div className={`${className} grid place-items-center bg-white text-xs text-black`}>Preparing QR…</div>;
}
