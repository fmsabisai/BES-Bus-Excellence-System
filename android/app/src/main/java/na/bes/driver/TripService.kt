package na.bes.driver

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

/** What the screen shows about the phone while the bus is on the road. */
object Live {
    @Volatile var trip = ""; @Volatile var kmh = 0f; @Volatile var fixAt = 0L; @Volatile var lat: Double? = null; @Volatile var lng: Double? = null
    @Volatile var gyro = false; @Volatile var accel = 0f; @Volatile var force = 0f; @Volatile var turn = 0f; @Volatile var next: JSONObject? = null; @Volatile var message = ""
    val fix get() = System.currentTimeMillis() - fixAt < 15_000
}

/** Runs from "Bus is leaving" to the last town, also with the screen off. Android shows a notice all that time. */
class TripService : Service(), SensorEventListener, LocationListener {
    private lateinit var thread: HandlerThread; private lateinit var h: Handler; private val io = Executors.newSingleThreadExecutor(); private val sending = AtomicBoolean(false)
    private var lock: PowerManager.WakeLock? = null; private var trip = ""; private var detector: CrashDetector? = null
    private var lastPoint = 0L; private var lastSend = 0L; private var lastStyle = 0L; private var t0 = 0L

    override fun onBind(i: Intent?): IBinder? = null
    override fun onStartCommand(i: Intent?, flags: Int, startId: Int): Int {
        val id = i?.getStringExtra("trip") ?: Store.following
        if (i?.action == "stop" || id.isEmpty() || !may(this)) { end(""); return START_NOT_STICKY }
        try { val n = notice(this, "The bus is on the road", "Families can follow it. Keep the phone in its holder and charging."); if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(1, n) }
        catch (e: Exception) { remind(this); stopSelf(); return START_NOT_STICKY } // Android does not let us start again by ourselves: the driver must tap
        if (trip != id) begin(id); return START_STICKY
    }

