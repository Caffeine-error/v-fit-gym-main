import { registerPlugin } from "@capacitor/core";
import QRCode from "qrcode";

const TabletMessaging = registerPlugin("TabletMessaging");

export const getTabletNotificationSettings = () => TabletMessaging.getStatus();

export const saveTabletNotificationSettings = (settings) => TabletMessaging.saveSettings(settings);

export const sendTabletCheckinSms = (member) => TabletMessaging.sendCheckinSms({ member });

export async function sendTabletRegistrationMessages(member, channels = {}) {
  const qrDataUrl = await QRCode.toDataURL(`VFIT:${member.qr_token}`, {
    errorCorrectionLevel: "H",
    margin: 2,
    width: 720,
    color: { dark: "#000000", light: "#FFFFFF" },
  });
  const qrPngBase64 = qrDataUrl.split(",")[1] || "";
  const stage = channels.stage || (member.status === "active" ? "activation" : "registration");
  return TabletMessaging.sendRegistration({ member, qrPngBase64, ...channels, stage });
}
