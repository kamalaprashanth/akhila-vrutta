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
    private static final int MAX = 8 * 1024 * 1024;
    interface Host { void file(byte[] pdf); void trouble(String what); void says(String text); default void shown(WebView v) { } }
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !site.ours(r.getUrl().toString()); }
            @Override public void onPageFinished(WebView v, String u) { if (site.ours(u)) host.shown(v); }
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

    /** The site's cookies and storage. (The app's own pages keep nothing in cookies.) */
    static void wipe() {
        CookieManager c = CookieManager.getInstance();
        c.removeAllCookies(null);
        c.flush();
        for (Site t : new Site[] { EPFO, NPS }) for (String h : t.origins) WebStorage.getInstance().deleteOrigin("https://" + h);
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
