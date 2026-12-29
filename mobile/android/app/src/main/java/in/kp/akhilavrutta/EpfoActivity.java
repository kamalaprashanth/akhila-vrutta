package in.kp.akhilavrutta;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.ArrayList;
import java.util.List;

/** EPFO's site in a window of its own: he signs in and downloads there himself, and the app takes the passbooks. The way round
 *  when the hidden page can't do it (EPFO changed its site, say). Nothing typed is read. */
public class EpfoActivity extends Activity implements EpfoWeb.Host {
    interface Done { void run(JSObject result); }
    static Done done;
    static EpfoWeb.Site site = EpfoWeb.EPFO;
    static String more = "";
    private String token = "", state = "";
    private final List<String> pages = new ArrayList<>();
    private String drive = "";
    private final List<byte[]> files = new ArrayList<>();
    private TextView status;
    private WebView web;
    private long left;
    private boolean ended;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        if (done == null) { finish(); return; }   // Android restarted it by itself
        EpfoWeb.wipe();
        int pad = Math.round(12 * getResources().getDisplayMetrics().density);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(59, 15, 58));
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(pad, pad / 2, pad, pad / 2);
        TextView where = new TextView(this);
        where.setTextColor(Color.WHITE);
        where.setTextSize(15);
        where.setText(site.label);
        top.addView(where, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button fin = new Button(this);
        fin.setAllCaps(false);
        fin.setText(site == EpfoWeb.KITEIN ? "Close" : "Finish");
        fin.setOnClickListener((v) -> end());
        top.addView(fin);
        root.addView(top);
        if (site == EpfoWeb.NPS) try (java.io.InputStream in = getResources().openRawResource(site.drive)) { drive = new String(EpfoWeb.all(in), java.nio.charset.StandardCharsets.UTF_8); } catch (Exception e) { /* nothing is read then */ }
        web = EpfoWeb.open(this, site, this);
        if (site == EpfoWeb.KITE) EpfoWeb.take(this, web, site, this);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(14);
        status.setPadding(pad, pad / 2, pad, pad / 2);
        status.setText(site.say);
        root.addView(status);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, w) -> {
            Insets i = w.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(root);
        web.loadUrl(site.start + more);
    }

    @Override public void file(byte[] pdf) {
        if (ended || files.size() >= 24) return;
        files.add(pdf);
        status.setText(files.size() + (site == EpfoWeb.KITE ? (files.size() == 1 ? " file" : " files") : files.size() == 1 ? " passbook" : " passbooks") + " collected. Download another, or tap Finish.");
    }
    /** Protean shows a year's statement as a page: read as it opens. */
    @Override public void shown(WebView v) {
        if (ended || drive.isEmpty() || pages.size() >= 24) return;
        v.evaluateJavascript(drive + ";window.__avD?window.__avD.stmt(''):''", (r) -> {
            String t = "";
            try { Object x = new org.json.JSONTokener(r).nextValue(); if (x instanceof String) t = (String) x; } catch (Exception e) { /* the page was changing */ }
            if (ended || t.isEmpty() || pages.contains(t)) return;
            pages.add(t);
            status.setText(pages.size() + (pages.size() == 1 ? " year" : " years") + " read. Open another, or tap Finish.");
        });
    }
    @Override public void back(Uri u) {
        if (ended) return;
        String t = u.getQueryParameter("request_token"), s = u.getQueryParameter("state");
        token = t == null ? "" : t;
        state = s == null ? "" : s;
        end();
    }
    @Override public void trouble(String what) {
        if (ended) return;
        if ("stopped".equals(what)) { end(); return; }
        status.setText("file".equals(what) ? "That file didn't come. Download it once more." : site.name + "'s site didn't open. Check the internet, or try again later.");
    }
    @Override public void says(String text) { if (!ended) new android.app.AlertDialog.Builder(this).setMessage(text).setPositiveButton("OK", null).show(); }

    @Override @SuppressWarnings("deprecation")
    public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else end(); }
    @Override protected void onStop() { super.onStop(); left = SystemClock.elapsedRealtime(); }
    @Override protected void onStart() { super.onStart(); if (left > 0 && SystemClock.elapsedRealtime() - left > 5 * 60000) end(); left = 0; }
    @Override protected void onDestroy() { end(); super.onDestroy(); }

    private void end() {
        if (ended) return;
        ended = true;
        JSArray f = new JSArray();
        for (byte[] d : files) f.put(Base64.encodeToString(d, Base64.NO_WRAP));
        files.clear();
        if (web != null) EpfoWeb.close(web);
        JSObject o = new JSObject();
        o.put("files", f);
        o.put("pages", new JSArray(pages));
        o.put("token", token);
        o.put("state", state);
        Done d = done;
        done = null;
        if (d != null && web != null) d.run(o);
        finish();
    }
}
