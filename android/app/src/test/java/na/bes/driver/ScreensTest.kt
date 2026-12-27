package na.bes.driver

import android.Manifest
import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.hardware.Sensor
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import java.io.File
import java.time.Duration
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.SensorEventBuilder
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.shadows.ShadowSensor

/** Opens the real screens and the real service with Android's own code on a computer. With BES_TEST_SITE it talks to a BES example server (npm run demo). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h760dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScreensTest {
    private val app get() = RuntimeEnvironment.getApplication(); private val out = System.getenv("BES_SHOTS")
    @Before fun clean() {
        Store.open(app); Store.signOut(); Practice.reset(); Live.trip = ""; Live.next = null; Live.message = ""; Live.fixAt = 0; Alarm.answer(Alarm.State.HELP); Alarm.close(app); Api.site = "http://127.0.0.1:9/"
        shadowOf(app).grantPermissions(Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS)
        val s = shadowOf(app.getSystemService(SensorManager::class.java)); for (k in listOf(Sensor.TYPE_ACCELEROMETER, Sensor.TYPE_GYROSCOPE)) { val x = ShadowSensor.newInstance(k); shadowOf(x).setMaximumRange(if (k == 1) 78.4f else 35f); s.addSensor(x) }
        shadowOf(app.getSystemService(LocationManager::class.java)).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
    }
    private fun rest(ms: Long = 200) { repeat(12) { Thread.sleep(ms / 12); shadowOf(Looper.getMainLooper()).idle() } }
    private fun all(v: View): List<TextView> = (if (v is TextView) listOf(v) else emptyList()) + ((v as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { all(g.getChildAt(it)) } } ?: emptyList())
    private fun words(a: Activity) = all(a.findViewById(android.R.id.content)).filter { it.isShown || it.visibility == View.VISIBLE }.joinToString("\n") { it.text }
    private fun see(a: Activity, s: String) { var i = 0; while (s !in words(a) && i++ < 40) rest(250); assertTrue("Not seen: $s\n${words(a)}", s in words(a)) }
    private fun press(a: Activity, s: String) { val v = all(a.findViewById(android.R.id.content)).firstOrNull { it.isClickable && it.text.startsWith(s) }; assertNotNull("No button $s\n${words(a)}", v); v!!.performClick(); rest() }
    private fun shot(a: Activity, name: String) { rest(); val v = a.window.decorView; v.measure(View.MeasureSpec.makeMeasureSpec(720, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(1520, View.MeasureSpec.EXACTLY)); v.layout(0, 0, 720, 1520)
        for (t in all(v)) if (t.layout != null && t.isClickable) for (l in 0 until t.lineCount) assertEquals("cut text: ${t.text}", 0, t.layout.getEllipsisCount(l))
        if (out == null) return; val b = Bitmap.createBitmap(720, 1520, Bitmap.Config.ARGB_8888); v.draw(Canvas(b)); if (name == "scan") ticket(b); File(out, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    private fun ticket(b: Bitmap) { val m = com.google.zxing.qrcode.QRCodeWriter().encode("BES-PRACTICE:ok", com.google.zxing.BarcodeFormat.QR_CODE, 420, 420); for (y in 0 until 420) for (x in 0 until 420) b.setPixel(150 + x, 466 + y, if (m[x, y]) 0xFF071C40.toInt() else -1) } // what the camera would see
    private fun dialog(): android.app.AlertDialog { var i = 0; while (ShadowAlertDialog.getLatestAlertDialog()?.isShowing != true && i++ < 40) rest(); return ShadowAlertDialog.getLatestAlertDialog() }
    private fun onScreen(a: Activity, s: String) { val v = all(a.findViewById(android.R.id.content)).first { it.text.startsWith(s) }; val r = android.graphics.Rect(); assertTrue("$s is not on the first screen", v.height > 0 && v.getGlobalVisibleRect(r) && r.height() == v.height) }
    private fun main() = Robolectric.buildActivity(MainActivity::class.java).setup().also { rest() }.get()

    @Test fun `every screen, in practice`() {
        val a = main(); see(a, "Sign in with the number"); shot(a, "login"); press(a, "Practise"); see(a, "Windhoek to Otjiwarongo"); shot(a, "trips"); press(a, "Open"); see(a, "0 of 2"); shot(a, "loading"); press(a, "Scan tickets"); see(a, "still to come")
        val d = a.findViewById<ViewGroup>(android.R.id.content); d.addView(a.result(Tickets.say(json("result" to "ok", "from" to "windhoek", "to" to "otjiwarongo", "seats" to org.json.JSONArray(listOf(json("seat" to 1, "name" to "Anna Example")))))) {}, android.widget.FrameLayout.LayoutParams(-1, -2, 80)); shot(a, "scan"); d.removeViewAt(d.childCount - 1)
        press(a, "Type it"); a.let { all(it.findViewById(android.R.id.content)).first { t -> t is android.widget.EditText }.text = "other" }; press(a, "Check"); see(a, "another bus"); shot(a, "wrong"); press(a, "Next ticket"); all(a.findViewById(android.R.id.content)).first { t -> t is android.widget.EditText }.text = "used"; press(a, "Check"); see(a, "Welcome on board"); press(a, "‹"); press(a, "Passenger list"); see(a, "On board"); shot(a, "list"); press(a, "‹"); press(a, "Change time"); shot(a, "boarding"); press(a, "‹")
        press(a, "Bus is leaving"); val q = dialog(); assertTrue(shadowOf(q).message.contains("Seat")); q.getButton(-1).performClick(); rest(600); assertEquals("practice", shadowOf(app).nextStartedService.getStringExtra("trip")); see(a, "Okahandja")
        Live.trip = "practice"; Live.kmh = 96f; Live.fixAt = System.currentTimeMillis() + 60_000; Live.lat = -21.5; Live.lng = 16.9; a.drive("practice"); shot(a, "drive"); a.sensors {}; see(a, "both sensors"); shot(a, "sensors")
        Alarm.felt(app, "practice", Felt(Kind.IMPACT, 5f, 24f), null, null); val x = Robolectric.buildActivity(AskActivity::class.java).setup().get(); see(x, "Is everyone OK?"); shot(x, "ask"); for (w in listOf("Yes, everyone", "Nobody is hurt", "We need help")) onScreen(x, w); press(x, "We need help"); see(x, "Call police"); shot(x, "help"); press(x, "False alarm"); assertNull(Alarm.now)
        Alarm.felt(app, "practice", Felt(Kind.IMPACT, 5f, 24f), null, null); val y = Robolectric.buildActivity(AskActivity::class.java).setup().get(); press(y, "Nobody is hurt"); shot(y, "problem")
    }
    @Test fun `big letters fit too`() { RuntimeEnvironment.setFontScale(1.3f); val a = main(); press(a, "Practise"); see(a, "Windhoek to Otjiwarongo"); press(a, "Open"); shot(a, "big-loading"); Alarm.felt(app, "practice", Felt(Kind.IMPACT, 5f, 24f), null, null); Robolectric.buildActivity(AskActivity::class.java).setup().get().let { x -> shot(x, "big-ask"); for (w in listOf("Yes, everyone", "We need help")) onScreen(x, w) }; RuntimeEnvironment.setFontScale(1f) }

    /** The whole way with a real server: sign in, scan, leave, send the place, feel a crash, answer. */
    @Test fun `a day with the server`() {
        val site = System.getenv("BES_TEST_SITE"); assumeTrue(site != null); Api.site = site!!; val a = main()
        val f = all(a.findViewById(android.R.id.content)).filter { it is android.widget.EditText }; f[0].text = "0815550101"; f[1].text = "123456"; press(a, "Sign in"); see(a, "Look again"); rest(1500); assertTrue(Store.session.isNotEmpty())
        val t = Store.trips.list().first { it.str("status") == "boarding" }; val id = t.str("id"); a.trip(id); see(a, "passengers are on board")
        val p = t.getJSONArray("people").list().first { it.str("status") == "paid" }; assertEquals("ok", (Api.call("scan", json("tripId" to id, "code" to p.str("code"))) as JSONObject).str("result")); assertEquals("already", (Api.call("scan", json("tripId" to id, "code" to p.str("code"))) as JSONObject).str("result")); assertEquals("unknown", (Api.call("scan", json("tripId" to id, "code" to "nope")) as JSONObject).str("result"))
        press(a, "Bus is leaving"); dialog().getButton(-1).performClick(); see(a, "Next town"); assertEquals(id, shadowOf(app).nextStartedService.getStringExtra("trip"))

        val c = Robolectric.buildService(TripService::class.java, android.content.Intent().putExtra("trip", id)).create().startCommand(0, 1); rest(2500); val sensors = shadowOf(app.getSystemService(SensorManager::class.java)); val sm = app.getSystemService(SensorManager::class.java); val acc = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)!!; val lm = shadowOf(app.getSystemService(LocationManager::class.java))
        fun go(speed: Float) { lm.simulateLocation(Location(LocationManager.GPS_PROVIDER).apply { latitude = -22.5; longitude = 17.08; accuracy = 5f; this.speed = speed; time = System.currentTimeMillis(); elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos() }); looper() }
        fun move(ms: Int, x: Float) { var i = 0; while (i < ms) { SystemClock.setCurrentTimeMillis(SystemClock.uptimeMillis() + 5); sensors.sendSensorEventToListeners(SensorEventBuilder.newBuilder().setSensor(acc).setTimestamp(SystemClock.elapsedRealtimeNanos()).setValues(floatArrayOf(x * 9.81f, 0f, 9.81f)).build()); i += 5 } }
        for (i in 1..4) { go(22f); move(1000, 0f) }; assertEquals(80, Math.round(Live.kmh / 10) * 10); assertNull(Alarm.now); move(110, -7.5f); go(0f); move(2500, 0f); go(0f); move(1000, 0f); assertNotNull("the crash is felt", Alarm.now); assertEquals(Alarm.State.ASKING, Alarm.now!!.state)
        rest(3000); val home = { Api.call("home") as JSONObject }
        val asks = { (Api.call("position", json("tripId" to id)) as JSONObject).optJSONObject("ask") }
        assertEquals(Alarm.now!!.ref, asks()!!.str("ref")); assertEquals(0, home().getJSONArray("incidents").length()); assertEquals(BuildConfig.VERSION_NAME, home().getJSONArray("trips").list().first { it.str("id") == id }.getJSONObject("phone").str("app"))
        val x = Robolectric.buildActivity(AskActivity::class.java).setup().get(); press(x, "Yes, everyone is OK"); rest(3000); assertNull(asks()); assertEquals(0, home().getJSONArray("incidents").length()); assertEquals(0, Outbox.waiting); c.destroy()
    }
    private fun looper() { for (t in Thread.getAllStackTraces().keys) if (t.name == "sensors") (t as? android.os.HandlerThread)?.looper?.let { shadowOf(it).idle() }; shadowOf(Looper.getMainLooper()).idle() }
}
