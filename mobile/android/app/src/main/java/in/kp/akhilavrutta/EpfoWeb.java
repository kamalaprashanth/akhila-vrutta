package in.kp.akhilavrutta;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Also Protean's NPS site, for "Get from Protean" (29 Dec 2026): see Site. What follows is said of EPFO and holds for both.
 * EPFO's own passbook site for "Get from EPFO" (owner's yes, 28 Dec 2026): hidden behind the app's screens (the plugin), or in a
 * window of its own (EpfoActivity, the way round when the hidden one can't). Only https addresses of epfindia.gov.in open in it and a
 * bad certificate is never passed. The site's cookies and storage go when it opens and when it closes; passbooks stay in memory.
 */
final class EpfoWeb {
    /** One of the two sites: its first address, the only addresses that open in it, and whose storage goes. */
    static final class Site {
        final String key, slot, name, start, label, say; final String[] hosts, origins; final int drive;
        Site(String key, String slot, String name, String start, String label, String say, int drive, String[] hosts, String[] origins) { this.key = key; this.slot = slot; this.name = name; this.start = start; this.label = label; this.say = say; this.drive = drive; this.hosts = hosts; this.origins = origins; }
        boolean ours(String url) {
            Uri u = Uri.parse(url == null ? "" : url);
            String h = u.getHost();
            if (!"https".equals(u.getScheme()) || h == null) return false;
            for (String d : hosts) if (h.equals(d) || h.endsWith("." + d)) return true;
            return false;
        }
    }
    static final Site EPFO = new Site("epfo", "epfo", "EPFO", "https://passbook.epfindia.gov.in/MemberPassBook/login", "passbook.epfindia.gov.in", "Sign in, open a passbook and download it. Then tap Finish.", R.raw.epfo_drive,
        new String[] { "epfindia.gov.in" }, new String[] { "passbook.epfindia.gov.in", "unifiedportal-mem.epfindia.gov.in", "www.epfindia.gov.in" });
    static final Site NPS = new Site("nps", "npsp", "Protean", "https://cra.nps-proteantech.in/CRA/", "cra.nps-proteantech.in", "Sign in and open your Transaction Statement for each year you want. Then tap Finish.", R.raw.nps_drive,
        new String[] { "nps-proteantech.in", "proteantech.in" }, new String[] { "cra.nps-proteantech.in", "www.npscra.proteantech.in", "npscra.proteantech.in", "enps.nps-proteantech.in" });
    /** Zerodha's Console (29 Dec 2026): he signs in and taps Download himself; the app only takes the files. Never hidden, never filled in or pressed by the app. */
    static final Site KITE = new Site("kite", "", "Console", "https://console.zerodha.com/reports/tradebook", "console.zerodha.com", "Sign in, choose the dates and tap Download. Then tap Finish.", 0,
        new String[] { "zerodha.com" }, new String[] { "console.zerodha.com", "kite.zerodha.com" });
    /** Kite's own sign-in, for the owner's key (29 Dec 2026): he signs in himself; Kite then sends a one-time word to the app's address, caught here. Nothing typed is read. */
    static final Site KITEIN = new Site("kitein", "", "Kite", "https://kite.zerodha.com/connect/login?v=3", "kite.zerodha.com", "Your password and the code go to Zerodha only. This window closes by itself.", 0,
        new String[] { "zerodha.com" }, new String[] { "kite.zerodha.com" });
    static boolean back(Site site, String url) { Uri u = Uri.parse(url == null ? "" : url); return site == KITEIN && "https".equals(u.getScheme()) && "kp-akhila-vrutta.web.app".equals(u.getHost()) && "/kite".equals(u.getPath()); }
    private static final int MAX = 8 * 1024 * 1024;
    interface Host { void file(byte[] pdf); void trouble(String what); void says(String text); default void shown(WebView v) { } default void back(Uri u) { } }
    /** Made-up pages in place of the site: the emulator test, debuggable builds only. path → { type, base64, "once"? } */
    static Map<String, String[]> madeUp;

    private EpfoWeb() { }

    @SuppressLint("SetJavaScriptEnabled")
    static WebView open(Activity a, Site site, Host host) {
        Handler ui = new Handler(Looper.getMainLooper());
        WebView w = new WebView(a);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // the phone's own password saver stays out of it
        if (site != KITE && site != KITEIN && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { String u = r.getUrl().toString(); if (back(site, u)) { host.back(r.getUrl()); return true; } return !(site.ours(u) || site == KITE && u.startsWith("blob:") && site.ours(u.substring(5))); }
            @Override public void onPageStarted(WebView v, String u, android.graphics.Bitmap f) { if (back(site, u)) { v.stopLoading(); host.back(Uri.parse(u)); } }
            @Override public void onPageFinished(WebView v, String u) { if (site == KITE && site.ours(u)) v.evaluateJavascript(KEEP, null); if (site.ours(u)) host.shown(v); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (site == EPFO && site.ours(u) && "GET".equals(r.getMethod()) && FILE.matcher(String.valueOf(r.getUrl().getPath())).find()) return once(u, r.getRequestHeaders(), ui, host);
                if (madeUp == null) return null;
                String[] m = made(r.getUrl().getPath());
                return m == null ? new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0])) : new WebResourceResponse(m[0], "utf-8", new ByteArrayInputStream(Base64.decode(m[1], Base64.DEFAULT)));
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) host.trouble("offline"); }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame()) host.trouble("down"); }
            @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) { h.cancel(); host.trouble("certificate"); }
            // the page's own process stopped: this page is lost, the app goes on
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { host.trouble("stopped"); return true; }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsAlert(WebView v, String url, String t, JsResult r) { r.confirm(); host.says(t); return true; }
            @Override public boolean onJsConfirm(WebView v, String url, String t, JsResult r) { r.confirm(); return true; }
        });
        return w;
    }

    private static final String KEEP = "(function(){if(window.__avB)return;var B=window.__avB={},m=URL.createObjectURL;URL.createObjectURL=function(b){var u=m.apply(URL,arguments);if(b instanceof Blob)B[u]=b;return u}})()";
    /** A file he downloads on Console: asked for once more with the page's own sign-in, or taken from the page that made it. */
    static void take(Activity a, WebView w, Site site, Host host) {
        Handler ui = new Handler(Looper.getMainLooper());
        // Console may make its files in the page: remembered from the page's very start, as the page lets go of them at once
        // (an old WebView without this gets it when the page has loaded)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) WebViewCompat.addDocumentStartJavaScript(w, KEEP, java.util.Collections.singleton("https://*.zerodha.com"));
        w.setDownloadListener((url, ua, cd, mime, len) -> {
            if (url.startsWith("data:")) { int c = url.indexOf(','); try { host.file(url.substring(0, Math.max(0, c)).endsWith("base64") ? Base64.decode(Uri.decode(url.substring(c + 1)), Base64.DEFAULT) : Uri.decode(url.substring(c + 1)).getBytes(StandardCharsets.UTF_8)); } catch (Exception e) { host.trouble("file"); } return; }
            if (url.startsWith("blob:")) {
                String q = org.json.JSONObject.quote(url);
                w.evaluateJavascript("(function(){window.__avF='';var g=function(b){var r=new FileReader();r.onload=function(){window.__avF=String(r.result)};r.readAsDataURL(b)},b=(window.__avB||{})[" + q + "];if(b)g(b);else fetch(" + q + ").then(function(r){return r.blob()}).then(g,function(){window.__avF='no'})})()", null);
                ui.postDelayed(new Runnable() { int n = 0; @Override public void run() {
                    w.evaluateJavascript("window.__avF||''", (r) -> {
                        String t = ""; try { Object x = new org.json.JSONTokener(r).nextValue(); if (x instanceof String) t = (String) x; } catch (Exception e) { /* not yet */ }
                        int c = t.indexOf(",");
                        if (c > 0) { try { host.file(Base64.decode(t.substring(c + 1), Base64.DEFAULT)); } catch (Exception e) { host.trouble("file"); } }
                        else if (t.equals("no") || ++n > 40) host.trouble("file"); else ui.postDelayed(this, 250);
                    });
                } }, 250);
                return;
            }
            if (madeUp != null) { String[] m = made(Uri.parse(url).getPath()); if (m == null) host.trouble("file"); else host.file(Base64.decode(m[1], Base64.DEFAULT)); return; }
            if (!site.ours(url)) { host.trouble("file"); return; }   // the sign-in goes nowhere else
            String cookie = CookieManager.getInstance().getCookie(url), ref = w.getUrl();
            new Thread(() -> {
                byte[] d = null;
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(false); c.setConnectTimeout(30000); c.setReadTimeout(60000); c.setRequestProperty("User-Agent", ua);
                    if (cookie != null) c.setRequestProperty("Cookie", cookie);
                    if (site.ours(ref)) c.setRequestProperty("Referer", ref);
                    if (c.getResponseCode() == 200) d = all(c.getInputStream());
                    c.disconnect();
                } catch (Exception e) { /* said below */ }
                final byte[] f = d;
                ui.post(() -> { if (f != null && f.length > 0) host.file(f); else host.trouble("file"); });
            }).start();
        });
    }

    /** The site's cookies and storage. (The app's own pages keep nothing in cookies.) */
    static void wipe() {
        CookieManager c = CookieManager.getInstance();
        c.removeAllCookies(null);
        c.flush();
        for (Site t : new Site[] { EPFO, NPS, KITE, KITEIN }) for (String h : t.origins) WebStorage.getInstance().deleteOrigin("https://" + h);
    }
    static void close(WebView w) {
        if (w == null) return;
        w.stopLoading();
        if (w.getParent() != null) ((android.view.ViewGroup) w.getParent()).removeView(w);
        w.destroy();
        wipe();
        madeUp = null;
    }

    /* ---------- a passbook ---------- */

    /** Where a passbook's file is. EPFO gives each one out once only (his test, 28 Dec 2026: a second ask got 404), so the app makes
        that one request itself, in the page's place. */
    private static final Pattern FILE = Pattern.compile("/downloads?/|download-file", Pattern.CASE_INSENSITIVE);
    private static WebResourceResponse once(String url, Map<String, String> headers, Handler ui, Host host) {
        try {
            byte[] d; int code;
            if (madeUp != null) { String[] m = made(Uri.parse(url).getPath()); code = m == null ? 404 : 200; d = m == null ? new byte[0] : Base64.decode(m[1], Base64.DEFAULT); }
            else {
                HttpURLConnection c; String at = url;
                for (int hop = 0; ; hop++) {
                    c = (HttpURLConnection) new URL(at).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(30000); c.setReadTimeout(60000);
                    for (Map.Entry<String, String> h : headers.entrySet()) if (!"accept-encoding".equalsIgnoreCase(h.getKey()) && !"cookie".equalsIgnoreCase(h.getKey())) c.setRequestProperty(h.getKey(), h.getValue());
                    String cookie = CookieManager.getInstance().getCookie(at);
                    if (cookie != null) c.setRequestProperty("Cookie", cookie);
                    code = c.getResponseCode();
                    for (Map.Entry<String, List<String>> h : c.getHeaderFields().entrySet()) if ("set-cookie".equalsIgnoreCase(h.getKey())) for (String v : h.getValue()) CookieManager.getInstance().setCookie(at, v);
                    String to = c.getHeaderField("Location");
                    if (code < 300 || code > 399 || to == null || hop > 3) break;
                    at = new URL(new URL(at), to).toString();
                    c.disconnect();
                    if (!EPFO.ours(at)) { ui.post(() -> host.trouble("file")); return nothing(); }   // the sign-in's cookie goes nowhere else
                }
                InputStream in = code >= 400 ? null : c.getInputStream();
                d = in == null ? new byte[0] : all(in);
                c.disconnect();
            }
            final byte[] p = code == 200 ? pdfIn(d) : null;
            ui.post(() -> { if (p != null) host.file(p); else host.trouble("file"); });
        } catch (Exception e) { ui.post(() -> host.trouble("file")); }
        return nothing();
    }
    /** "No content": the page stays where it is. */
    private static WebResourceResponse nothing() { return new WebResourceResponse("text/plain", "utf-8", 204, "No Content", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
    /** A made-up page; one marked "once" is given a single time, as EPFO does. */
    private static String[] made(String path) {
        Map<String, String[]> m = madeUp;
        if (m == null) return null;
        synchronized (m) { String[] x = m.get(path); if (x != null && x[2].equals("once")) m.remove(path); return x; }
    }
    /** The PDF in what came: as it is, or written as text (base64). */
    private static byte[] pdfIn(byte[] d) {
        String s = new String(d, StandardCharsets.ISO_8859_1);
        int i = s.substring(0, Math.min(s.length(), 1024)).indexOf("%PDF");
        if (i >= 0) return i == 0 ? d : java.util.Arrays.copyOfRange(d, i, d.length);
        int j = s.indexOf("JVBERi0");
        if (j < 0) return null;
        int k = j;
        while (k < s.length() && (Character.isLetterOrDigit(s.charAt(k)) || "+/=\\\r\n".indexOf(s.charAt(k)) >= 0)) k++;
        try { return Base64.decode(s.substring(j, k).replace("\\/", "/").replaceAll("\\\\[rn]?|\\s", ""), Base64.DEFAULT); } catch (Exception e) { return null; }
    }
    static byte[] all(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > MAX) throw new Exception("too big"); }
        return o.toByteArray();
    }
}
