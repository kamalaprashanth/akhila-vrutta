package in.kp.akhilavrutta;

import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;


import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AkhilaNativePlugin.class);
        super.onCreate(savedInstanceState);
        // Keeps balances off the recent-apps screen (a blank card instead), and out of screenshots and
        // screen recordings. Asked for by the owner, knowing it blocks screenshots inside the app.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        // Private videos play while they download through a small service worker (/pvsw.js, 11 Dec 2026). Android's
        // WebView sends a service worker's own requests past Capacitor, so they're handed to Capacitor's server here.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    return bridge == null ? null : bridge.getLocalServer().shouldInterceptRequest(request);
                }
            });
        }
        route(getIntent());
        // The keyboard: @capacitor/keyboard (added 10 Dec 2026) makes room for it on Android 15+ edge to edge.
        // The page's own lift (9 Dec 2026) came on top of it: a blank band the keyboard's height and a squeezed
        // page (owner's report, 10 Dec 2026), so it's gone and the plugin alone does it.
    }

    /** A habit's reminder or a widget was tapped: its page, once unlocked. */
    private void route(android.content.Intent i) {
        String r = i == null ? null : i.getStringExtra("avRoute");
        if (r == null) return;
        i.removeExtra("avRoute");
        AkhilaNativePlugin.openedAt(r);
    }
    @Override
    protected void onNewIntent(android.content.Intent i) { super.onNewIntent(i); route(i); }
    @Override
    public void onResume() { super.onResume(); HabitPhone.showing = true; }
    @Override
    public void onPause() { HabitPhone.showing = false; super.onPause(); }
}
