package com.vfitgym.management;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Properties;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.mail.Authenticator;
import javax.mail.Message;
import javax.mail.PasswordAuthentication;
import javax.mail.Session;
import javax.mail.Transport;
import javax.mail.internet.InternetAddress;
import javax.mail.internet.MimeBodyPart;
import javax.mail.internet.MimeMessage;
import javax.mail.internet.MimeMultipart;
import javax.activation.DataHandler;
import javax.mail.util.ByteArrayDataSource;

@CapacitorPlugin(name = "TabletMessaging")
public class TabletMessagingPlugin extends Plugin {
    private static final String KEY_ALIAS = "vfit.tablet.messaging.config.v1";
    private static final String PREFS = "vfit_tablet_messaging";
    private static final String CONFIG_KEY = "encrypted_config";
    private static final String TEXTBEE_URL = "https://api.textbee.dev/api/v1/gateway/send-sms";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getStatus(PluginCall call) {
        try {
            JSONObject config = readConfig();
            JSObject result = new JSObject();
            result.put("gmailConfigured", !config.optString("gmailAddress", "").isEmpty() && !config.optString("gmailAppPassword", "").isEmpty());
            result.put("textbeeConfigured", !config.optString("textbeeApiKey", "").isEmpty());
            result.put("gmailAddress", config.optString("gmailAddress", ""));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read the encrypted notification settings.", error);
        }
    }

    @PluginMethod
    public void saveSettings(PluginCall call) {
        try {
            JSONObject config = readConfig();
            String gmailAddress = call.getString("gmailAddress", "").trim();
            String gmailAppPassword = call.getString("gmailAppPassword", "").replaceAll("\\s", "");
            String textbeeApiKey = call.getString("textbeeApiKey", "").trim();
            if (!gmailAddress.isEmpty()) config.put("gmailAddress", gmailAddress);
            if (!gmailAppPassword.isEmpty()) config.put("gmailAppPassword", gmailAppPassword);
            if (!textbeeApiKey.isEmpty()) config.put("textbeeApiKey", textbeeApiKey);
            if (call.getBoolean("clearGmail", false)) {
                config.remove("gmailAddress");
                config.remove("gmailAppPassword");
            }
            if (call.getBoolean("clearTextbee", false)) config.remove("textbeeApiKey");
            writeConfig(config);
            ExpiryReminderScheduler.schedule(getContext(), true);
            JSObject result = new JSObject();
            result.put("gmailConfigured", !config.optString("gmailAddress", "").isEmpty() && !config.optString("gmailAppPassword", "").isEmpty());
            result.put("textbeeConfigured", !config.optString("textbeeApiKey", "").isEmpty());
            result.put("gmailAddress", config.optString("gmailAddress", ""));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not save notification settings securely.", error);
        }
    }

    @PluginMethod
    public void sendRegistration(PluginCall call) {
        JSObject member = call.getObject("member");
        if (member == null) {
            call.reject("Registration details are missing.");
            return;
        }
        String qrPngBase64 = call.getString("qrPngBase64", "");
        boolean emailOnly = call.getBoolean("emailOnly", false);
        boolean smsOnly = call.getBoolean("smsOnly", false);
        String requestedStage = call.getString("stage", "registration");
        final String stage = "activation".equals(requestedStage) || "historical".equals(requestedStage)
                ? requestedStage : "registration";
        executor.execute(() -> {
            JSObject result = new JSObject();
            try {
                JSONObject config = readConfig();
                if (smsOnly) {
                    result.put("emailStatus", "not requested");
                } else if (member.getString("email", "").trim().isEmpty()) {
                    result.put("emailStatus", "not requested");
                } else if (config.optString("gmailAddress", "").isEmpty() || config.optString("gmailAppPassword", "").isEmpty()) {
                    result.put("emailStatus", "not configured");
                } else {
                    try {
                        sendGmail(config, member, qrPngBase64, stage);
                        result.put("emailStatus", "sent");
                    } catch (Exception error) {
                        result.put("emailStatus", "failed: " + safeMessage(error));
                    }
                }
                if (emailOnly || !member.getBoolean("sms_consent", false)) {
                    result.put("smsStatus", "not requested");
                } else if (config.optString("textbeeApiKey", "").isEmpty()) {
                    result.put("smsStatus", "not configured");
                } else {
                    try {
                        sendTextbee(config, member, stage);
                        result.put("smsStatus", "accepted");
                    } catch (Exception error) {
                        result.put("smsStatus", "failed: " + safeMessage(error));
                    }
                }
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Could not load the saved notification settings.", error);
            }
        });
    }

