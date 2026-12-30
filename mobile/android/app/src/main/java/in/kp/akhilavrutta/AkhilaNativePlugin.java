package in.kp.akhilavrutta;

import android.accounts.Account;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.ClipData;
import android.content.IntentFilter;
import android.content.IntentSender;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.fragment.app.FragmentActivity;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.common.api.Status;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.security.SecureRandom;
import java.util.concurrent.Executor;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Akhila Vrutta's own native side.
 *  googleSignIn  Android's Google account picker (Credential Manager) gives a Google ID token, which the web
 *                code turns into a Firebase sign-in. Google doesn't allow its sign-in page inside an app.
 *  googleAccess  a Google access token for one more permission (Drive's "files this app made"; for the owner's NPS, reading Gmail).
 *  bio*          a 32-byte secret kept encrypted under an Android Keystore key that only a strong fingerprint
 *                opens (never the phone's PIN), and that Android deletes when a fingerprint is added. The web
 *                code wraps the data key with this secret; the secret itself never leaves memory unencrypted.
 *  saveFile      a decrypted copy of a vault file into Downloads/Akhila Vrutta (Android 10 and newer).
 *  appCheckToken a Firebase App Check token from Google Play Integrity, for the web code's Firebase calls.
 *  billing*     Google Play purchases (Settings › Web & family): prices, buying, and what this Google account
 *                already bought. The functions check every purchase with Google Play and acknowledge it.
 *  epfo*         EPFO's own passbook site, hidden, for "Get from EPFO"; with site "nps", Protean's NPS site. The sign-in of each
 *                is kept under a fingerprint key of its own.
 *  shareFile     Android's share sheet for a decrypted copy, kept in the app's cache only until the next share
 *                or the next start.
 */
@CapacitorPlugin(name = "AkhilaNative", requestCodes = { AkhilaNativePlugin.AUTH_REQ, AkhilaNativePlugin.SMS_REQ })
public class AkhilaNativePlugin extends Plugin {
    private static final String KEY = "akhila_bio_v1";
    private static final String PREFS = "akhila_bio";
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    /* ---------- Google sign-in ---------- */

    @PluginMethod
    public void googleSignIn(PluginCall call) {
        String clientId = call.getString("serverClientId");
        if (clientId == null || clientId.isEmpty()) { call.reject("No Google client id", "config"); return; }
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(clientId).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CredentialManager cm = CredentialManager.create(getContext());
        cm.getCredentialAsync(getActivity(), request, new CancellationSignal(), ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override public void onResult(GetCredentialResponse r) {
                    Credential c = r.getCredential();
                    if (c instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                        try {
                            GoogleIdTokenCredential g = GoogleIdTokenCredential.createFrom(c.getData());
                            JSObject o = new JSObject();
                            o.put("idToken", g.getIdToken());
                            call.resolve(o);
                        } catch (Exception e) { call.reject("Couldn't read the Google sign-in", "error", e); }
                    } else call.reject("Unexpected sign-in type", "error");
                }
                @Override public void onError(@NonNull GetCredentialException e) {
                    call.reject(e.getMessage() == null ? "Sign-in didn't finish" : e.getMessage(), e instanceof GetCredentialCancellationException ? "cancelled" : "error");
                }
            });
    }

    /* ---------- access to one more Google permission (Drive) ---------- */

    static final int AUTH_REQ = 4711;
    private PluginCall authCall;

    /** A Google access token for `scope` on `account` (asks the first time, on Android's own screen). */
    @PluginMethod
    public void googleAccess(PluginCall call) {
        String scope = call.getString("scope"), account = call.getString("account");
        if (scope == null) { call.reject("No scope", "config"); return; }
        AuthorizationRequest.Builder b = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(scope)));
        if (account != null && !account.isEmpty()) b.setAccount(new Account(account, "com.google"));
        Identity.getAuthorizationClient(getActivity()).authorize(b.build())
            .addOnSuccessListener((AuthorizationResult r) -> {
                if (r.hasResolution() && r.getPendingIntent() != null) {
                    // `quiet` (the daily look for an NPS statement): nothing is asked when nobody tapped anything
                    if (Boolean.TRUE.equals(call.getBoolean("quiet", false))) { call.reject("Google wants to ask first", "ask"); return; }
                    authCall = call;
                    try {
                        getActivity().startIntentSenderForResult(r.getPendingIntent().getIntentSender(), AUTH_REQ, null, 0, 0, 0);
                    } catch (IntentSender.SendIntentException e) { authCall = null; call.reject("Couldn't ask for access", "error", e); }
                } else token(call, r);
            })
            .addOnFailureListener((e) -> call.reject(e.getMessage() == null ? "Google didn't give access" : e.getMessage(), "error", e));
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode == SMS_REQ) { smsCame(resultCode, data); return; }
        if (requestCode != AUTH_REQ || authCall == null) return;
        PluginCall call = authCall;
        authCall = null;
        if (resultCode != Activity.RESULT_OK) { call.reject("Cancelled", "cancelled"); return; }
        try { token(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(data)); }
        catch (Exception e) { call.reject("Google didn't give access", "error", e); }
    }

    /** Google said this token has ended: Android forgets its copy too, so the next googleAccess brings a new one. */
    @PluginMethod
    public void googleStale(PluginCall call) {
        final String t = call.getString("token", "");
        final Context c = getContext().getApplicationContext();
        new Thread(() -> { try { if (t != null && !t.isEmpty()) com.google.android.gms.auth.GoogleAuthUtil.clearToken(c, t); } catch (Exception ignored) { } call.resolve(); }).start();
    }

    private static void token(PluginCall call, AuthorizationResult r) {
        if (r.getAccessToken() == null) { call.reject("Google didn't give access", "error"); return; }
        JSObject o = new JSObject();
        o.put("accessToken", r.getAccessToken());
        call.resolve(o);
    }

    /* ---------- fingerprint key ---------- */

    @PluginMethod
    public void bioAvailable(PluginCall call) {
        JSObject o = new JSObject();
        o.put("available", BiometricManager.from(getContext()).canAuthenticate(STRONG) == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(o);
    }

    /* slot "": the app's unlock; "pv": the private space (4 Dec 2026), a key and secret of its own */
    private String slot = "";
    private String alias() { return slot.isEmpty() ? KEY : KEY + "_" + slot; }
    private SharedPreferences prefs() { return getContext().getSharedPreferences(slot.isEmpty() ? PREFS : PREFS + "_" + slot, Context.MODE_PRIVATE); }
    private void useSlot(PluginCall call) { String s = call.getString("slot", ""); slot = "pv".equals(s) ? "pv" : ""; }

    private static KeyStore keystore() throws Exception { KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null); return ks; }

    private SecretKey newKey() throws Exception {
        KeyStore ks = keystore();
        if (ks.containsAlias(alias())) ks.deleteEntry(alias());
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(alias(), KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(b.build());
        return kg.generateKey();
    }

    private void forget() {
        try { keystore().deleteEntry(alias()); } catch (Exception ignored) { }
        prefs().edit().clear().apply();
    }

    private interface OnCipher { void run(Cipher c) throws Exception; }

    private void prompt(PluginCall call, Cipher cipher, String subtitle, OnCipher done) {
        getActivity().runOnUiThread(() -> { try {
            Executor ex = ContextCompat.getMainExecutor(getContext());
            BiometricPrompt bp = new BiometricPrompt((FragmentActivity) getActivity(), ex, new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult r) {
                    try {
                        BiometricPrompt.CryptoObject co = r.getCryptoObject();
                        if (co == null || co.getCipher() == null) throw new Exception("no cipher");
                        done.run(co.getCipher());
                    } catch (Exception e) { call.reject("Fingerprint unlock failed", "error", e); }
                }
                @Override public void onAuthenticationError(int code, @NonNull CharSequence msg) {
                    boolean cancel = code == BiometricPrompt.ERROR_NEGATIVE_BUTTON || code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_CANCELED;
                    call.reject(msg.toString(), cancel ? "cancelled" : "error");
                }
            });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(slot.isEmpty() ? "Unlock Akhila Vrutta" : slot.equals("epfo") ? "Get from EPFO" : slot.equals("npsp") ? "Get from Protean" : "Open").setSubtitle(subtitle)
                .setNegativeButtonText(slot.isEmpty() ? "Use passphrase" : slot.equals("epfo") || slot.equals("npsp") ? "Cancel" : "Use PIN").setAllowedAuthenticators(STRONG).build();
            bp.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
        } catch (Exception e) {
            // e.g. the app was still coming back from the background: the page offers the passphrase instead
            call.reject("Fingerprint unlock couldn't start. Try again, or use your passphrase.", "error", e);
        } });
    }

    /** Makes the key and the secret (after a fingerprint) and returns the secret. */
    @PluginMethod
    public void bioEnroll(PluginCall call) {
        useSlot(call);
        final SharedPreferences sp = prefs();
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, newKey());
            prompt(call, c, "Touch the sensor to turn on fingerprint unlock", (ci) -> {
                byte[] secret = new byte[32];
                new SecureRandom().nextBytes(secret);
                byte[] ct = ci.doFinal(secret);
                sp.edit().putString("iv", b64(ci.getIV())).putString("ct", b64(ct)).apply();
                JSObject o = new JSObject();
                o.put("secret", b64(secret));
                java.util.Arrays.fill(secret, (byte) 0);
                call.resolve(o);
            });
        } catch (Exception e) { call.reject("Fingerprint unlock can't be set up on this phone", "error", e); }
    }

    /** Asks for a fingerprint and returns the secret. "changed": a fingerprint was added, the key is gone. */
    @PluginMethod
    public void bioSecret(PluginCall call) {
        useSlot(call);
        String iv = prefs().getString("iv", null), ct = prefs().getString("ct", null);
        try {
            SecretKey k = (SecretKey) keystore().getKey(alias(), null);
            if (k == null || iv == null || ct == null) { forget(); call.reject("Fingerprint isn't set up on this phone", "missing"); return; }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, unb64(iv)));
            prompt(call, c, "Touch the sensor", (ci) -> {
                JSObject o = new JSObject();
                o.put("secret", b64(ci.doFinal(unb64(ct))));
                call.resolve(o);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            forget();
            call.reject("A fingerprint was added to this phone", "changed");
        } catch (Exception e) { call.reject("Fingerprint unlock failed", "error", e); }
    }

    @PluginMethod
    public void bioForget(PluginCall call) { useSlot(call); forget(); call.resolve(); }

    private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }
    private static byte[] unb64(String s) { return Base64.decode(s, Base64.NO_WRAP); }

    /* ---------- Get from EPFO (28 Dec 2026; EpfoWeb, res/raw/epfo_drive.js) ---------- */
    /* The sign-in is kept only on this phone, under a Keystore key that only a strong fingerprint opens (slot "epfo"), and goes from
       here straight into EPFO's page: the app's own page never gets it back. EPFO's page is hidden behind the app's while it works. */

    private EpfoWeb.Site epfoSite = EpfoWeb.EPFO;
    private final Map<String, String> epfoDrives = new HashMap<>();
    private static EpfoWeb.Site site(PluginCall call) { String s = call.getString("site", ""); return "nps".equals(s) ? EpfoWeb.NPS : "kite".equals(s) ? EpfoWeb.KITE : "kitein".equals(s) ? EpfoWeb.KITEIN : EpfoWeb.EPFO; }
    private WebView epfoWeb;
    private String epfoTrouble = "", epfoSays = "", epfoU = "", epfoP = "";
    private long epfoSeen;
    private final ArrayList<byte[]> epfoFiles = new ArrayList<>();
    private final Handler epfoClock = new Handler(Looper.getMainLooper());
    private final EpfoWeb.Host epfoHost = new EpfoWeb.Host() {
        @Override public void file(byte[] pdf) { if (epfoFiles.size() < 24) epfoFiles.add(pdf); }
        @Override public void trouble(String what) { epfoTrouble = what; }
        @Override public void says(String text) { epfoSays = text == null ? "" : text.length() > 200 ? text.substring(0, 200) : text; }
    };
    /** Nobody has asked for three minutes (the app was locked or left): EPFO is signed out and everything goes. */
    private final Runnable epfoWatch = new Runnable() { @Override public void run() {
        if (epfoWeb == null) return;
        if (SystemClock.elapsedRealtime() - epfoSeen > 180000) epfoEnd(); else epfoClock.postDelayed(this, 15000);
    } };
    private void epfoEnd() {
        epfoClock.removeCallbacks(epfoWatch);
        WebView w = epfoWeb;
        epfoWeb = null;
        epfoU = epfoP = epfoTrouble = epfoSays = "";
        epfoFiles.clear();
        smsStop();
        if (w != null) EpfoWeb.close(w);
    }
    private Map<String, String[]> madeUp(PluginCall call) {
        JSObject m = call.getObject("madeUp");
        if (m == null || (getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0) return null;
        Map<String, String[]> pages = new HashMap<>();
        for (java.util.Iterator<String> i = m.keys(); i.hasNext(); ) { String k = i.next(); org.json.JSONArray a = m.optJSONArray(k); if (a != null) pages.put(k, new String[] { a.optString(0), a.optString(1), a.optString(2) }); }
        return pages;
    }
    private void epfoOpen(PluginCall call) {
        final EpfoWeb.Site site = site(call);
        final Map<String, String[]> pages = madeUp(call);
        final String u = epfoU, p = epfoP;
        getActivity().runOnUiThread(() -> { try {
            epfoEnd();
            epfoU = u; epfoP = p; epfoSite = site;
            EpfoWeb.wipe();
            EpfoWeb.madeUp = pages;
            if (!epfoDrives.containsKey(site.key)) try (java.io.InputStream in = getContext().getResources().openRawResource(site.drive)) { epfoDrives.put(site.key, new String(EpfoWeb.all(in), java.nio.charset.StandardCharsets.UTF_8)); }
            WebView w = EpfoWeb.open(getActivity(), site, epfoHost);
            // behind the app's own page and unseen, but the full size, so EPFO's page lays itself out as usual
            w.setAlpha(0f);
            w.setFocusable(false);
            w.setOnTouchListener((v, e) -> true);
            w.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            ((ViewGroup) getActivity().findViewById(android.R.id.content)).addView(w, 0, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            epfoWeb = w;
            epfoSeen = SystemClock.elapsedRealtime();
            epfoClock.postDelayed(epfoWatch, 15000);
            w.loadUrl(site.start);
            call.resolve();
        } catch (Exception e) { epfoEnd(); call.reject(site.name + "'s page couldn't open", "error", e); } });
    }
    /** What is saved: whether, and the last four digits of the UAN (nothing else can be read without the fingerprint). */
    @PluginMethod
    public void epfoSaved(PluginCall call) {
        slot = site(call).slot;
        JSObject o = new JSObject();
        o.put("saved", prefs().getString("ct", null) != null);
        o.put("ends", prefs().getString("ends", ""));
        call.resolve(o);
    }
    @PluginMethod
    public void epfoForget(PluginCall call) { slot = site(call).slot; forget(); call.resolve(); }
    /** Opens EPFO's page. With uan and password (typed just now; `save` keeps them after a fingerprint), or with the saved ones
        (after a fingerprint). "changed": a fingerprint was added to the phone, so the saved ones are gone. */
    @PluginMethod
    public void epfoStart(PluginCall call) {
        String u = call.getString("uan"), p = call.getString("password");
        // a new password for the UAN used a moment ago
        if ((u == null || u.isEmpty()) && p != null && !epfoU.isEmpty() && epfoSite == site(call)) u = epfoU;
        final String name = site(call).name;
        slot = site(call).slot;
        if (p != null && !p.isEmpty()) {
            if (u == null || u.isEmpty()) { call.reject("No number", "missing"); return; }
            epfoU = u; epfoP = p;
            if (!Boolean.TRUE.equals(call.getBoolean("save", false))) { epfoOpen(call); return; }
            final String ends = u.length() > 4 ? u.substring(u.length() - 4) : "";
            final SharedPreferences sp = prefs();
            try {
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.ENCRYPT_MODE, newKey());
                prompt(call, c, "Touch the sensor to keep your " + name + " sign-in on this phone", (ci) -> {
                    byte[] ct = ci.doFinal(new JSObject().put("u", epfoU).put("p", epfoP).toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    sp.edit().putString("iv", b64(ci.getIV())).putString("ct", b64(ct)).putString("ends", ends).apply();
                    epfoOpen(call);
                });
            } catch (Exception e) { call.reject("It can't be kept on this phone. Turn on a fingerprint in the phone's settings, or don't save it.", "nofinger", e); }
            return;
        }
        String iv = prefs().getString("iv", null), ct = prefs().getString("ct", null);
        try {
            SecretKey k = (SecretKey) keystore().getKey(alias(), null);
            if (k == null || iv == null || ct == null) { forget(); call.reject("No " + name + " sign-in is saved", "missing"); return; }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, unb64(iv)));
            prompt(call, c, "Touch the sensor to use your saved " + name + " sign-in", (ci) -> {
                JSObject o = new JSObject(new String(ci.doFinal(unb64(ct)), java.nio.charset.StandardCharsets.UTF_8));
                epfoU = o.getString("u", ""); epfoP = o.getString("p", "");
                epfoOpen(call);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            forget();
            call.reject("A fingerprint was added to this phone", "changed");
        } catch (Exception e) { call.reject("Fingerprint didn't work", "error", e); }
    }
    /** One step: "state" (what the page shows, and what has come), or an action named in epfo_drive.js. */
    @PluginMethod
    public void epfoDo(PluginCall call) {
        String what = call.getString("what", "state"), arg = call.getString("arg", "");
        if (!what.matches("state|captcha|login|otp|passbook|mid|fy|make|get|out|again|open|year|stmt")) { call.reject("No such step", "error"); return; }
        getActivity().runOnUiThread(() -> {
            WebView w = epfoWeb;
            if (w == null) { call.reject("The page has closed", "closed"); return; }
            epfoSeen = SystemClock.elapsedRealtime();
            JSObject o = new JSObject();
            if (what.equals("again")) { epfoTrouble = ""; epfoSays = ""; w.loadUrl(epfoSite.start); call.resolve(o); return; }
            if (what.equals("state")) { o.put("trouble", epfoTrouble); o.put("alert", epfoSays); o.put("files", epfoFiles.size()); epfoTrouble = ""; epfoSays = ""; }
            // only on the site's own pages is anything filled in
            if (!epfoSite.ours(w.getUrl())) { o.put("r", ""); call.resolve(o); return; }
            String a = JSONObject.quote(arg), go = what.equals("login") ? "login(" + JSONObject.quote(epfoU) + "," + JSONObject.quote(epfoP) + "," + a + ")" : what + "(" + a + ")";
            w.evaluateJavascript(epfoDrives.get(epfoSite.key) + ";window.__avD?window.__avD." + go + ":''", (r) -> {
                String t = "";
                try { Object x = new JSONTokener(r).nextValue(); if (x instanceof String) t = (String) x; } catch (Exception e) { /* the page was changing */ }
                // the captcha isn't a picture that can be handed over: a photo of that part of the page, for him to read
                if (what.equals("captcha") && t.isEmpty() && epfoSite == EpfoWeb.NPS) { epfoPhoto(w, a, call, o); return; }
                o.put("r", t);
                call.resolve(o);
            });
        });
    }
    private void epfoPhoto(WebView w, String arg, PluginCall call, JSObject o) {
        w.evaluateJavascript("window.__avD?window.__avD.box(" + arg + "):''", (r) -> w.postDelayed(() -> {
            String t = "";
            try {
                org.json.JSONArray b = new org.json.JSONArray((String) new JSONTokener(r).nextValue());
                int W = w.getWidth(), H = w.getHeight(), x = Math.max(0, (int) (b.getDouble(0) * W)), y = Math.max(0, (int) (b.getDouble(1) * H));
                int wide = Math.min(W - x, (int) Math.ceil(b.getDouble(2) * W)), high = Math.min(H - y, (int) Math.ceil(b.getDouble(3) * H));
                if (w == epfoWeb && wide > 20 && high > 8) {
                    android.graphics.Bitmap m = android.graphics.Bitmap.createBitmap(wide, high, android.graphics.Bitmap.Config.ARGB_8888);
                    android.graphics.Canvas c = new android.graphics.Canvas(m);
                    c.drawColor(android.graphics.Color.WHITE);
                    c.translate(-x - w.getScrollX(), -y - w.getScrollY());
                    w.draw(c);
                    java.io.ByteArrayOutputStream s = new java.io.ByteArrayOutputStream();
                    m.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, s);
                    m.recycle();
                    t = "data:image/png;base64," + b64(s.toByteArray());
                }
            } catch (Exception e) { /* no picture: he's offered Protean's own page */ }
            o.put("r", t);
            call.resolve(o);
        }, 500));
    }
    /** The next passbook that came (base64), or nothing. */
    @PluginMethod
    public void epfoFile(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            if (!epfoFiles.isEmpty()) o.put("pdf", b64(epfoFiles.remove(0)));
            call.resolve(o);
        });
    }
    @PluginMethod
    public void epfoStop(PluginCall call) { getActivity().runOnUiThread(() -> { epfoEnd(); call.resolve(); }); }
    /** The way round: EPFO's page in a window of its own, where he does it himself. Answers with the passbooks when it's closed. */
    @PluginMethod
    public void epfoPage(PluginCall call) {
        if (EpfoActivity.done != null) { call.reject("It's already open", "busy"); return; }
        final Map<String, String[]> pages = madeUp(call);
        getActivity().runOnUiThread(() -> {
            epfoEnd();
            EpfoWeb.madeUp = pages;
            EpfoActivity.site = site(call);
            String k = call.getString("key", ""), st = call.getString("state", "");
            EpfoActivity.more = EpfoActivity.site == EpfoWeb.KITEIN && k.matches("[A-Za-z0-9]{8,40}") && st.matches("[A-Za-z0-9]{1,40}") ? "&api_key=" + k + "&redirect_params=state%3D" + st : "";
            EpfoActivity.done = call::resolve;
            getActivity().startActivity(new Intent(getContext(), EpfoActivity.class));
        });
    }

    /* The OTP's message: Android's own box asks "Allow … to read the message below?", for that one message. No SMS permission. */
    static final int SMS_REQ = 4712;
    private PluginCall smsCall;
    private BroadcastReceiver smsEar;
    /* `hold` (28 Dec 2026): the box waits for the app's OTP page, which asks for it at once (epfoOtpShow; 29 Dec 2026). Android only offers a message
       that came while the app was listening, so listening starts before EPFO sends it. */
    private boolean smsHold;
    private Intent smsAsk;
    private void smsStop() {
        smsAsk = null;
        if (smsEar != null) try { getContext().unregisterReceiver(smsEar); } catch (Exception ignored) { }
        smsEar = null;
        PluginCall c = smsCall;
        smsCall = null;
        if (c != null) c.reject("No message", "none");
    }
    @PluginMethod
    public void epfoOtp(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            smsStop();
            smsHold = Boolean.TRUE.equals(call.getBoolean("hold", false));
            smsCall = call;
            smsEar = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) {
                    if (smsCall == null || !SmsRetriever.SMS_RETRIEVED_ACTION.equals(i.getAction()) || i.getExtras() == null) return;
                    Status st = (Status) i.getExtras().get(SmsRetriever.EXTRA_STATUS);
                    if (st == null || st.getStatusCode() != CommonStatusCodes.SUCCESS) { smsStop(); return; }
                    Intent ask = i.getExtras().getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT);
                    if (smsHold) { smsAsk = ask; return; }
                    try { getActivity().startActivityForResult(ask, SMS_REQ); } catch (Exception e) { smsStop(); }
                }
            };
            // only Google Play services may send this
            ContextCompat.registerReceiver(getContext(), smsEar, new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION), SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED);
            SmsRetriever.getClient(getActivity()).startSmsUserConsent(null).addOnFailureListener((e) -> smsStop());
        });
    }
    /** Android's box now, for the message that came; or as soon as one comes ("waiting"). "none": it isn't listening any more. */
    @PluginMethod
    public void epfoOtpShow(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            Intent ask = smsAsk;
            smsAsk = null;
            smsHold = false;
            o.put("r", smsCall == null ? "none" : ask == null ? "waiting" : "shown");
            if (smsCall != null && ask != null) try { getActivity().startActivityForResult(ask, SMS_REQ); } catch (Exception e) { smsStop(); o.put("r", "none"); }
            call.resolve(o);
        });
    }
    private void smsCame(int resultCode, Intent data) {
        PluginCall c = smsCall;
        smsCall = null;
        smsStop();
        String m = resultCode == Activity.RESULT_OK && data != null ? data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE) : null;
        java.util.regex.Matcher f = java.util.regex.Pattern.compile("(?<!\\d)\\d{6}(?!\\d)").matcher(m == null ? "" : m);
        if (c == null) return;
        if (!f.find()) { c.reject("No code", "none"); return; }
        JSObject o = new JSObject();
        o.put("code", f.group());
        c.resolve(o);
    }

    /* ---------- a vault file out of the app: saved to Downloads, or shared ---------- */

    static final String FOLDER = "Akhila Vrutta";
    /** File names safe for Android: no slashes or control characters, not empty. */
    static String safeName(String n) {
        String s = n == null ? "" : n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        return s.isEmpty() ? "file" : s;
    }
    private File shareDir() { return new File(getContext().getCacheDir(), "share"); }
    /** Shared copies are removed at the next share and when the app starts. */
    void clearShared() {
        File[] old = shareDir().listFiles();
        if (old != null) for (File f : old) f.delete();
    }
    @Override public void load() {
        clearShared();
        live = this;
        if (waitingRoute != null) { openedAt(waitingRoute); }
    }
    @Override protected void handleOnDestroy() { epfoEnd(); if (live == this) live = null; super.handleOnDestroy(); }

    /* ---------- habits on the phone: reminders, alarms, the timer's end, widgets (25 Dec 2026; HabitPhone) ---------- */

    private static AkhilaNativePlugin live;
    private static String waitingRoute;
    /** A reminder or widget tapped: kept until the page listens. */
    static void openedAt(String route) {
        if (live == null) { waitingRoute = route; return; }
        waitingRoute = null;
        JSObject o = new JSObject();
        o.put("route", route);
        live.notifyListeners("habitOpen", o, true);
    }
    /** Done or Day off was tapped on a reminder while the app runs. */
    static void habitTapped() { if (live != null) live.notifyListeners("habitTap", new JSObject()); }

    @PluginMethod
    public void habitPlan(PluginCall call) {
        String plan = call.getString("plan");
        if (plan == null) { call.reject("No plan", "error"); return; }
        HabitPhone.setPlan(getContext(), plan);
        call.resolve();
    }
    @PluginMethod
    public void habitTaps(PluginCall call) {
        JSObject o = new JSObject();
        o.put("taps", HabitPhone.ticks(getContext()).toString());
        call.resolve(o);
    }
    @PluginMethod
    public void habitTaken(PluginCall call) {
        String ids = call.getString("ids", "");
        HabitPhone.taken(getContext(), new java.util.HashSet<>(java.util.Arrays.asList(ids.split(","))));
        call.resolve();
    }
    @PluginMethod
    public void habitForget(PluginCall call) { HabitPhone.forget(getContext()); call.resolve(); }
    /** A running timer's end, to ring when the app isn't on the screen (at 0: none). */
    @PluginMethod
    public void habitTimer(PluginCall call) {
        long at = 0;
        try { at = Long.parseLong(call.getString("at", "0")); } catch (NumberFormatException ignored) { }   // text: a moment in ms is too big for a plugin's number
        HabitPhone.timer(getContext(), at, call.getString("title", ""), call.getString("body", ""));
        call.resolve();
    }
    /** May alarms come at their exact minute (Android 12+: a setting of the phone's own). */
    @PluginMethod
    public void exactState(PluginCall call) { JSObject o = new JSObject(); o.put("ok", HabitPhone.exact(getContext())); call.resolve(o); }
    @PluginMethod
    public void exactAsk(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try { getActivity().startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()))); }
            catch (Exception e) { call.reject("This phone doesn't show that setting", "unavailable", e); return; }
        }
        call.resolve();
    }
    /** Android's own "Add to home screen" for one of the two widgets. */
    @PluginMethod
    public void habitPin(PluginCall call) {
        Class<?> w = "streak".equals(call.getString("which", "today")) ? HabitStreakWidget.class : HabitTodayWidget.class;
        android.appwidget.AppWidgetManager m = android.appwidget.AppWidgetManager.getInstance(getContext());
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || m == null || !m.isRequestPinAppWidgetSupported()
            || !m.requestPinAppWidget(new android.content.ComponentName(getContext(), w), null, null)) { call.reject("This home screen doesn't offer it", "unavailable"); return; }
        call.resolve();
    }
    /** The screen stays on while a timer is open. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    private File pieceFile() { return new File(shareDir(), ".incoming"); }

    /** A file arrives in pieces (base64), so a big one never sits in memory whole: first: true starts it. */
    @PluginMethod
    public void filePiece(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("No data", "error"); return; }
        try {
            File dir = shareDir();
            dir.mkdirs();
            try (FileOutputStream o = new FileOutputStream(pieceFile(), !call.getBoolean("first", false))) { o.write(Base64.decode(data, Base64.DEFAULT)); }
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage() == null ? "Couldn't write the file" : e.getMessage(), "error", e); }
    }

    private static void copy(java.io.InputStream in, OutputStream out) throws java.io.IOException {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = safeName(call.getString("name")), mime = call.getString("mime", "application/octet-stream"), data = call.getString("data");
        boolean pieces = call.getBoolean("pieces", false);
        if (data == null && !pieces) { call.reject("No file", "error"); return; }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("Saving to Downloads needs Android 10 or newer. Use Share instead.", "old"); return; }
        ContentResolver cr = getContext().getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = null;
        try {
            uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("Android didn't make the file");
            try (OutputStream o = cr.openOutputStream(uri)) {
                if (pieces) { try (java.io.FileInputStream in = new java.io.FileInputStream(pieceFile())) { copy(in, o); } pieceFile().delete(); }
                else o.write(Base64.decode(data, Base64.DEFAULT));
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(uri, done, null, null);
            JSObject r = new JSObject();
            r.put("folder", Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
            call.resolve(r);
        } catch (Exception e) {
            if (uri != null) cr.delete(uri, null, null);
            call.reject(e.getMessage() == null ? "Couldn't save the file" : e.getMessage(), "error", e);
        }
    }

    /** A PDF sent in pieces (filePiece), drawn page by page as pictures shown inside the app (the private space:
        a document is read there, never handed to another app). At most `max` pages, `width` pixels wide. */
    @PluginMethod
    public void pdfPages(PluginCall call) {
        int width = Math.max(200, Math.min(2000, call.getInt("width", 1080))), max = Math.max(1, Math.min(60, call.getInt("max", 30)));
        File f = pieceFile();
        try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY); PdfRenderer pr = new PdfRenderer(fd)) {
            JSArray pages = new JSArray();
            int n = pr.getPageCount();
            for (int i = 0; i < Math.min(n, max); i++) {
                PdfRenderer.Page page = pr.openPage(i);
                int h = (int) Math.max(1, (long) width * page.getHeight() / Math.max(1, page.getWidth()));
                Bitmap bm = Bitmap.createBitmap(width, h, Bitmap.Config.ARGB_8888);
                bm.eraseColor(Color.WHITE);
                page.render(bm, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                page.close();
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                bm.compress(Bitmap.CompressFormat.JPEG, 80, o);
                bm.recycle();
                pages.put(Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP));
            }
            JSObject r = new JSObject();
            r.put("pages", pages);
            r.put("count", n);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Couldn't open the PDF" : e.getMessage(), "error", e);
        } finally {
            f.delete();
        }
    }

    /* ---------- notifications from the cloud (owner, 10 Dec 2026; was the chat's dot) ---------- */

    private static final String DOT = "dot", QUIET = "pvquiet", ALERT = "pvalert";

    /** Two channels: Badge (low: silent, a dot on the icon, hidden on the lock screen) and Sound (high: sound and a
        heads-up line). The old lowest-importance channel is removed: some phones (ColorOS) showed nothing from it. */
    private void dotChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        android.app.NotificationManager nm = (android.app.NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(DOT) != null) nm.deleteNotificationChannel(DOT);
        if (nm.getNotificationChannel(QUIET) == null) {
            android.app.NotificationChannel ch = new android.app.NotificationChannel(QUIET, "Updates (badge only)", android.app.NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(true);
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_SECRET);
            nm.createNotificationChannel(ch);
        }
        if (nm.getNotificationChannel(ALERT) == null) {
            android.app.NotificationChannel ch = new android.app.NotificationChannel(ALERT, "Updates (with sound)", android.app.NotificationManager.IMPORTANCE_HIGH);
            ch.setShowBadge(true);
            ch.enableVibration(true);
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PRIVATE);
            nm.createNotificationChannel(ch);
        }
    }

    /** This phone's push token, for the dot (null when the build has no push set up). */
    @PluginMethod
    public void pushToken(PluginCall call) {
        boolean ready = false;
        for (FirebaseApp a : FirebaseApp.getApps(getContext())) if (FirebaseApp.DEFAULT_APP_NAME.equals(a.getName())) ready = true;
        if (!ready) { call.reject("Push isn't set up in this build", "unavailable"); return; }
        dotChannel();
        com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> {
            if (!t.isSuccessful() || t.getResult() == null) { call.reject("No push token", "error"); return; }
            JSObject r = new JSObject(); r.put("token", t.getResult()); call.resolve(r);
        });
    }

    /** Opening the app takes the dot and its line away (reminders stay). */
    @PluginMethod
    public void clearDot(PluginCall call) {
        android.app.NotificationManager nm = (android.app.NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && Build.VERSION.SDK_INT >= 26) {
            for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications())
                if (DOT.equals(n.getNotification().getChannelId()) || QUIET.equals(n.getNotification().getChannelId()) || ALERT.equals(n.getNotification().getChannelId())
                    || "pvdot".equals(n.getTag()) || "avupdate".equals(n.getTag())) nm.cancel(n.getTag(), n.getId());
        }
        call.resolve();
    }

    /** Android's share sheet with a line of text (a shared loan's link, 10 Dec 2026). */
    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isEmpty()) { call.reject("No text", "error"); return; }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        getActivity().startActivity(Intent.createChooser(send, "Share the link"));
        call.resolve();
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String name = safeName(call.getString("name")), mime = call.getString("mime", "application/octet-stream"), data = call.getString("data");
        boolean pieces = call.getBoolean("pieces", false);
        if (data == null && !pieces) { call.reject("No file", "error"); return; }
        try {
            File dir = shareDir();
            dir.mkdirs();
            File[] old = dir.listFiles();
            // several files, one call each: "more" keeps the ones before, "hold" waits for the rest (30 Dec 2026)
            boolean more = call.getBoolean("more", false), hold = call.getBoolean("hold", false);
            if (old != null && !more) for (File x : old) if (!x.getName().equals(".incoming")) x.delete();
            File f = new File(dir, name);
            if (pieces) { if (!pieceFile().renameTo(f)) throw new Exception("Couldn't get the file ready"); }
            else try (FileOutputStream o = new FileOutputStream(f)) { o.write(Base64.decode(data, Base64.DEFAULT)); }
            if (hold) { call.resolve(); return; }
            ArrayList<Uri> uris = new ArrayList<>();
            File[] all = dir.listFiles();
            if (more && all != null) for (File x : all) if (!x.getName().equals(".incoming")) uris.add(FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", x));
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent send = new Intent(uris.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
            send.setType(uris.size() > 1 ? "*/*" : mime);
            if (uris.size() > 1) {
                send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                ClipData clip = ClipData.newRawUri(null, uris.get(0));
                for (int i = 1; i < uris.size(); i++) clip.addItem(new ClipData.Item(uris.get(i)));
                send.setClipData(clip);   // so the app picked may read every one
            } else send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, name);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Couldn't share the file" : e.getMessage(), "error", e);
        }
    }

    /* ---------- Firebase App Check (Play Integrity) ---------- */

    private FirebaseApp appCheckApp(String appId, String apiKey, String projectId) {
        for (FirebaseApp a : FirebaseApp.getApps(getContext())) if ("appcheck".equals(a.getName())) return a;
        // Play Integrity needs the Cloud project number, which Firebase reads from the sender id: the
        // number in the app id "1:<project number>:android:…" (without it: "Cannot parse null string").
        String[] parts = appId.split(":");
        FirebaseOptions o = new FirebaseOptions.Builder().setApplicationId(appId).setApiKey(apiKey).setProjectId(projectId)
            .setGcmSenderId(parts.length > 1 ? parts[1] : null).build();
        FirebaseApp app = FirebaseApp.initializeApp(getContext(), o, "appcheck");
        FirebaseAppCheck.getInstance(app).installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance());
        return app;
    }

    @PluginMethod
    public void appCheckToken(PluginCall call) {
        String appId = call.getString("appId"), apiKey = call.getString("apiKey"), projectId = call.getString("projectId");
        if (appId == null || apiKey == null || projectId == null) { call.reject("App Check isn't set up in this build", "config"); return; }
        try {
            FirebaseAppCheck.getInstance(appCheckApp(appId, apiKey, projectId)).getAppCheckToken(false)
                .addOnSuccessListener(t -> { JSObject r = new JSObject(); r.put("token", t.getToken()); r.put("expires", t.getExpireTimeMillis()); call.resolve(r); })
                .addOnFailureListener(e -> call.reject(e.getMessage() == null ? "App Check failed" : e.getMessage(), "error", e));
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "App Check failed" : e.getMessage(), "error", e);
        }
    }

    /* ---------- Google Play purchases ---------- */

    private BillingClient billing;
    private PluginCall buyCall;
    private final List<PluginCall> connecting = new ArrayList<>();
    private final List<Runnable> afterConnect = new ArrayList<>();
    private final Map<String, ProductDetails> details = new HashMap<>();

    private static String why(BillingResult r, String fallback) {
        String m = r.getDebugMessage();
        return m == null || m.isEmpty() ? fallback + " (" + r.getResponseCode() + ")" : m;
    }

    /** Connects to Google Play (once), then runs `then`. */
    private void withBilling(PluginCall call, Runnable then) {
        if (billing == null) {
            billing = BillingClient.newBuilder(getContext())
                .setListener(this::onPurchases)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
        }
        if (billing.isReady()) { then.run(); return; }
        // one connection at a time; calls that arrive meanwhile wait for it (review 3 Dec 2026)
        connecting.add(call);
        afterConnect.add(then);
        if (connecting.size() > 1) return;
        billing.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(@NonNull BillingResult r) {
                List<PluginCall> calls = new ArrayList<>(connecting);
                List<Runnable> runs = new ArrayList<>(afterConnect);
                connecting.clear(); afterConnect.clear();
                for (int i = 0; i < calls.size(); i++) {
                    if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) runs.get(i).run();
                    else calls.get(i).reject(why(r, "Google Play isn't available on this phone"), "unavailable");
                }
            }
            @Override public void onBillingServiceDisconnected() {
                List<PluginCall> calls = new ArrayList<>(connecting);
                connecting.clear(); afterConnect.clear();
                for (PluginCall c : calls) c.reject("Lost the connection to Google Play. Try again.", "unavailable");
                PluginCall b = buyCall;
                buyCall = null;
                if (b != null) b.reject("Lost the connection to Google Play. If you paid, it shows up when you open the app again.", "error");
            }
        });
    }

    private void loadDetails(PluginCall call, List<String> ids, Runnable then) {
        List<QueryProductDetailsParams.Product> ps = new ArrayList<>();
        for (String id : ids) ps.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(ps).build(), (r, res) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) { call.reject(why(r, "Couldn't get the prices from Google Play"), "error"); return; }
            for (ProductDetails d : res.getProductDetailsList()) details.put(d.getProductId(), d);
            then.run();
        });
    }

    private static JSObject purchaseJs(Purchase p) {
        JSObject o = new JSObject();
        List<String> ids = p.getProducts();
        o.put("product", ids.isEmpty() ? "" : ids.get(0));
        o.put("token", p.getPurchaseToken());
        o.put("state", p.getPurchaseState() == Purchase.PurchaseState.PURCHASED ? "purchased" : p.getPurchaseState() == Purchase.PurchaseState.PENDING ? "pending" : "other");
        o.put("acknowledged", p.isAcknowledged());
        return o;
    }

    /** Prices in this Google account's currency: { prices: { id: "₹499" } }. */
    @PluginMethod
    public void billingProducts(PluginCall call) {
        List<String> ids;
        try { ids = call.getArray("ids").toList(); } catch (Exception e) { call.reject("No products asked for", "config"); return; }
        withBilling(call, () -> loadDetails(call, ids, () -> {
            JSObject prices = new JSObject();
            for (String id : ids) {
                ProductDetails d = details.get(id);
                ProductDetails.OneTimePurchaseOfferDetails o = d == null ? null : d.getOneTimePurchaseOfferDetails();
                if (o != null) prices.put(id, o.getFormattedPrice());
            }
            JSObject r = new JSObject();
            r.put("prices", prices);
            call.resolve(r);
        }));
    }

    /** Google Play's purchase sheet for `product`, tied to `account` (a hash of the Akhila Vrutta account id).
        Resolves with { product, token, state } once paid (or pending); rejects "cancelled" or "owned". */
    @PluginMethod
    public void billingBuy(PluginCall call) {
        String product = call.getString("product"), account = call.getString("account");
        if (product == null || account == null) { call.reject("Nothing to buy", "config"); return; }
        if (buyCall != null) { call.reject("A purchase is already open", "busy"); return; }
        withBilling(call, () -> loadDetails(call, Collections.singletonList(product), () -> {
            ProductDetails d = details.get(product);
            if (d == null) { call.reject("Google Play doesn't offer this yet", "unavailable"); return; }
            BillingFlowParams p = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build()))
                .setObfuscatedAccountId(account)
                .build();
            getActivity().runOnUiThread(() -> {
                buyCall = call;
                BillingResult r = billing.launchBillingFlow(getActivity(), p);
                if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    buyCall = null;
                    call.reject(why(r, "Couldn't open Google Play"), r.getResponseCode() == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED ? "owned" : "error");
                }
            });
        }));
    }

    private void onPurchases(@NonNull BillingResult r, List<Purchase> purchases) {
        PluginCall call = buyCall;
        buyCall = null;
        if (call == null) return;   // a pending payment that finished later: the app picks it up next time it opens
        int code = r.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null && !purchases.isEmpty()) { call.resolve(purchaseJs(purchases.get(0))); return; }
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { call.reject("Cancelled", "cancelled"); return; }
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) { call.reject("You already have this", "owned"); return; }
        call.reject(why(r, "The purchase didn't finish"), "error");
    }

    /** What this Google account has bought in the app: { purchases: [{ product, token, state, acknowledged }] }. */
    @PluginMethod
    public void billingOwned(PluginCall call) {
        withBilling(call, () -> billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) { call.reject(why(r, "Couldn't ask Google Play"), "error"); return; }
            JSArray a = new JSArray();
            for (Purchase p : list) a.put(purchaseJs(p));
            JSObject o = new JSObject();
            o.put("purchases", a);
            call.resolve(o);
        }));
    }
}
