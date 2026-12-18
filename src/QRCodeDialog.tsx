import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, LoaderCircle, QrCode, X } from "lucide-react";
import QRCode from "qrcode";
import type { Proposal } from "./types";

type Props = {
  proposal: Proposal;
  url: string;
  onClose: () => void;
};

export default function QRCodeDialog({ proposal, url, onClose }: Props) {
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setImage("");
    setError("");
    QRCode.toDataURL(url, {
      errorCorrectionLevel: "H",
      margin: 4,
      width: 2048,
      color: { dark: "#102b46", light: "#ffffff" },
    }).then((dataUrl) => {
      if (active) setImage(dataUrl);
    }).catch(() => {
      if (active) setError("Could not generate the QR code. Please try again.");
    });
    return () => { active = false; };
  }, [url]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  const saveImage = async () => {
    if (!image || busy) return;
    setBusy(true);
    setError("");
    try {
      const blob = await (await fetch(image)).blob();
      const file = new File([blob], `${proposal.slug || "link"}-qr.png`, { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `QR code for ${proposal.title || "your link"}` });
      } else {
        const downloadUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = downloadUrl;
        anchor.download = file.name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      }
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError("The QR image could not be saved. Try again or use your browser’s share menu.");
      }
    } finally {
      setBusy(false);
    }
  };

  return createPortal(<div className="qr-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="qr-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-dialog-title">
      <header className="qr-dialog-header">
        <div><span className="qr-dialog-icon"><QrCode size={18} /></span><div><h2 id="qr-dialog-title">Link QR code</h2><p>{proposal.title || "Published experience"}</p></div></div>
        <button type="button" className="qr-close" onClick={onClose} aria-label="Close QR code dialog"><X size={19} /></button>
      </header>
      <div className="qr-dialog-content">
        <div className="qr-image-frame" aria-live="polite">
          {image ? <img src={image} alt={`QR code linking to ${url}`} /> : error ? <p className="qr-error">{error}</p> : <LoaderCircle className="spin" size={24} />}
        </div>
        <p className="qr-link">{url}</p>
        <p className="qr-resolution">High-resolution PNG · 2048 × 2048 px</p>
        {error && image && <p className="qr-error" role="alert">{error}</p>}
        <button type="button" className="button-primary qr-save" onClick={() => void saveImage()} disabled={!image || busy}>
          {busy ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
          Save QR PNG
        </button>
      </div>
    </section>
  </div>, document.body);
}