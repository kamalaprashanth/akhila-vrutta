package in.kp.akhilavrutta;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AkhilaNativePlugin.class);
        super.onCreate(savedInstanceState);
        // Keeps balances off the recent-apps screen (a blank card instead), and out of screenshots and
        // screen recordings. Asked for by the owner, knowing it blocks screenshots inside the app.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        // The keyboard (9 Dec 2026): from Android 15 the app is drawn edge to edge and the system no longer makes
        // room for the keyboard, so it covered the box being typed in. The page is lifted by the keyboard's height
        // while it's open (only the bottom; the bars are left as they were).
        if (Build.VERSION.SDK_INT >= 35) {
            View content = findViewById(android.R.id.content);
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                boolean open = insets.isVisible(WindowInsetsCompat.Type.ime());
                v.setPadding(v.getPaddingLeft(), v.getPaddingTop(), v.getPaddingRight(), open ? ime.bottom : 0);
                // handled here: the views inside (Capacitor's own system-bar handling) don't make room a second time
                return new WindowInsetsCompat.Builder(insets).setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).build();
            });
        }
    }
}
