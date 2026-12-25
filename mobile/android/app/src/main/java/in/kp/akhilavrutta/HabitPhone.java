package in.kp.akhilavrutta;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Habits on the phone while the app is closed or locked (approved screens 5 and 14, 25 Dec 2026).
 * The app hands over a plan two weeks ahead (app/modules/habits/alerts.ts): reminders with their words, and for the widgets
 * numbers only. It sits in this app's own storage, like the bill reminders. The data itself is encrypted and can't be opened
 * from here, so a tap on Done or Day off is written down ("ticks") and saved by the app at its next unlock.
 * One alarm is set at a time, for the next reminder (and one for the next loud one); each sets the one after it.
 */
final class HabitPhone {
    static final String PREFS = "akhila_habits";
    static final String REMIND = "habits", ALARM = "habitalarm", TAG = "avhabit";
    static final String FIRE = "in.kp.akhilavrutta.HABIT_FIRE", DONE = "in.kp.akhilavrutta.HABIT_DONE", OFF = "in.kp.akhilavrutta.HABIT_OFF",
        LATER = "in.kp.akhilavrutta.HABIT_LATER", GONE = "in.kp.akhilavrutta.HABIT_GONE", WIDGETS = "in.kp.akhilavrutta.HABIT_WIDGETS";
    private static final long MIN = 60_000L;
    /** The app is on the screen (MainActivity): a timer's end is rung there. */
    static volatile boolean showing = false;

    private HabitPhone() { }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    private static JSONObject obj(String s) { try { return new JSONObject(s == null ? "{}" : s); } catch (JSONException e) { return new JSONObject(); } }
    private static JSONArray arr(String s) { try { return new JSONArray(s == null ? "[]" : s); } catch (JSONException e) { return new JSONArray(); } }
    static JSONObject plan(Context c) { return obj(prefs(c).getString("plan", null)); }
    static JSONArray ticks(Context c) { return arr(prefs(c).getString("ticks", null)); }

    /* ---------- days and times, in the phone's own time zone ---------- */
    static String day(long ms) {
        Calendar x = Calendar.getInstance();
        x.setTimeInMillis(ms);
        return String.format(Locale.US, "%04d-%02d-%02d", x.get(Calendar.YEAR), x.get(Calendar.MONTH) + 1, x.get(Calendar.DAY_OF_MONTH));
    }
    /** "2026-12-25" and "06:15" as a moment (0: not a real one). */
    static long at(String d, String t) {
        if (!d.matches("\\d{4}-\\d\\d-\\d\\d") || !t.matches("\\d\\d:\\d\\d")) return 0;
        Calendar x = Calendar.getInstance();
        x.clear();
        x.set(Integer.parseInt(d.substring(0, 4)), Integer.parseInt(d.substring(5, 7)) - 1, Integer.parseInt(d.substring(8, 10)), Integer.parseInt(t.substring(0, 2)), Integer.parseInt(t.substring(3, 5)), 0);
        return x.getTimeInMillis();
    }
    private static String id(JSONObject a) { return a.optString("key") + "|" + a.optString("d") + "|" + a.optString("time"); }
    private static boolean ticked(JSONArray ticks, String key, String d) {
        for (int i = 0; i < ticks.length(); i++) { JSONObject x = ticks.optJSONObject(i); if (x != null && key.equals(x.optString("key")) && d.equals(x.optString("d"))) return true; }
        return false;
    }

    /* ---------- the plan ---------- */

