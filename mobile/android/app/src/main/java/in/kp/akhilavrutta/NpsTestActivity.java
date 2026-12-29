package in.kp.akhilavrutta;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JsResult;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * The NPS test (owner's yes, 29 Dec 2026; only he sees its button, Settings › Admin): Protean's own NPS site in a window of its own.
 * He signs in there himself. It finds out whether the site opens inside the app and whether a statement can be collected. Nothing typed
 * is read and nothing is kept: the site's cookies and storage go when it opens and when it closes, and the statements stay in memory
 * until the page has read them. Only Protean's own addresses can be opened in it. Taken from the EPFO test; goes when the real one is built.
 */
public class NpsTestActivity extends Activity {
    static final String START = "https://cra.nps-proteantech.in/CRA/";
    private static final int MAX = 8 * 1024 * 1024, FILES = 12;
    /** Set by the plugin: who to tell when it closes, and (debuggable builds only) made-up pages in place of the site. */
    interface Done { void run(JSObject result); }
    static Done done;
    static Map<String, String[]> madeUp;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final List<String> steps = new ArrayList<>();
    private final TreeSet<String> otherHosts = new TreeSet<>();
    private final Map<String, String> methods = new HashMap<>();
    private final List<byte[]> files = new ArrayList<>();
    private final List<String> shapes = new ArrayList<>();
    private String probe = "", lastShape = "";
    private FrameLayout stage;
    private WebView main;
    private TextView where, status;
    private long t0, left;
    private boolean ended;

    static boolean ours(String url) {
        Uri u = Uri.parse(url == null ? "" : url);
        String h = u.getHost();
        if (!"https".equals(u.getScheme()) || h == null) return false;
        for (String d : new String[] { "nps-proteantech.in", "proteantech.in", "cra-nsdl.com" }) if (h.equals(d) || h.endsWith("." + d)) return true;
        return false;
    }
    /** An address without what could be personal: no query, and no part with a number in it. */
    static String bare(String url) {
        Uri u = Uri.parse(url == null ? "" : url);
        if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return u.getScheme() + ":";
        StringBuilder b = new StringBuilder(String.valueOf(u.getHost()));
        for (String s : u.getPathSegments()) b.append('/').append(s.matches(".*\\d{3,}.*") || s.length() > 40 ? "#" : s);
        return b.toString();
    }
    static String plain(String m) { String s = String.valueOf(m).replaceAll("\\d", "0").replaceAll("\\b[A-Z]{3,}\\b", "A").replaceAll("\\s+", " ").trim(); return s.length() > 120 ? s.substring(0, 120) : s; }
    private void step(String s) { if (steps.size() < 80) steps.add(((SystemClock.elapsedRealtime() - t0) / 1000) + "s " + s); }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        if (done == null) { finish(); return; }   // Android restarted it by itself
        t0 = SystemClock.elapsedRealtime();
        try (InputStream in = getResources().openRawResource(R.raw.nps_probe)) { probe = new String(all(in), StandardCharsets.UTF_8); } catch (Exception e) { step("probe missing"); }
        wipe();

        int pad = Math.round(12 * getResources().getDisplayMetrics().density);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(59, 15, 58));
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(pad, pad / 2, pad, pad / 2);
        where = new TextView(this);
        where.setTextColor(Color.WHITE);
        where.setTextSize(15);
        where.setText("Opening Protean's site…");
        top.addView(where, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button fin = new Button(this);
        fin.setAllCaps(false);
        fin.setText("Finish");
        fin.setOnClickListener((v) -> end("finished"));
        top.addView(fin);
        root.addView(top);
        stage = new FrameLayout(this);
        // the phone's password saver stays out of it
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) stage.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        root.addView(stage, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(14);
        status.setPadding(pad, pad / 2, pad, pad / 2);
        root.addView(status);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, w) -> {
            Insets i = w.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(root);
        say();
        main = view();
        stage.addView(main);
        main.loadUrl(START);
        ui.postDelayed(tick, 2000);
    }

    private void say() { status.setText(files.isEmpty() ? "Sign in, open your Transaction Statement and download it. Then tap Finish." : files.size() + (files.size() == 1 ? " statement" : " statements") + " collected. Download another, or tap Finish."); }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView view() {
        WebView w = new WebView(this);
        w.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (ours(u) || u.startsWith("blob:https://") || u.equals("about:blank")) return false;
                step("not opened (another site): " + bare(u));
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                synchronized (methods) {
                    if (ours(u)) { if (methods.size() > 400) methods.clear(); methods.put(u, r.getMethod()); }
                    else if (u.startsWith("http") && otherHosts.size() < 20) otherHosts.add(String.valueOf(r.getUrl().getHost()));
                }
                if (ours(u)) asked(r.getMethod(), u);
                if (ours(u) && "GET".equals(r.getMethod()) && FILE.matcher(String.valueOf(r.getUrl().getPath())).find()) {
                    WebResourceResponse w = once(u, r.getRequestHeaders());
                    if (w != null) return w;
                }
                String[] m = made(r.getUrl().getPath());
                if (m != null) return new WebResourceResponse(m[0], "utf-8", new ByteArrayInputStream(Base64.decode(m[1], Base64.DEFAULT)));
                return madeUp == null ? null : new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageStarted(WebView v, String u, Bitmap f) { v.evaluateJavascript(probe, null); }
            @Override public void onPageFinished(WebView v, String u) { step("opened " + bare(u)); where.setText(Uri.parse(u).getHost()); look(v); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) step("didn't open " + bare(r.getUrl().toString()) + ": " + e.getDescription()); }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame() || ours(r.getUrl().toString())) step("status " + e.getStatusCode() + " " + bare(r.getUrl().toString())); }
            // never opened past a bad certificate
            @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) { step("certificate problem " + e.getPrimaryError() + " at " + bare(e.getUrl())); h.cancel(); }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message out) {
                if (stage.getChildCount() > 3) return false;
                step("the site opened a new window");
                WebView n = view();
                stage.addView(n);
                ((WebView.WebViewTransport) out.obj).setWebView(n);
                out.sendToTarget();
                return true;
            }
            @Override public void onCloseWindow(WebView v) { close(v); }
            // the site's own messages: shown as usual, and told with numbers and names in capitals masked
            @Override public boolean onJsAlert(WebView v, String u, String m, JsResult r) { step("the site says: " + plain(m)); return false; }
            @Override public boolean onJsConfirm(WebView v, String u, String m, JsResult r) { step("the site asks: " + plain(m)); return false; }
        });
        w.setDownloadListener((url, ua, cd, mime, len) -> got(w, url, ua, mime, len));
        return w;
    }

    private void close(WebView v) { if (v != main) { stage.removeView(v); v.destroy(); } }

    /* ---------- the shape of the page, whenever it changes ---------- */

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (ended) return;
            for (int i = 0; i < stage.getChildCount(); i++) look((WebView) stage.getChildAt(i));
            ui.postDelayed(this, 2000);
        }
    };
    private void look(WebView v) {
        if (ended || !ours(v.getUrl())) return;
        v.evaluateJavascript(probe, (r) -> {
            String s = str(r);
            if (s == null || s.equals(lastShape) || shapes.contains(s) || shapes.size() >= 30) return;
            lastShape = s;
            shapes.add(s);
        });
    }
    /** What evaluateJavascript gives for a string. */
    private static String str(String r) {
        try { Object o = new JSONTokener(r).nextValue(); return o instanceof String ? (String) o : null; } catch (Exception e) { return null; }
    }

    /* ---------- a statement ---------- */

    private void got(WebView v, String url, String ua, String mime, long len) {
        String how; synchronized (methods) { how = methods.get(url); }
        step("download offered: " + mime + ", " + (url.startsWith("blob:") ? "made in the page" : url.startsWith("data:") ? "in the address" : bare(url) + " by " + how) + ", " + len + " bytes");
        if (files.size() >= FILES) return;
        if (url.startsWith("data:")) {
            int c = url.indexOf(',');
            try { if (c > 0 && url.substring(0, c).endsWith("base64")) keep(Base64.decode(Uri.decode(url.substring(c + 1)), Base64.DEFAULT)); else step("not collected: an unusual data address"); } catch (Exception e) { step("not collected: " + e.getClass().getSimpleName()); }
            return;
        }
        if (url.startsWith("blob:")) { inPage(v, url, false); return; }
        if (!ours(url)) { step("not collected: another site"); return; }
        if ("POST".equals(how)) { inPage(main, url, true); return; }
        String cookie = CookieManager.getInstance().getCookie(url), ref = v.getUrl();
        new Thread(() -> {
            byte[] d = null; String why = "";
            try {
                String[] m = made(Uri.parse(url).getPath());
                if (madeUp != null && m == null) why = "status 404";
                else if (m != null) d = Base64.decode(m[1], Base64.DEFAULT);
                else {
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(false);   // the sign-in's cookie goes nowhere else
                    c.setConnectTimeout(30000); c.setReadTimeout(60000);
                    if (cookie != null) c.setRequestProperty("Cookie", cookie);
                    c.setRequestProperty("User-Agent", ua);
                    if (ours(ref)) c.setRequestProperty("Referer", ref);
                    if (c.getResponseCode() == 200) d = all(c.getInputStream()); else why = "status " + c.getResponseCode();
                    c.disconnect();
                }
            } catch (Exception e) { why = e.getClass().getSimpleName(); }
            final byte[] f = d; final String w = why;
            ui.post(() -> { if (f != null) keep(f); else step("not collected: " + w); });
        }).start();
    }
    /** Where a statement's file could be. A site may give each one out once only (EPFO does), so the app makes that one request itself,
        in the page's place, and the page gets what's left. */
    private static final Pattern FILE = Pattern.compile("/downloads?/|download-?file|\\.pdf$", Pattern.CASE_INSENSITIVE);
    private String lastFile = "";
    private WebResourceResponse once(String url, Map<String, String> headers) {
        try {
            byte[] d; int code; String type, named = "";
            String[] m = made(Uri.parse(url).getPath());
            if (madeUp != null) { d = m == null ? new byte[0] : Base64.decode(m[1], Base64.DEFAULT); code = m == null ? 404 : 200; type = m == null ? "text/html" : m[0]; }
            else {
                HttpURLConnection c = null; String at = url;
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
                    if (!ours(at)) { final String x = at; ui.post(() -> step("the file's request was sent to another site: " + bare(x))); return nothing(); }
                }
                InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                d = in == null ? new byte[0] : all(in);
                type = c.getContentType() == null ? "" : c.getContentType();
                String cd = c.getHeaderField("Content-Disposition"); int dot = cd == null ? -1 : cd.lastIndexOf('.');
                if (dot >= 0) named = ", named ." + cd.substring(dot + 1).replaceAll("[^A-Za-z]", "");
                c.disconnect();
            }
            final byte[] f = d; final int n = code; final boolean same = url.equals(lastFile); lastFile = url;
            final String says = "file asked for" + (same ? " (same address as before)" : "") + ": status " + n + ", " + type + named + ", " + d.length + " bytes, with " + String.join("+", Uri.parse(url).getQueryParameterNames());
            byte[] p = n == 200 ? pdfIn(d) : null;
            ui.post(() -> { step(says); if (n == 200) keep(f); });
            String mime = type.split(";")[0].trim();
            if (p != null || mime.isEmpty()) return nothing();
            return new WebResourceResponse(mime, "utf-8", n, n == 200 ? "OK" : "Error", new HashMap<>(), new ByteArrayInputStream(d));
        } catch (Exception e) {
            // asking again could only get 404, so the page gets nothing
            ui.post(() -> step("the file's request failed: " + e.getClass().getSimpleName()));
            return nothing();
        }
    }
    /** "No content": the page stays where it is. */
    private static WebResourceResponse nothing() { return new WebResourceResponse("text/plain", "utf-8", 204, "No Content", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
    /** A made-up page; one marked "once" is given a single time, as some sites do. */
    private static String[] made(String path) {
        if (madeUp == null) return null;
        synchronized (madeUp) { String[] m = madeUp.get(path); if (m != null && m[2].equals("once")) madeUp.remove(path); return m; }
    }
    /** What the page asks Protean for, in order: addresses only, without pictures and styles. */
    private final List<String> asks = new ArrayList<>();
    private void asked(String how, String url) {
        String p = String.valueOf(Uri.parse(url).getPath());
        if (p.matches("(?i).*\\.(png|jpe?g|gif|svg|ico|css|js|woff2?|ttf|map)$")) return;
        synchronized (methods) { if (asks.size() < 60) asks.add(how + " " + bare(url)); }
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
    /** A PDF the page made itself, or one it asks for with a form: read inside the page, with the page's own sign-in. */
    private void inPage(WebView v, String url, boolean post) {
        String u = JSONObject.quote(url), id = "f" + SystemClock.elapsedRealtime();
        String src = post
            ? "var q=P.posts.filter(function(x){return x.u===" + u + "}).pop();if(!q){P.out." + id + "='!no form';return}var g=fetch(q.u,{method:'POST',credentials:'include',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:q.d}).then(function(r){return r.blob()});"
            : "var q=P.blobs.filter(function(x){return x.u===" + u + "}).pop();var g=q?Promise.resolve(q.b):fetch(" + u + ").then(function(r){return r.blob()});";
        v.evaluateJavascript("(function(){var P=window.__avP;if(!P)return;" + src
            + "g.then(function(b){if(b.size>" + MAX + ")throw new Error('too big');var f=new FileReader();f.onload=function(){P.out." + id + "=String(f.result).split(',')[1]||'!empty'};f.readAsDataURL(b)}).catch(function(e){P.out." + id + "='!'+e.name})})()", null);
        poll(v, id, 0);
    }
    private void poll(WebView v, String id, int n) {
        ui.postDelayed(() -> {
            if (ended || v.getParent() == null) return;
            v.evaluateJavascript("(function(){var P=window.__avP,x=P&&P.out." + id + ";if(x)delete P.out." + id + ";return x||''})()", (r) -> {
                String s = str(r);
                if (s == null || s.isEmpty()) { if (n < 60) poll(v, id, n + 1); else step("not collected: the page didn't hand it over"); }
                else if (s.startsWith("!")) step("not collected: " + s.substring(1));
                else keep(Base64.decode(s, Base64.DEFAULT));
            });
        }, 500);
    }
    private void keep(byte[] d) {
        if (ended) return;
        byte[] p = pdfIn(d);
        // not a PDF: how it starts, with every letter and digit masked
        step(p != null ? "collected a PDF, " + p.length + " bytes" : "not a PDF, " + d.length + " bytes, starts " + new String(d, 0, Math.min(d.length, 80), StandardCharsets.ISO_8859_1).replaceAll("[A-Za-z]", "a").replaceAll("[0-9]", "0").replaceAll("[^ -~]", "~"));
        if (p == null || files.size() >= FILES) return;
        files.add(p);
        say();
    }
    private static byte[] all(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > MAX) throw new Exception("too big"); }
        return o.toByteArray();
    }

    /* ---------- closing ---------- */

    @Override @SuppressWarnings("deprecation")
    public void onBackPressed() {
        int n = stage == null ? 0 : stage.getChildCount();
        if (n > 1) { close((WebView) stage.getChildAt(n - 1)); return; }
        if (main != null && main.canGoBack()) { main.goBack(); return; }
        end("back");
    }
    @Override protected void onStop() { super.onStop(); left = SystemClock.elapsedRealtime(); }
    @Override protected void onStart() { super.onStart(); if (left > 0 && SystemClock.elapsedRealtime() - left > 5 * 60000) end("left for over five minutes"); left = 0; }
    @Override protected void onDestroy() { if (isFinishing() || !isChangingConfigurations()) end("closed"); super.onDestroy(); }

    private void end(String why) {
        if (ended) return;
        ended = true;
        ui.removeCallbacksAndMessages(null);
        JSObject o = new JSObject();
        try {
            step(why);
            o.put("steps", new JSArray(steps));
            o.put("shapes", new JSArray(shapes));
            synchronized (methods) { o.put("hosts", new JSArray(otherHosts)); o.put("asks", new JSArray(asks)); }
            JSArray f = new JSArray();
            for (byte[] d : files) f.put(Base64.encodeToString(d, Base64.NO_WRAP));
            o.put("files", f);
        } catch (Exception e) { /* what there is */ }
        files.clear();
        if (stage != null) for (int i = stage.getChildCount() - 1; i >= 0; i--) { WebView v = (WebView) stage.getChildAt(i); v.stopLoading(); v.clearHistory(); v.clearFormData(); stage.removeViewAt(i); v.destroy(); }
        wipe();
        Done d = done;
        done = null;
        madeUp = null;
        if (d != null) d.run(o);
        finish();
    }
    /** The site's cookies and storage. (The app's own pages keep nothing in cookies.) */
    private void wipe() {
        CookieManager c = CookieManager.getInstance();
        c.removeAllCookies(null);
        c.flush();
        for (String h : new String[] { "cra.nps-proteantech.in", "www.npscra.proteantech.in", "npscra.proteantech.in", "enps.nps-proteantech.in", "cra-nsdl.com", "www.cra-nsdl.com" }) WebStorage.getInstance().deleteOrigin("https://" + h);
    }
}
