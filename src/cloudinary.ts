type CloudinaryResourceType = "image" | "video";

type CloudinaryUploadResponse = {
  secure_url?: string;
  error?: { message?: string };
};

const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim();

export async function uploadMedia(
  media: Blob,
  resourceType: CloudinaryResourceType,
  folder: string,
  fileName: string,
): Promise<string> {
  if (!cloudName || !uploadPreset) {
    throw new Error("Cloudinary is not configured. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET to the app environment.");
  }

  const form = new FormData();
  form.append("file", media, fileName);
  form.append("upload_preset", uploadPreset);
  form.append("folder", `just-us/${folder}`);

  let response: Response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`, {
      method: "POST",
      body: form,
    });
  } catch {
    throw new Error("Could not reach Cloudinary. Check your connection and try the upload again.");
  }

  let result: CloudinaryUploadResponse;
  try {
    result = await response.json() as CloudinaryUploadResponse;
  } catch {
    throw new Error("Cloudinary returned an unreadable response. Please try the upload again.");
  }
  if (!response.ok) {
    throw new Error(result.error?.message || `Cloudinary upload failed (${response.status}). Check the upload preset and allowed formats.`);
  }
  if (!result.secure_url || !result.secure_url.startsWith("https://")) {
    throw new Error("Cloudinary did not return a secure media URL.");
  }
  return result.secure_url;
}
