package in.kp.akhilavrutta;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Habits' reminders with the app closed: their minute, a tap on one, and after a restart, an update or a changed clock. */
public class HabitReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (a == null) return;
        if (HabitPhone.DONE.equals(a) || HabitPhone.OFF.equals(a) || HabitPhone.LATER.equals(a) || HabitPhone.GONE.equals(a)) HabitPhone.tapped(c, a, i.getStringExtra("alert"));
        else if (HabitPhone.WIDGETS.equals(a)) HabitPhone.widgets(c);
        else { HabitPhone.fireDue(c); HabitPhone.widgets(c); }
    }
}
