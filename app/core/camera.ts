/**
 * A still from the front camera (about 480 px, JPEG), or null when the camera isn't there or says no. Used by the
 * private space's photo at every PIN and by the activity log's photo at every open (approved 9 Dec 2026).
 */
import { config } from "./firebase.ts";

export async function frontPhoto(px = 480): Promise<string | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 } }, audio: false });
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.srcObject = stream;
    await v.play();
    await new Promise((r) => setTimeout(r, 350));   // a moment for the exposure
    const k = Math.min(1, px / Math.max(v.videoWidth || px, v.videoHeight || px)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((v.videoWidth || px) * k)); c.height = Math.max(1, Math.round((v.videoHeight || px * 0.75) * k));
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.6);
  } catch (e) {
    if (config().emulators) console.info("camera: no photo", e);
    return null;
  } finally { stream?.getTracks().forEach((t) => t.stop()); }
}
