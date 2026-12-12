package in.kp.akhilavrutta;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Delivered ✓✓ in private chats (approved mockup, 12 Dec 2026): the server sends a silent "receipt" with each
 * notification; this answers it from the background, even when the app is closed, so the sender sees two ticks.
 * It sends back only the one-time code it was given: nothing from the phone, no message, no account.
 * Notifications themselves are unchanged (Android shows them as before).
 */
public class AvMessagingService extends FirebaseMessagingService {
    private static final Pattern CODE = Pattern.compile("^[A-Za-z0-9_-]{20,40}$");
    private static final Pattern KEY = Pattern.compile("^[A-Za-z0-9]{10,40}_[A-Za-z0-9_-]{6,128}$");

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        Map<String, String> d = msg.getData();
        if (!"rcpt".equals(d.get("t"))) return;
        String code = d.get("r"), key = d.get("k"), url = d.get("u");
        if (code == null || key == null || url == null || !CODE.matcher(code).matches() || !KEY.matcher(key).matches()) return;
        // only our own function's address
        if (!url.startsWith("https://") || !(url.matches("^https://asia-south1-[a-z0-9-]+\\.cloudfunctions\\.net/pvRcpt$"))) return;
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            byte[] body = ("{\"k\":\"" + key + "\",\"r\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8);
            try (OutputStream o = c.getOutputStream()) { o.write(body); }
            c.getResponseCode();
        } catch (Exception ignored) {
            // no connection now: the sender sees ✓✓ once this phone opens the app instead
        } finally {
            if (c != null) c.disconnect();
        }
    }

    @Override
    public void onNewToken(String token) {
        // the app sends its token when it next opens (Settings › Notifications), as before
    }
}