    @PluginMethod
    public void sendCheckinSms(PluginCall call) {
        JSObject member = call.getObject("member");
        if (member == null) {
            call.reject("Member details are missing.");
            return;
        }
        executor.execute(() -> {
            JSObject result = new JSObject();
            try {
                if (!member.getBoolean("sms_consent", false) || member.getString("mobile", "").trim().isEmpty()) {
                    result.put("smsStatus", "not requested");
                } else {
                    JSONObject config = readConfig();
                    if (config.optString("textbeeApiKey", "").isEmpty()) {
                        result.put("smsStatus", "not configured");
                    } else {
                        try {
                            sendTextbeeCheckin(config, member);
                            result.put("smsStatus", "accepted");
                        } catch (Exception error) {
                            result.put("smsStatus", "failed: " + safeMessage(error));
                        }
                    }
                }
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Could not load the saved TextBee settings.", error);
            }
        });
    }

    private void sendGmail(JSONObject config, JSObject member, String qrPngBase64, String stage) throws Exception {
        final String sender = config.getString("gmailAddress");
        final String password = config.getString("gmailAppPassword");
        Properties properties = new Properties();
        properties.put("mail.smtp.host", "smtp.gmail.com");
        properties.put("mail.smtp.port", "587");
        properties.put("mail.smtp.auth", "true");
        properties.put("mail.smtp.starttls.enable", "true");
        properties.put("mail.smtp.starttls.required", "true");
        properties.put("mail.smtp.connectiontimeout", "12000");
        properties.put("mail.smtp.timeout", "20000");
        properties.put("mail.smtp.writetimeout", "20000");
        Session session = Session.getInstance(properties, new Authenticator() {
            @Override
            protected PasswordAuthentication getPasswordAuthentication() {
                return new PasswordAuthentication(sender, password);
            }
        });
        MimeMessage mail = new MimeMessage(session);
        mail.setFrom(new InternetAddress(sender, "V-Fit Gym Danao"));
        mail.setRecipients(Message.RecipientType.TO, InternetAddress.parse(member.getString("email"), false));
        String subjectPrefix = "activation".equals(stage)
                ? "V-Fit Gym membership active · "
                : "historical".equals(stage) ? "V-Fit Gym member record · " : "V-Fit Gym registration pending payment · ";
        mail.setSubject(subjectPrefix + member.getString("ref_code"), "UTF-8");

        String html = buildEmailHtml(member, stage);
        MimeBodyPart htmlPart = new MimeBodyPart();
        htmlPart.setContent(html, "text/html; charset=UTF-8");
        MimeMultipart related = new MimeMultipart("related");
        related.addBodyPart(htmlPart);
        if (qrPngBase64 != null && !qrPngBase64.isEmpty()) {
            byte[] qrBytes = Base64.decode(qrPngBase64, Base64.DEFAULT);
            MimeBodyPart qrPart = new MimeBodyPart();
            qrPart.setDataHandler(new DataHandler(new ByteArrayDataSource(qrBytes, "image/png")));
            qrPart.setFileName("v-fit-member-qr.png");
            qrPart.setDisposition(MimeBodyPart.INLINE);
            qrPart.setHeader("Content-ID", "<member-qr>");
            related.addBodyPart(qrPart);
        }
        mail.setContent(related);
        Transport.send(mail);
    }

    private String buildEmailHtml(JSObject member, String stage) throws Exception {
        String qr = "<p>Your QR code is attached to this email.</p>";
        if (member.has("qr_token")) qr = "<p><img alt=\"Member QR code\" src=\"cid:member-qr\" style=\"width:240px;height:240px\"></p>" + qr;
        String emergency = member.has("emergency") && member.get("emergency") instanceof JSObject
                ? ((JSObject) member.get("emergency")).getString("contact_person", "") + " · " + ((JSObject) member.get("emergency")).getString("mobile", "")
                : "";
        boolean active = "activation".equals(stage);
        boolean historical = "historical".equals(stage);
        String statusHeading = historical ? "Previous membership recorded" : active ? "Membership active — payment confirmed" : "Registration received — payment pending";
        String statusText = historical
                ? "Your previous V-Fit Gym membership details have been recorded. The original payment and validity dates are listed below."
                : active
                    ? "Your payment has been confirmed and your V-Fit Gym membership is now active."
                    : "Your membership application has been recorded. Payment is still pending; please pay at the gym front desk to activate your membership.";
        String paymentRow = historical
                ? "<b>Amount recorded:</b> ₱" + member.optInt("total", 0) + "<br><b>Original registration/payment date:</b> " + escape(member.getString("registration_date", "")) + "<br><b>Valid from:</b> " + escape(member.getString("start_date", "")) + "<br><b>Valid until:</b> " + escape(member.getString("end_date", ""))
                : active
                    ? "<b>Amount paid:</b> ₱" + member.optInt("total", 0) + "<br><b>Valid from:</b> " + escape(member.getString("start_date", "")) + "<br><b>Valid until:</b> " + escape(member.getString("end_date", ""))
                    : "<b>Amount due:</b> ₱" + member.optInt("total", 0) + "<br><b>Payment:</b> Pay at the gym to activate your membership.";
        return "<!doctype html><html><body style=\"font-family:Arial,sans-serif;color:#161616\"><h1>" + statusHeading + "</h1>"
                + "<p>Hi " + escape(member.getString("name", "Member")) + ", " + statusText + "</p>"
                + "<p><b>Reference:</b> " + escape(member.getString("ref_code", "")) + "<br>"
                + "<b>Mobile:</b> " + escape(member.getString("mobile", "")) + "<br>"
                + "<b>Email:</b> " + escape(member.getString("email", "")) + "<br>"
                + "<b>Address:</b> " + escape(member.getString("address", "")) + "<br>"
                + "<b>Birthday:</b> " + escape(member.getString("birthday", "")) + "<br>"
                + "<b>Emergency contact:</b> " + escape(emergency) + "<br>"
                + "<b>Plan:</b> " + escape(member.getString("plan_name", "")) + (member.getBoolean("treadmill", false) ? " + Treadmill" : "") + "<br>"
                + paymentRow + "</p>"
                + qr + "<p>Keep this reference and QR code for check-in.</p></body></html>";
    }

