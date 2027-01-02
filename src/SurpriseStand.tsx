import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, BadgeCheck, LoaderCircle, MapPin, MessageCircle, Phone, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { getPublicPickupApi } from "./pickupLineApi";
import type { PublicSurpriseVendor } from "./surpriseStandTypes";
import "./SurpriseStand.css";

export default function SurpriseStand({ embedded = false }: { embedded?: boolean }) {
  const [vendors, setVendors] = useState<PublicSurpriseVendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadVendors = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getPublicPickupApi<{ vendors: PublicSurpriseVendor[] }>("/api/surprise-stand/vendors");
      setVendors(result.vendors);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load vendor profiles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadVendors(); }, [loadVendors]);

  return <main className={`surprise-stand-page${embedded ? " surprise-stand-embedded" : ""}`}>
    <div className="surprise-stand-orb surprise-stand-orb-one" aria-hidden="true" />
    <div className="surprise-stand-orb surprise-stand-orb-two" aria-hidden="true" />
    <div className="surprise-stand-orb surprise-stand-orb-three" aria-hidden="true" />
    {!embedded && <header className="surprise-stand-topbar">
      <Link to="/" className="surprise-stand-brand"><img src="/LOGO.png" alt="Just us" /><span>Thoughtful surprises, made personal.</span></Link>
      <nav aria-label="Main navigation">
        <Link to="/" className="surprise-stand-back"><ArrowLeft size={15} /> Back home</Link>
        <Link to="/login" className="surprise-stand-account">My studio <ArrowUpRight size={14} /></Link>
      </nav>
    </header>}
    <div className="surprise-stand-content">
      <header className="surprise-stand-hero">
        <p className="surprise-stand-eyebrow">THE SURPRISE STAND</p>
        <h1>Make their day<br /><span>a little more unforgettable.</span></h1>
        <div className="surprise-stand-trust"><ShieldCheck size={17} /><span>Every profile shown here is reviewed, service-tested and under agreement with Just us.</span></div>
      </header>

      <section className="surprise-stand-listing" aria-label="Verified surprise vendors">
        <div className="surprise-stand-section-heading"><span className="surprise-stand-count">{vendors.length} {vendors.length === 1 ? "vendor" : "vendors"}</span></div>
        {loading ? <div className="surprise-stand-state"><LoaderCircle size={23} className="surprise-stand-spin" /><p>Finding your surprise specialists…</p></div>
          : error ? <div className="surprise-stand-state surprise-stand-error" role="alert"><p>{error}</p><button type="button" onClick={() => void loadVendors()}><RefreshCw size={15} /> Try again</button></div>
            : vendors.length ? <div className="surprise-stand-grid">
              {vendors.map((vendor) => <article className="surprise-vendor-card" key={vendor.id}>
                <div className="surprise-vendor-photo"><img src={vendor.profileImage} alt={`${vendor.brandName} profile`} loading="lazy" /><span><BadgeCheck size={14} /> Verified partner</span></div>
                <div className="surprise-vendor-details">
                  <div className="surprise-vendor-title"><h3>{vendor.brandName}</h3><p><MapPin size={15} />{vendor.location}</p></div>
                  <p className="surprise-vendor-offerings">{vendor.productsAndServices}</p>
                  <a className="surprise-vendor-phone" href={`tel:${vendor.phoneNumber.replace(/[^\d+]/g, "")}`}><Phone size={15} /><span>{vendor.phoneNumber}</span></a>
                  <a className="surprise-vendor-whatsapp" href={`https://wa.me/${vendor.whatsappNumber}`} target="_blank" rel="noopener noreferrer">
                    <MessageCircle size={17} /><span>Chat on WhatsApp</span><ArrowUpRight size={15} />
                  </a>
                </div>
              </article>)}
            </div> : <div className="surprise-stand-empty"><div><Sparkles size={24} /></div><h3>The stand is getting ready.</h3><p>We’re bringing trusted, service-tested surprise partners on board. Check back soon to find someone who can make your idea happen.</p></div>}
      </section>
      <p className="surprise-stand-footnote">Vendors are independently operated. Confirm availability and delivery details directly with each vendor before placing an order.</p>
    </div>
  </main>;
}