    /** A new plan from the app. A reminder whose minute has just gone and was already planned still comes; one only now set for an
        earlier time today doesn't. What's no longer waiting leaves the notifications. */
    static synchronized void setPlan(Context c, String json) {
        JSONObject was = plan(c), now = obj(json);
        Set<String> planned = new HashSet<>(), fired = fired(c), keep = new HashSet<>();
        JSONArray old = was.optJSONArray("alerts"), next = now.optJSONArray("alerts");
        if (old != null) for (int i = 0; i < old.length(); i++) { JSONObject a = old.optJSONObject(i); if (a != null) planned.add(id(a)); }
        long t = System.currentTimeMillis();
        String yesterday = day(t - 26 * 60 * MIN);
        for (String f : fired) { String[] p = f.split("\\|"); if (p.length > 1 && p[p.length - 2].compareTo(yesterday) >= 0) keep.add(f); }
        if (next != null) for (int i = 0; i < next.length(); i++) {
            JSONObject a = next.optJSONObject(i); if (a == null) continue;
            long at = at(a.optString("d"), a.optString("time"));
            if (at <= t && !(planned.contains(id(a)) && t - at < 15 * MIN)) keep.add(id(a));
        }
        prefs(c).edit().putString("plan", now.toString()).putStringSet("fired", keep).apply();
        sweep(c, now);
        fireDue(c);
        widgets(c);
    }
    private static Set<String> fired(Context c) { return new HashSet<>(prefs(c).getStringSet("fired", new HashSet<>())); }

    /** Takes away the notifications, and the "in 30 min" ones, of things that are done by now. */
    private static void sweep(Context c, JSONObject plan) {
        Set<String> open = new HashSet<>();
        JSONArray o = plan.optJSONArray("open");
        if (o != null) for (int i = 0; i < o.length(); i++) open.add(o.optString(i));
        JSONArray later = arr(prefs(c).getString("later", null)), left = new JSONArray();
        for (int i = 0; i < later.length(); i++) { JSONObject a = later.optJSONObject(i); if (a != null && open.contains(a.optString("key"))) left.put(a); }
        prefs(c).edit().putString("later", left.toString()).apply();
        NotificationManager nm = nm(c);
        if (nm == null) return;
        for (StatusBarNotification n : nm.getActiveNotifications()) {
            if (n.getTag() == null || !n.getTag().startsWith(TAG + ":")) continue;
            String key = n.getTag().substring(TAG.length() + 1);
            if ((key.startsWith("h:") || key.startsWith("t:")) && !open.contains(key)) nm.cancel(n.getTag(), 1);
        }
    }

    /** Nothing of it stays on the phone (signing out). */
    static synchronized void forget(Context c) {
        prefs(c).edit().clear().apply();
        NotificationManager nm = nm(c);
        if (nm != null) for (StatusBarNotification n : nm.getActiveNotifications()) if (n.getTag() != null && n.getTag().startsWith(TAG + ":")) nm.cancel(n.getTag(), 1);
        schedule(c);
        widgets(c);
    }

    /* ---------- the next alarm ---------- */

