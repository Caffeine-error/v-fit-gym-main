package com.vfitgym.management;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;
import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;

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
import javax.mail.internet.MimeMessage;

/** Daily tablet-local email/SMS reminders for memberships approaching expiry. */
public final class ExpiryReminderWorker extends Worker {
    private static final String DB_NAME = "vfit_gym_tabletSQLite.db";
    private static final String KEY_ALIAS = "vfit.tablet.messaging.config.v1";
    private static final String PREFS = "vfit_tablet_messaging";
    private static final String CONFIG_KEY = "encrypted_config";
    private static final String TEXTBEE_URL = "https://api.textbee.dev/api/v1/gateway/send-sms";
    private static final Object RUN_LOCK = new Object();

    public ExpiryReminderWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        synchronized (RUN_LOCK) {
            try {
                return processMembers();
            } catch (Exception error) {
                android.util.Log.e("VFitExpiryReminder", "Expiry reminder run failed", error);
                return Result.retry();
            }
        }
    }

    private Result processMembers() throws Exception {
        Context context = getApplicationContext();
        java.io.File file = context.getDatabasePath(DB_NAME);
        if (!file.exists()) return Result.success();

        List<MemberRow> members = new ArrayList<>();
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getAbsolutePath(), null, SQLiteDatabase.OPEN_READWRITE);
             Cursor cursor = db.rawQuery("SELECT id, data FROM members", null)) {
            db.execSQL("PRAGMA busy_timeout=5000");
            while (cursor.moveToNext()) members.add(new MemberRow(cursor.getString(0), new JSONObject(cursor.getString(1))));
        }

        JSONObject config = readConfig(context);
        boolean anyFailure = false;
        for (MemberRow row : members) {
            JSONObject member = row.data;
            if (member.optBoolean("sample", false) || member.optBoolean("is_sample", false)) continue;
            if (!"active".equalsIgnoreCase(member.optString("status", ""))) continue;
            String endDate = member.optString("end_date", "").trim();
            if (endDate.isEmpty()) continue;
            long daysLeft = daysBetween(todayManila(), endDate);
            String stage = daysLeft <= 0 ? "expiry_notice" : (daysLeft <= 3 ? "expiry_3day" : null);
            if (stage == null) continue;
            JSONObject statuses = member.optJSONObject("notification_statuses");
            if (statuses == null) statuses = new JSONObject();
            JSONObject stageStatus = statuses.optJSONObject(stage);
            if (stageStatus == null) stageStatus = new JSONObject();

            String email = member.optString("email", "").trim();
            String emailState = stageStatus.optString("email", email.isEmpty() ? "not requested" : "queued");
            if (!isDone("email", emailState)) {
                if (email.isEmpty()) {
                    stageStatus.put("email", "not requested");
                } else if (config.optString("gmailAddress", "").isEmpty() || config.optString("gmailAppPassword", "").isEmpty()) {
                    stageStatus.put("email", "not configured");
                } else {
                    try {
                        sendEmail(config, member, stage, endDate, daysLeft);
                        stageStatus.put("email", "sent");
                    } catch (Exception error) {
                        stageStatus.put("email", "failed: " + safeMessage(error));
                        anyFailure = true;
                    }
                }
            }

            boolean smsConsented = member.optBoolean("sms_consent", false);
            String smsState = stageStatus.optString("sms", smsConsented ? "queued" : "not requested");
            if (!isDone("sms", smsState)) {
                if (!smsConsented || member.optString("mobile", "").trim().isEmpty()) {
                    stageStatus.put("sms", "not requested");
                } else if (config.optString("textbeeApiKey", "").isEmpty()) {
                    stageStatus.put("sms", "not configured");
                } else {
                    try {
                        sendSms(config, member, stage, endDate, daysLeft);
                        stageStatus.put("sms", "accepted");
                    } catch (Exception error) {
                        stageStatus.put("sms", "failed: " + safeMessage(error));
                        anyFailure = true;
                    }
                }
            }

            statuses.put(stage, stageStatus);
            member.put("notification_statuses", statuses);
            try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getAbsolutePath(), null, SQLiteDatabase.OPEN_READWRITE)) {
                db.execSQL("PRAGMA busy_timeout=5000");
                db.execSQL("UPDATE members SET data = ? WHERE id = ?", new Object[] { member.toString(), row.id });
            }
        }
        return anyFailure ? Result.retry() : Result.success();
    }

    private static boolean isDone(String channel, String status) {
        return "sent".equals(status) || "not requested".equals(status)
                || ("sms".equals(channel) && "accepted".equals(status));
    }

    private static String todayManila() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Manila"));
        return format.format(new Date());
    }

    private static long daysBetween(String today, String endDate) throws Exception {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setLenient(false);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Manila"));
        Date start = format.parse(today);
        Date end = format.parse(endDate);
        if (start == null || end == null) throw new IllegalArgumentException("Invalid membership end date");
        return TimeUnit.MILLISECONDS.toDays(end.getTime() - start.getTime());
    }

    private static JSONObject readConfig(Context context) throws Exception {
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String encrypted = preferences.getString(CONFIG_KEY, "");
        if (encrypted.isEmpty()) return new JSONObject();
        byte[] packed = Base64.decode(encrypted, Base64.NO_WRAP);
        if (packed.length <= 12) return new JSONObject();
        byte[] iv = new byte[12];
        System.arraycopy(packed, 0, iv, 0, iv.length);
        byte[] cipherText = new byte[packed.length - iv.length];
        System.arraycopy(packed, iv.length, cipherText, 0, cipherText.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, encryptionKey(), new GCMParameterSpec(128, iv));
        return new JSONObject(new String(cipher.doFinal(cipherText), StandardCharsets.UTF_8));
    }

    private static SecretKey encryptionKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) keyStore.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }

    private static void sendEmail(JSONObject config, JSONObject member, String stage, String endDate, long daysLeft) throws Exception {
        String sender = config.getString("gmailAddress");
        String password = config.getString("gmailAppPassword");
        Properties properties = new Properties();
        properties.put("mail.smtp.host", "smtp.gmail.com");
        properties.put("mail.smtp.port", "587");
        properties.put("mail.smtp.auth", "true");
        properties.put("mail.smtp.starttls.enable", "true");
        properties.put("mail.smtp.starttls.required", "true");
        properties.put("mail.smtp.connectiontimeout", "15000");
        properties.put("mail.smtp.timeout", "20000");
        properties.put("mail.smtp.writetimeout", "20000");
        Session session = Session.getInstance(properties, new Authenticator() {
            @Override protected PasswordAuthentication getPasswordAuthentication() {
                return new PasswordAuthentication(sender, password);
            }
        });
        boolean expired = "expiry_notice".equals(stage);
        String subject = expired ? "V-Fit Gym membership expiry notice · " : "V-Fit Gym membership expiring soon · ";
        MimeMessage message = new MimeMessage(session);
        message.setFrom(new InternetAddress(sender, "V-Fit Gym Danao"));
        message.setRecipients(Message.RecipientType.TO, InternetAddress.parse(member.getString("email"), false));
        message.setSubject(subject + member.optString("ref_code", ""), "UTF-8");
        String greeting = escape(member.optString("name", "Member"));
        String detail = expired
                ? (daysLeft == 0 ? "Your membership expires today." : "Your membership expired on " + escape(endDate) + ".")
                : "Your membership expires in " + daysLeft + (daysLeft == 1 ? " day." : " days.");
        String html = "<html><body style=\"font-family:Arial,sans-serif;color:#161616\"><h2>V-Fit Gym membership "
                + (expired ? "expiry notice" : "ending soon") + "</h2><p>Hi " + greeting + ",</p><p>" + detail
                + "</p><p><b>Reference:</b> " + escape(member.optString("ref_code", ""))
                + "<br><b>Plan:</b> " + escape(member.optString("plan_name", "Membership"))
                + "<br><b>Valid until:</b> " + escape(endDate)
                + "</p><p>Please contact or visit V-Fit Gym Danao to renew your membership.</p></body></html>";
        message.setContent(html, "text/html; charset=UTF-8");
        Transport.send(message);
    }

    private static void sendSms(JSONObject config, JSONObject member, String stage, String endDate, long daysLeft) throws Exception {
        String mobile = member.optString("mobile", "").replaceAll("\\D", "");
        if (mobile.startsWith("0") && mobile.length() == 11) mobile = "+63" + mobile.substring(1);
        else if (mobile.startsWith("63") && mobile.length() == 12) mobile = "+" + mobile;
        if (!mobile.startsWith("+")) throw new IllegalArgumentException("Mobile number must use a Philippine number format");
        boolean expired = "expiry_notice".equals(stage);
        String message = expired
                ? (daysLeft == 0 ? "expires today" : "expired on " + endDate)
                : "expires in " + daysLeft + (daysLeft == 1 ? " day" : " days");
        message = "V-Fit Gym: Hi " + member.optString("name", "Member") + ", your "
                + member.optString("plan_name", "membership") + " " + message + ". Ref "
                + member.optString("ref_code", "") + ". Visit the gym to renew.";
        JSONObject payload = new JSONObject();
        payload.put("recipients", new JSONArray().put(mobile));
        payload.put("message", message);
        HttpURLConnection connection = (HttpURLConnection) new URL(TEXTBEE_URL).openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            connection.setRequestProperty("x-api-key", config.getString("textbeeApiKey"));
            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int responseCode = connection.getResponseCode();
            if (responseCode < 200 || responseCode >= 300) {
                String response = readStream(connection.getErrorStream());
                throw new IllegalStateException("TextBee returned HTTP " + responseCode + ": " + response);
            }
        } finally {
            connection.disconnect();
        }
    }

    private static String readStream(InputStream input) throws Exception {
        if (input == null) return "";
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            int read;
            while ((read = stream.read(buffer)) != -1) output.write(buffer, 0, read);
            return output.toString("UTF-8");
        }
    }

    private static String safeMessage(Exception error) {
        String message = error.getMessage();
        if (message == null || message.isEmpty()) return "delivery failed";
        return message.length() > 160 ? message.substring(0, 160) : message;
    }

    private static String escape(String value) {
        return value == null ? "" : value.replace("&", "&amp;").replace("<", "&lt;")
                .replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    private static final class MemberRow {
        final String id;
        final JSONObject data;
        MemberRow(String id, JSONObject data) { this.id = id; this.data = data; }
    }
}
