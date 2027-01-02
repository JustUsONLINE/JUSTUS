import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Check, LoaderCircle, MapPin, Phone, Plus, ShieldCheck, Store, Trash2, Upload } from "lucide-react";
import { deletePickupApi, getPickupApi, requestPickupApi } from "./pickupLineApi";
import type { SurpriseVendorProfile } from "./surpriseStandTypes";
import { uploadMedia } from "./cloudinary";
import "./SurpriseStand.css";

type VendorForm = {
  id: string;
  brandName: string;
  location: string;
  productsAndServices: string;
  phoneNumber: string;
  whatsappNumber: string;
  profileImage: string;
  status: "draft" | "published";
  verified: boolean;
  tested: boolean;
  contractAgreed: boolean;
};

const emptyForm: VendorForm = {
  id: "",
  brandName: "",
  location: "",
  productsAndServices: "",
  phoneNumber: "",
  whatsappNumber: "",
  profileImage: "",
  status: "draft",
  verified: false,
  tested: false,
  contractAgreed: false,
};

function toForm(vendor: SurpriseVendorProfile): VendorForm {
  return {
    id: vendor.id,
    brandName: vendor.brandName,
    location: vendor.location,
    productsAndServices: vendor.productsAndServices,
    phoneNumber: vendor.phoneNumber,
    whatsappNumber: vendor.whatsappNumber,
    profileImage: vendor.profileImage,
    status: vendor.status,
    verified: vendor.verified,
    tested: vendor.tested,
    contractAgreed: vendor.contractAgreed,
  };
}

