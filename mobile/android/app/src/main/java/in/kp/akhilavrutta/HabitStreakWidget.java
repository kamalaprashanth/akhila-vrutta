package in.kp.akhilavrutta;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** A home-screen widget with numbers only, never a name (owner, 24 Dec 2026). Drawn in HabitPhone. */
public class HabitStreakWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { HabitPhone.widgets(c); }
}
