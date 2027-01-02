export type SurpriseVendorProfile = {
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
  createdAt: string | null;
  updatedAt: string | null;
};

export type PublicSurpriseVendor = Pick<
  SurpriseVendorProfile,
  "id" | "brandName" | "location" | "productsAndServices" | "phoneNumber" | "whatsappNumber" | "profileImage"
>;