    private void sendTextbee(JSONObject config, JSObject member, String stage) throws Exception {
        String mobile = member.getString("mobile", "").replaceAll("\\D", "");
        if (mobile.startsWith("0") && mobile.length() == 11) mobile = "+63" + mobile.substring(1);
        boolean active = "activation".equals(stage);
        String message = active
                ? "V-Fit Gym: Payment confirmed. Ref " + member.getString("ref_code", "") + " is ACTIVE until " + member.getString("end_date", "") + ". Show your QR at check-in."
                : "V-Fit Gym: Registration is pending payment. Ref " + member.getString("ref_code", "") + ", " + member.getString("plan_name", "Membership") + " ₱" + member.optInt("total", 0) + " due at the gym. Pay to activate.";
        sendTextbeeMessage(config, mobile, message);
    }

    private void sendTextbeeCheckin(JSONObject config, JSObject member) throws Exception {
        String mobile = member.getString("mobile", "").replaceAll("\\D", "");
        if (mobile.startsWith("0") && mobile.length() == 11) mobile = "+63" + mobile.substring(1);
        else if (mobile.startsWith("63") && mobile.length() == 12) mobile = "+" + mobile;
        else if (mobile.length() == 10 && mobile.startsWith("9")) mobile = "+63" + mobile;
        if (!mobile.startsWith("+")) throw new IllegalArgumentException("Mobile number must use a Philippine number format");
        String fullName = member.getString("name", "Member").trim();
        String firstName = fullName.isEmpty() ? "Member" : fullName.split("\\s+")[0];
        String message = "V-Fit Gym: Hi " + firstName + ", your check-in was recorded. Ref "
                + member.getString("ref_code", "") + ". Have a great workout!";
        sendTextbeeMessage(config, mobile, message);
    }

    private void sendTextbeeMessage(JSONObject config, String mobile, String message) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("recipients", new JSONArray().put(mobile));
        payload.put("message", message);
        HttpURLConnection connection = (HttpURLConnection) new URL(TEXTBEE_URL).openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(20000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            connection.setRequestProperty("x-api-key", config.getString("textbeeApiKey"));
            byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300 ? connection.getInputStream() : connection.getErrorStream();
            String response = readStream(stream);
            if (status < 200 || status >= 300) throw new IllegalStateException("TextBee returned HTTP " + status + ": " + response);
        } finally {
            connection.disconnect();
        }
    }

    private String readStream(InputStream input) throws Exception {
        if (input == null) return "";
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            int read;
            while ((read = stream.read(buffer)) != -1) output.write(buffer, 0, read);
            return output.toString("UTF-8");
        }
    }

    private String safeMessage(Exception error) {
        String text = error.getMessage();
        if (text == null || text.isEmpty()) return "delivery failed";
        return text.length() > 180 ? text.substring(0, 180) : text;
    }

    private String escape(String value) {
        return value == null ? "" : value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    private SecretKey encryptionKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) keyStore.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }

    private JSONObject readConfig() throws Exception {
        String encrypted = getContext().getSharedPreferences(PREFS, 0).getString(CONFIG_KEY, "");
        if (encrypted.isEmpty()) return new JSONObject();
        byte[] packed = Base64.decode(encrypted, Base64.NO_WRAP);
        byte[] iv = new byte[12];
        System.arraycopy(packed, 0, iv, 0, iv.length);
        byte[] cipherText = new byte[packed.length - iv.length];
        System.arraycopy(packed, iv.length, cipherText, 0, cipherText.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, encryptionKey(), new GCMParameterSpec(128, iv));
        return new JSONObject(new String(cipher.doFinal(cipherText), StandardCharsets.UTF_8));
    }

    private void writeConfig(JSONObject config) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, encryptionKey());
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(config.toString().getBytes(StandardCharsets.UTF_8));
        ByteArrayOutputStream packed = new ByteArrayOutputStream();
        packed.write(iv);
        packed.write(encrypted);
        getContext().getSharedPreferences(PREFS, 0).edit().putString(CONFIG_KEY, Base64.encodeToString(packed.toByteArray(), Base64.NO_WRAP)).apply();
    }
}