    @SuppressLint("MissingPermission", "WakelockTimeout")
    private fun begin(id: String) {
        if (trip.isNotEmpty()) stopSensors(); trip = id; Store.following = id; Live.trip = id; Live.message = ""; Live.next = Store.trip(id)?.optJSONObject("next")
        thread = HandlerThread("sensors").also { it.start() }; h = Handler(thread.looper); t0 = SystemClock.elapsedRealtimeNanos()
        lock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bes:trip").also { it.acquire(16 * 3600_000L) }
        val s = getSystemService(SensorManager::class.java); val acc = s.getDefaultSensor(Sensor.TYPE_ACCELEROMETER); val gyr = s.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
        Live.gyro = gyr != null; Live.accel = (acc?.maximumRange ?: 0f) / 9.81f
        if (acc != null) { detector = CrashDetector(Live.accel.coerceAtLeast(2f), gyr != null); s.registerListener(this, acc, 5000, h); gyr?.let { s.registerListener(this, it, 5000, h) } }
        val l = getSystemService(LocationManager::class.java)
        for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) if (p in l.allProviders) runCatching { l.requestLocationUpdates(p, if (p == LocationManager.GPS_PROVIDER) 1000L else 10_000L, 0f, this, thread.looper) }
        Outbox.add("phoneOn", json("tripId" to id, "device" to phone().put("model", "${Build.MANUFACTURER} ${Build.MODEL}").put("os", "Android ${Build.VERSION.RELEASE}").put("app", BuildConfig.VERSION_NAME).put("gyro", Live.gyro).put("accel", Math.round(Live.accel))))
        h.post(beat)
    }
    private fun phone(): JSONObject { // the random number of the app and the battery
        val b = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)); val lv = b?.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) ?: 0; val sc = b?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        return json("id" to Store.device, "battery" to lv * 100 / sc.coerceAtLeast(1), "charging" to ((b?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0))
    }

    private val beat = object : Runnable { override fun run() { if (Alarm.tick()) lastSend = 0; val urgent = Alarm.now?.state == Alarm.State.ASKING; if (System.currentTimeMillis() - lastSend > if (urgent) 5_000 else 15_000) send(); h.postDelayed(this, 1000) } }
    private fun send() {
        lastSend = System.currentTimeMillis(); if (!sending.compareAndSet(false, true)) return; val id = trip
        io.execute {
            try {
                val r = Outbox.send(id) { phone() } ?: return@execute; r.optJSONObject("next")?.let { Live.next = it }
                r.optJSONObject("ask")?.let { Alarm.asked(this, it.str("id"), it.str("ref"), it.str("kind")) }
                if (r.optBoolean("other")) h.post { end("Another phone is following this bus now.") } else if (!r.optBoolean("on", true)) h.post { end("The trip has ended. Thank you for driving safely.") }
            } catch (e: Exception) { android.util.Log.w("BES", "send", e) } finally { sending.set(false) }
        }
    }

    // ---------- movement ----------
    override fun onAccuracyChanged(s: Sensor?, a: Int) = Unit
    override fun onSensorChanged(e: SensorEvent) {
        val d = detector ?: return; val t = seconds(e.timestamp); val v = V3(e.values[0], e.values[1], e.values[2])
        if (e.sensor.type == Sensor.TYPE_GYROSCOPE) { Live.turn = v.len; d.onGyro(t, v); return }
        val a = v * (1 / 9.80665f); Live.force = a.len; d.onAccel(t, a)?.let(::felt)
    }
    private fun seconds(ns: Long): Double { // a few phones count sensor time from another start than the GPS
        val n = SystemClock.elapsedRealtimeNanos(); return ((if (kotlin.math.abs(n - ns) > 2_000_000_000L) n else ns) - t0) / 1e9
    }
    private fun felt(f: Felt) {
        if (f.kind == Kind.IMPACT || f.kind == Kind.ROLLOVER) { Alarm.felt(this, trip, f, Live.lat, Live.lng); lastSend = 0; send(); return }
        val n = System.currentTimeMillis(); if (f.kind == Kind.BUMP && n - lastStyle < 60_000) return; lastStyle = n
        Outbox.add("phoneEvent", json("tripId" to trip, "kind" to f.kind.id, "g" to Math.round(f.g * 10) / 10.0, "at" to n))
    }

    // ---------- place ----------
    override fun onLocationChanged(l: Location) {
        val n = System.currentTimeMillis(); val gps = l.provider == LocationManager.GPS_PROVIDER; if (!gps && Live.fix) return; if (l.accuracy > 300) return
        if (l.hasSpeed() && gps) { Live.kmh = l.speed * 3.6f; detector?.onSpeed(seconds(l.elapsedRealtimeNanos), Live.kmh) }
        Live.lat = l.latitude; Live.lng = l.longitude; if (gps) Live.fixAt = n
        if (n - lastPoint < if (Live.kmh > 5) 4500 else 20_000) return; lastPoint = n
        Outbox.point(json("t" to n - (SystemClock.elapsedRealtimeNanos() - l.elapsedRealtimeNanos).coerceAtLeast(0) / 1_000_000, "lat" to Math.round(l.latitude * 1e5) / 1e5, "lng" to Math.round(l.longitude * 1e5) / 1e5, "kmh" to Math.round(Live.kmh)))
    }
    override fun onProviderDisabled(p: String) { if (p == LocationManager.GPS_PROVIDER) Live.message = "Location is switched off on this phone. Families cannot see the bus." }
    override fun onProviderEnabled(p: String) { if (p == LocationManager.GPS_PROVIDER) Live.message = "" }
    @Deprecated("Old phones call this") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) = Unit

    private fun stopSensors() { getSystemService(SensorManager::class.java).unregisterListener(this); getSystemService(LocationManager::class.java).removeUpdates(this); if (::h.isInitialized) h.removeCallbacksAndMessages(null); if (::thread.isInitialized) thread.quitSafely(); lock?.let { if (it.isHeld) it.release() }; lock = null; detector = null }
    private fun end(why: String) { Store.following = ""; Live.trip = ""; Live.kmh = 0f; Live.message = why; stopSensors(); trip = ""; @Suppress("DEPRECATION") stopForeground(true); if (why.isNotEmpty() && may(this)) getSystemService(NotificationManager::class.java).notify(3, notice(this, "BES Driver", why, false)); stopSelf() }
    override fun onDestroy() { if (trip.isNotEmpty()) { stopSensors(); Live.trip = "" }; io.shutdown(); super.onDestroy() }

    companion object {
        fun may(c: Context) = c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        fun start(c: Context, trip: String) { val i = Intent(c, TripService::class.java).putExtra("trip", trip); if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i) }
        fun stop(c: Context) { Store.following = ""; c.stopService(Intent(c, TripService::class.java)); Live.trip = "" }
        fun notice(c: Context, title: String, text: String, on: Boolean = true): Notification {
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, "trip") else @Suppress("DEPRECATION") Notification.Builder(c)
            return b.setSmallIcon(R.drawable.ic_bus).setContentTitle(title).setContentText(text).setStyle(Notification.BigTextStyle().bigText(text)).setOngoing(on).setAutoCancel(!on).setContentIntent(PendingIntent.getActivity(c, 1, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()
        }
        fun remind(c: Context) = c.getSystemService(NotificationManager::class.java).notify(3, notice(c, "Tap to follow the bus again", "Families cannot see the bus until you open BES Driver.", false))
    }
}

/** The phone was switched off and on during a trip. Android wants the driver to open the app again. */
class BootReceiver : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) { if (i.action == Intent.ACTION_BOOT_COMPLETED && Store.following.isNotEmpty()) TripService.remind(c) } }
