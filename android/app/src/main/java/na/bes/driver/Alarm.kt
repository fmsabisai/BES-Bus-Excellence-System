package na.bes.driver

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.UUID

/**
 * One question to the driver after a hard jolt: is everyone OK?
 * BES hears of the jolt at once, because the phone may not survive. The server waits for the driver's answer before it tells anyone.
 */
object Alarm {
    enum class State { ASKING, OK, PROBLEM, HELP, SILENT }
    class Now(val ref: String, val id: String, val kind: String, val until: Long, var state: State, val lat: Double?, val lng: Double?)
    @Volatile var now: Now? = null; private set
    const val SECONDS = 60 // the server waits 75
    private val answered = mutableSetOf<String>()

    /** The sensors felt a crash. */
    @Synchronized fun felt(c: Context, tripId: String, f: Felt, lat: Double?, lng: Double?) {
        if (now?.state == State.ASKING) return; val ref = UUID.randomUUID().toString()
        Outbox.add("phoneEvent", json("tripId" to tripId, "kind" to f.kind.id, "g" to round(f.g), "dv" to round(f.dvKmh), "ask" to true, "ref" to ref, "at" to System.currentTimeMillis(), "lat" to lat, "lng" to lng), true)
        now = Now(ref, "", f.kind.id, System.currentTimeMillis() + SECONDS * 1000, State.ASKING, lat, lng); show(c)
    }
    /** BES asks, because the tracker in the bus felt something. */
    @Synchronized fun asked(c: Context, id: String, ref: String, kind: String) {
        if (id in answered || ref.isNotEmpty() && (ref in answered || ref == now?.ref) || now?.state == State.ASKING) return
        now = Now(ref, id, kind, System.currentTimeMillis() + SECONDS * 1000, State.ASKING, null, null); show(c)
    }
    /** The driver holds the emergency button. No question: help is asked for at once. */
    @Synchronized fun sos(tripId: String, lat: Double?, lng: Double?) {
        val ref = UUID.randomUUID().toString(); Outbox.add("phoneEvent", json("tripId" to tripId, "kind" to "sos", "ref" to ref, "at" to System.currentTimeMillis(), "lat" to lat, "lng" to lng), true)
        now = Now(ref, "", "sos", 0, State.HELP, lat, lng)
    }
    @Synchronized fun answer(s: State) {
        val n = now ?: return; if (n.state == s || n.state == State.OK) return; n.state = s; if (n.ref.isNotEmpty()) answered += n.ref; if (n.id.isNotEmpty()) answered += n.id
        val how = when (s) { State.OK -> "ok"; State.PROBLEM -> "problem"; State.HELP -> "help"; else -> "none" }
        Outbox.add("alarmReply", json("id" to n.id, "ref" to n.ref, "reply" to how), true)
    }
    /** True when the time ran out just now. */
    fun tick(): Boolean { val n = now ?: return false; if (n.state != State.ASKING || System.currentTimeMillis() < n.until) return false; answer(State.SILENT); return true }
    fun close(c: Context) { if (now?.state != State.ASKING) now = null; c.getSystemService(NotificationManager::class.java).cancel(2) }
    private fun round(v: Float) = Math.round(v * 10) / 10.0

    fun open(c: Context) = Intent(c, AskActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    private fun show(c: Context) { // a screen over everything, also when the phone is locked
        val tap = PendingIntent.getActivity(c, 2, open(c), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, "ask") else @Suppress("DEPRECATION") Notification.Builder(c).setPriority(Notification.PRIORITY_MAX)
        c.getSystemService(NotificationManager::class.java).notify(2, b.setSmallIcon(R.drawable.ic_bus).setContentTitle("Is everyone OK?").setContentText("The phone felt a hard jolt. Tap to answer.").setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setContentIntent(tap).setFullScreenIntent(tap, true).build())
        runCatching { c.startActivity(open(c)) } // works while the app is on the screen, as it is while driving
    }
}