    static boolean exact(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am != null && (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms());
    }
    private static PendingIntent fireIntent(Context c, int code, String action) {
        return PendingIntent.getBroadcast(c, code, new Intent(c, HabitReceiver.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long now = System.currentTimeMillis(), soft = Long.MAX_VALUE, loud = Long.MAX_VALUE;
        Set<String> fired = fired(c);
        JSONArray a = plan(c).optJSONArray("alerts"), later = arr(prefs(c).getString("later", null));
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i); if (x == null || fired.contains(id(x))) continue;
            long at = at(x.optString("d"), x.optString("time")); if (at <= now) continue;
            if (x.optBoolean("loud")) loud = Math.min(loud, at); else soft = Math.min(soft, at);
        }
        for (int i = 0; i < later.length(); i++) {
            JSONObject x = later.optJSONObject(i); if (x == null) continue;
            long at = Math.max(now + 1000, x.optLong("at"));
            if (x.optBoolean("loud")) loud = Math.min(loud, at); else soft = Math.min(soft, at);
        }
        JSONObject tm = obj(prefs(c).getString("timer", null));
        if (tm.optLong("at") > now) loud = Math.min(loud, tm.optLong("at"));
        set(c, am, soft, false);
        set(c, am, loud, true);
    }
    private static void set(Context c, AlarmManager am, long at, boolean loud) {
        PendingIntent pi = fireIntent(c, loud ? 2 : 1, FIRE);
        am.cancel(pi);
        if (at == Long.MAX_VALUE) return;
        try {
            if (exact(c)) {
                if (loud) am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, open(c, "#/habits")), pi);
                else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                return;
            }
        } catch (SecurityException ignored) { /* the setting was just turned off: near the minute instead */ }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }

    /* ---------- its minute has come ---------- */

    static synchronized void fireDue(Context c) {
        long now = System.currentTimeMillis();
        String today = day(now);
        Set<String> fired = fired(c);
        JSONArray a = plan(c).optJSONArray("alerts"), ticks = ticks(c), later = arr(prefs(c).getString("later", null)), left = new JSONArray();
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i); if (x == null || fired.contains(id(x))) continue;
            long at = at(x.optString("d"), x.optString("time")); if (at > now) continue;
            fired.add(id(x));
            // the phone was off: today's still come, an alarm more than half an hour late without its ring
            if (today.equals(x.optString("d")) && !ticked(ticks, x.optString("key"), today)) post(c, x, ticks, x.optBoolean("loud") && now - at < 30 * MIN);
        }
        for (int i = 0; i < later.length(); i++) {
            JSONObject x = later.optJSONObject(i); if (x == null) continue;
            if (x.optLong("at") > now) { left.put(x); continue; }
            if (today.equals(day(x.optLong("at"))) && !ticked(ticks, x.optString("key"), x.optString("d"))) post(c, x, ticks, x.optBoolean("loud"));
        }
        JSONObject tm = obj(prefs(c).getString("timer", null));
        boolean ended = tm.optLong("at") > 0 && tm.optLong("at") <= now;
        if (ended) {
            if (!showing && now - tm.optLong("at") < 30 * MIN) { try { tm.put("key", "timer").put("d", today); } catch (JSONException ignored) { } post(c, tm, ticks, true); }
        }
        // an alarm just rung adds its own quiet follow-up (post): keep those too
        JSONArray added = arr(prefs(c).getString("after", null));
        for (int i = 0; i < added.length(); i++) left.put(added.opt(i));
        SharedPreferences.Editor e = prefs(c).edit().putStringSet("fired", fired).putString("later", left.toString()).remove("after");
        if (ended) e.remove("timer");
        e.apply();
        schedule(c);
    }

    private static NotificationManager nm(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }
    private static Uri ring() {
        Uri u = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        return u != null ? u : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
    }
    private static void channels(Context c, NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26) return;
        if (nm.getNotificationChannel(REMIND) == null) nm.createNotificationChannel(new NotificationChannel(REMIND, "Habit reminders", NotificationManager.IMPORTANCE_HIGH));
        if (nm.getNotificationChannel(ALARM) == null) {
            NotificationChannel ch = new NotificationChannel(ALARM, "Habit alarms and timer", NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(ring(), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[] { 0, 600, 400, 600, 400 });
            nm.createNotificationChannel(ch);
        }
    }
    /** Opens the app on a page, after unlocking. */
    static PendingIntent open(Context c, String route) {
        Intent i = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse("avhabit:" + Uri.encode(route))).putExtra("avRoute", route).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static PendingIntent act(Context c, String action, JSONObject a) {
        Intent i = new Intent(c, HabitReceiver.class).setAction(action).setData(Uri.parse("avhabit:" + Uri.encode(a.optString("key")) + "/" + a.optString("d"))).putExtra("alert", a.toString());
        return PendingIntent.getBroadcast(c, 4, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void post(Context c, JSONObject a, JSONArray ticks, boolean loud) {
        NotificationManager nm = nm(c);
        if (nm == null) return;
        String key = a.optString("key"), d = a.optString("d"), title = a.optString("title");
        if ("nudge".equals(key)) {
            JSONArray l = a.optJSONArray("left");
            int n = 0;
            if (l != null) for (int i = 0; i < l.length(); i++) if (!ticked(ticks, l.optString(i), d)) n++;
            if (n == 0) return;
            title = n + (n == 1 ? " habit" : " habits") + " left for today";
        }
        channels(c, nm);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, loud ? ALARM : REMIND)
            .setSmallIcon(R.drawable.ic_stat_habit).setColor(0xFFC21F63).setContentTitle(title).setContentText(a.optString("body"))
            .setAutoCancel(true).setContentIntent(open(c, "#/habits"))
            .setCategory(loud ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH);
        JSONArray acts = a.optJSONArray("acts");
        if (acts != null) for (int i = 0; i < acts.length(); i++) {
            String x = acts.optString(i);
            if ("done".equals(x)) b.addAction(0, "Done", act(c, DONE, a));
            if ("later".equals(x)) b.addAction(0, a.optBoolean("loud") ? "In 10 min" : "In 30 min", act(c, LATER, a));
            if ("off".equals(x)) b.addAction(0, "Day off", act(c, OFF, a));
        }
        if (a.optBoolean("quiet")) b.setSilent(true);
        if (loud) {
            if (Build.VERSION.SDK_INT < 26) b.setSound(ring(), android.media.AudioManager.STREAM_ALARM).setVibrate(new long[] { 0, 600, 400, 600, 400 });
            b.setTimeoutAfter(10 * MIN).setDeleteIntent(act(c, GONE, a));
            // rings for up to 5 minutes, then stays without the ring
            try {
                JSONObject q = new JSONObject(a.toString()).put("loud", false).put("quiet", true).put("at", System.currentTimeMillis() + 5 * MIN);
                prefs(c).edit().putString("after", arr(prefs(c).getString("after", null)).put(q).toString()).commit();
            } catch (JSONException ignored) { }
        }
        Notification n = b.build();
        if (loud) n.flags |= Notification.FLAG_INSISTENT;
        try { nm.notify(TAG + ":" + key, 1, n); } catch (SecurityException ignored) { /* notifications aren't allowed */ }
    }

    /* ---------- a tap on it ---------- */

    private static void dropLater(Context c, String key) {
        JSONArray l = arr(prefs(c).getString("later", null)), left = new JSONArray();
        for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (x != null && !key.equals(x.optString("key"))) left.put(x); }
        prefs(c).edit().putString("later", left.toString()).apply();
    }
    static synchronized void tapped(Context c, String action, String alert) {
        JSONObject a = obj(alert);
        String key = a.optString("key");
        if (key.isEmpty()) return;
        NotificationManager nm = nm(c);
        dropLater(c, key);
        if (GONE.equals(action)) { schedule(c); return; }
        if (nm != null) nm.cancel(TAG + ":" + key, 1);
        try {
            if (LATER.equals(action)) {
                boolean loud = a.optBoolean("loud") || a.optBoolean("quiet");
                JSONObject x = new JSONObject(alert).put("loud", loud).put("at", System.currentTimeMillis() + (loud ? 10 : 30) * MIN);
                x.remove("quiet");
                prefs(c).edit().putString("later", arr(prefs(c).getString("later", null)).put(x).toString()).apply();
            } else if (!ticked(ticks(c), key, a.optString("d"))) {
                long n = prefs(c).getLong("n", 0) + 1;
                JSONObject x = new JSONObject().put("id", n + "-" + System.currentTimeMillis()).put("key", key).put("d", a.optString("d")).put("as", OFF.equals(action) ? "off" : "done");
                prefs(c).edit().putLong("n", n).putString("ticks", ticks(c).put(x).toString()).commit();
            }
        } catch (JSONException ignored) { }
        schedule(c);
        widgets(c);
        AkhilaNativePlugin.habitTapped();
    }
    /** The app has saved these. */
    static synchronized void taken(Context c, Set<String> ids) {
        JSONArray l = ticks(c), left = new JSONArray();
        for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (x != null && !ids.contains(x.optString("id"))) left.put(x); }
        prefs(c).edit().putString("ticks", left.toString()).apply();
        widgets(c);
    }
    /** A running timer's end (0: none). */
    static synchronized void timer(Context c, long at, String title, String body) {
        try { prefs(c).edit().putString("timer", at > 0 ? new JSONObject().put("at", at).put("title", title).put("body", body).toString() : null).apply(); } catch (JSONException ignored) { }
        NotificationManager nm = nm(c);
        if (at <= 0) { dropLater(c, "timer"); if (nm != null) nm.cancel(TAG + ":timer", 1); }
        schedule(c);
    }

    /* ---------- the widgets: numbers only ---------- */

    static void widgets(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] a = m.getAppWidgetIds(new ComponentName(c, HabitTodayWidget.class)), b = m.getAppWidgetIds(new ComponentName(c, HabitStreakWidget.class));
        if (a.length + b.length == 0) return;
        String today = day(System.currentTimeMillis());
        JSONObject days = plan(c).optJSONObject("days"), e = days == null ? null : days.optJSONObject(today);
        JSONArray ticks = ticks(c);
        if (a.length > 0) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
            v.setOnClickPendingIntent(R.id.w_box, open(c, "#/habits"));
            if (e == null) {
                v.setTextViewText(R.id.w_count, "–");
                v.setTextViewText(R.id.w_note, "Open the app once");
                v.setViewVisibility(R.id.w_bar, View.GONE);
            } else {
                int due = e.optInt("due"), done = e.optInt("done"), todos = 0;
                JSONArray l = e.optJSONArray("left"), t = e.optJSONArray("todos");
                if (l != null) for (int i = 0; i < l.length(); i++) for (int k = 0; k < ticks.length(); k++) {
                    JSONObject x = ticks.optJSONObject(k);
                    if (x != null && l.optString(i).equals(x.optString("key")) && today.equals(x.optString("d"))) { if ("off".equals(x.optString("as"))) due--; else done++; }
                }
                if (t != null) for (int i = 0; i < t.length(); i++) if (!ticked(ticks, t.optString(i), today)) todos++;
                v.setTextViewText(R.id.w_count, due == 0 ? "None" : done + " of " + due);
                v.setTextViewText(R.id.w_note, (due == 0 ? "asked for today" : done >= due ? "all done" : "habits done") + (todos == 0 ? "" : " · " + todos + (todos == 1 ? " to-do left" : " to-dos left")));
                v.setViewVisibility(R.id.w_bar, due == 0 ? View.GONE : View.VISIBLE);
                v.setProgressBar(R.id.w_bar, Math.max(1, due), Math.min(done, due), false);
            }
            m.updateAppWidget(a, v);
        }
        if (b.length > 0) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_streak);
            v.setOnClickPendingIntent(R.id.w_box, open(c, "#/habits"));
            int n = e == null ? 0 : e.optInt("streak");
            v.setTextViewText(R.id.w_count, e == null ? "–" : String.valueOf(n));
            v.setTextViewText(R.id.w_note, e == null ? "Open the app once" : n == 1 ? "day in a row" : "days in a row");
            m.updateAppWidget(b, v);
        }
        // a new day has new numbers: just after midnight, without waking the phone
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        Calendar x = Calendar.getInstance();
        x.add(Calendar.DAY_OF_MONTH, 1);
        x.set(Calendar.HOUR_OF_DAY, 0); x.set(Calendar.MINUTE, 0); x.set(Calendar.SECOND, 5); x.set(Calendar.MILLISECOND, 0);
        if (am != null) am.set(AlarmManager.RTC, x.getTimeInMillis(), fireIntent(c, 5, WIDGETS));
    }
}