export default function SurpriseVendorsAdmin({ refresh }: { refresh: number }) {
  const [vendors, setVendors] = useState<SurpriseVendorProfile[]>([]);
  const [form, setForm] = useState<VendorForm>(emptyForm);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    getPickupApi<{ vendors: SurpriseVendorProfile[] }>("/api/admin/surprise-vendors", true)
      .then((result) => { if (active) setVendors(result.vendors); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load vendor profiles."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(form.profileImage);
      return;
    }
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [form.profileImage, imageFile]);

  const update = <K extends keyof VendorForm>(field: K, value: VendorForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) {
      setError("Choose a JPEG, PNG or WebP profile image under 8 MB.");
      event.target.value = "";
      return;
    }
    setError("");
    setImageFile(file);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const profileImage = imageFile
        ? await uploadMedia(imageFile, "image", "surprise-stand/vendors", `vendor-${crypto.randomUUID()}`)
        : form.profileImage;
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        brandName: form.brandName.trim(),
        location: form.location.trim(),
        productsAndServices: form.productsAndServices.trim(),
        phoneNumber: form.phoneNumber.trim(),
        whatsappNumber: form.whatsappNumber.replace(/\D/g, ""),
        profileImage,
        status: form.status,
        verified: form.verified,
        tested: form.tested,
        contractAgreed: form.contractAgreed,
      };
      const result = await requestPickupApi<{ vendor: SurpriseVendorProfile }>("/api/admin/surprise-vendors", payload);
      setVendors((current) => [result.vendor, ...current.filter((vendor) => vendor.id !== result.vendor.id)]);
      setForm(toForm(result.vendor));
      setImageFile(null);
      setNotice(result.vendor.status === "published" ? `${result.vendor.brandName} is live in Surprise Stand.` : "Vendor profile saved as a draft.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this vendor profile.");
    } finally {
      setSaving(false);
    }
  };

  const startNew = () => {
    setForm(emptyForm);
    setImageFile(null);
    setError("");
    setNotice("");
  };

  const removeVendor = async (vendor: SurpriseVendorProfile) => {
    if (!window.confirm(`Permanently delete ${vendor.brandName} from Surprise Stand?`)) return;
    setDeletingId(vendor.id);
    setError("");
    setNotice("");
    try {
      await deletePickupApi<{ id: string; status: "deleted" }>(`/api/admin/surprise-vendors/${encodeURIComponent(vendor.id)}`);
      setVendors((current) => current.filter((item) => item.id !== vendor.id));
      if (form.id === vendor.id) {
        setForm(emptyForm);
        setImageFile(null);
      }
      setNotice(`${vendor.brandName} was deleted from Surprise Stand.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this vendor profile.");
    } finally {
      setDeletingId("");
    }
  };

  return <section className="admin-vendor-layout">
    <section className="admin-panel admin-glass admin-vendor-editor">
      <div className="admin-vendor-heading">
        <div><h2><Store size={19} /> {form.id ? "Edit vendor profile" : "Add a vendor"}</h2><p>Only publish vendors after the business, service and agreement checks are complete.</p></div>
        <button type="button" className="admin-small-button" onClick={startNew}><Plus size={14} /> New profile</button>
      </div>
      {error && <p className="admin-alert" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      <form className="admin-vendor-form" onSubmit={(event) => void save(event)}>
        <label className="admin-vendor-image" htmlFor="surprise-vendor-image">
          {imagePreview ? <img src={imagePreview} alt="Vendor profile preview" /> : <span><Upload size={21} /> Add profile photo</span>}
          <input id="surprise-vendor-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} />
        </label>
        <label>Shop or brand name<input value={form.brandName} onChange={(event) => update("brandName", event.target.value)} maxLength={80} required /></label>
        <label>Location<input value={form.location} onChange={(event) => update("location", event.target.value)} maxLength={120} placeholder="City, region" required /></label>
        <label className="admin-vendor-wide">What they offer<textarea value={form.productsAndServices} onChange={(event) => update("productsAndServices", event.target.value)} maxLength={600} rows={4} placeholder="Gift boxes, flowers, cakes, delivery areas…" required /></label>
        <label>Phone number<input type="tel" inputMode="tel" value={form.phoneNumber} onChange={(event) => update("phoneNumber", event.target.value)} maxLength={25} placeholder="+233 20 000 0000" required /></label>
        <label>WhatsApp number<input type="tel" inputMode="tel" value={form.whatsappNumber} onChange={(event) => update("whatsappNumber", event.target.value)} maxLength={25} placeholder="233200000000" required /><small>Include country code; spaces and symbols are removed when saved.</small></label>
        <label>Listing status<select value={form.status} onChange={(event) => update("status", event.target.value as VendorForm["status"])}><option value="draft">Draft · hidden</option><option value="published">Published · public</option></select></label>
        <fieldset className="admin-vendor-checks admin-vendor-wide">
          <legend>Vetting checks · required before publishing</legend>
          <label><input type="checkbox" checked={form.verified} onChange={(event) => update("verified", event.target.checked)} /> Business and identity verified</label>
          <label><input type="checkbox" checked={form.tested} onChange={(event) => update("tested", event.target.checked)} /> Service has been tested</label>
          <label><input type="checkbox" checked={form.contractAgreed} onChange={(event) => update("contractAgreed", event.target.checked)} /> Signed agreement is on file</label>
        </fieldset>
        <div className="admin-vendor-form-actions admin-vendor-wide">
          {loading && <span className="admin-vendor-loading"><LoaderCircle size={15} className="admin-spin" /> Loading vendor records…</span>}
          <button type="submit" className="admin-pink-button" disabled={saving || loading}>{saving ? <LoaderCircle size={16} className="admin-spin" /> : <Check size={16} />} Save vendor profile</button>
        </div>
      </form>
    </section>

    <section className="admin-panel admin-glass admin-vendor-inventory">
      <h2><ShieldCheck size={19} /> Vendor inventory <small>{vendors.length} profile{vendors.length === 1 ? "" : "s"}</small></h2>
      {loading ? <p className="admin-empty"><LoaderCircle size={16} className="admin-spin" /> Loading profiles…</p> : vendors.length ? <div className="admin-vendor-list">
        {vendors.map((vendor) => <article key={vendor.id} className="admin-vendor-row">
          {vendor.profileImage ? <img src={vendor.profileImage} alt="" /> : <span className="admin-vendor-placeholder"><Store size={18} /></span>}
          <div className="admin-vendor-row-copy"><strong>{vendor.brandName}</strong><span><MapPin size={13} /> {vendor.location}</span><span><Phone size={13} /> {vendor.phoneNumber}</span><small>{vendor.status === "published" ? "Published" : "Draft"} · {[
            vendor.verified && "Verified", vendor.tested && "Tested", vendor.contractAgreed && "Agreement on file",
          ].filter(Boolean).join(" · ") || "Vetting incomplete"}</small></div>
          <div className="admin-vendor-row-actions">
            <button type="button" className="admin-small-button" onClick={() => { setForm(toForm(vendor)); setImageFile(null); setError(""); setNotice(""); }}>Edit</button>
            <button type="button" className="admin-small-button admin-danger-button" disabled={Boolean(deletingId)} onClick={() => void removeVendor(vendor)} aria-label={`Delete ${vendor.brandName}`} title={`Delete ${vendor.brandName}`}>
              {deletingId === vendor.id ? <LoaderCircle size={13} className="admin-spin" /> : <><Trash2 size={13} /> Delete</>}
            </button>
          </div>
        </article>)}
      </div> : <p className="admin-empty">No vendor profiles yet. Add one above to get started.</p>}
    </section>
  </section>;
}
