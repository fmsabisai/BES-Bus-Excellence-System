package na.bes.driver

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import com.google.zxing.BarcodeFormat
import com.journeyapps.barcodescanner.BarcodeView
import com.journeyapps.barcodescanner.DefaultDecoderFactory
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    val ui by lazy { Ui(this) }; private val h = Handler(Looper.getMainLooper())
    private var here: () -> Unit = {}; private var back: (() -> Unit)? = null; private var every: (() -> Unit)? = null // the open screen, the one before it, and what changes on it each second
    private var cam: BarcodeView? = null; private var granted: (() -> Unit)? = null; private var newer = ""

    override fun onCreate(b: Bundle?) {
        super.onCreate(b); onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) { override fun handleOnBackPressed() { back?.invoke() ?: moveTaskToBack(true) } })
        if (Store.signedIn) { trips(); refresh() } else login(); checkVersion()
    }
    override fun onResume() { super.onResume(); cam?.resume(); h.post(beat); if (Alarm.now?.state == Alarm.State.ASKING) startActivity(Alarm.open(this)); val t = Store.following; if (t.isNotEmpty() && Live.trip.isEmpty() && TripService.may(this)) TripService.start(this, t) }
    override fun onPause() { super.onPause(); cam?.pause(); h.removeCallbacksAndMessages(null) }
    private val beat = object : Runnable { override fun run() { every?.invoke(); h.postDelayed(this, 1000) } }

    private fun open(v: View, back: (() -> Unit)? = null, awake: Boolean = false, every: (() -> Unit)? = null) { cam?.pause(); cam = null; this.back = back; this.every = every; setContentView(v); if (awake) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); every?.invoke() }
    private fun say(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()
    private fun ask(title: String, body: String, vararg b: Pair<String, () -> Unit>) { AlertDialog.Builder(this).setTitle(title).setMessage(body).apply { b.getOrNull(0)?.let { (l, f) -> setPositiveButton(l) { _, _ -> f() } }; b.getOrNull(1)?.let { (l, f) -> setNegativeButton(l) { _, _ -> f() } }; b.getOrNull(2)?.let { (l, f) -> setNeutralButton(l) { _, _ -> f() } } }.show() }
    private fun send(action: String, args: JSONObject, ok: (Any?) -> Unit) = Api.work({ Api.call(action, args) }, { say(it.message.orEmpty()); if ((it as? ApiError)?.status == 401) login() }, ok)
    private fun refresh(then: () -> Unit = { here() }) = Api.work({ (Api.call("home") as? JSONObject)?.also(::keep) }, { if ((it as? ApiError)?.status == 401 && !Store.practice) { say("Please sign in again."); login() } else say(it.message.orEmpty()) }) { then() }
    private fun keep(r: JSONObject) { // only trips that are not finished: no old passenger lists on the phone
        Store.name = r.optJSONObject("me")?.str("name").orEmpty(); Store.help = r.str("help"); Store.office = r.str("office"); Store.limit = r.optInt("speedLimit", 100); val waiting = Store.trips.list()
        Store.trips = JSONArray(r.getJSONArray("trips").list().filter { it.str("status") in listOf("open", "full", "boarding", "departed") }.onEach { t -> if (Outbox.waiting > 0) waiting.firstOrNull { it.str("id") == t.str("id") }?.getJSONArray("people")?.list()?.filter { it.str("status") == "boarded" }?.forEach { Tickets.markBoarded(t, it.str("code")) } })
    }
    private fun checkVersion() = Api.work({ JSONObject(URL(Api.site + "app/version.json").openConnection().apply { connectTimeout = 8000; readTimeout = 8000 }.getInputStream().bufferedReader().use { it.readText() }) }) { if (it.optInt("code") > BuildConfig.VERSION_CODE) { newer = it.str("name"); if (back == null) here() } }

    // ---------- sign in ----------
    fun login() {
        here = ::login; val phone = ui.field("Cellphone number", InputType.TYPE_CLASS_PHONE); val pin = ui.field("6-digit PIN", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD); val err = ui.text("", 16f, RED, true); lateinit var go: TextView
        go = ui.button("Sign in") { go.isEnabled = false; err.text = ""; Store.practice = false
            Api.work({ (Api.call("login", json("phone" to phone.text.toString(), "pin" to pin.text.toString())) as JSONObject).also { if (it.str("role") !in listOf("driver", "owner")) { runCatching { Api.call("logout") }; Store.session = ""; throw ApiError(403, "This app is for bus drivers and owners. Please use the BES website.") } } }, { err.text = it.message; go.isEnabled = true }) { trips(); refresh() } }
        open(ui.page("BES Driver", "For drivers and bus owners", null, ui.column(ui.text("Sign in with the number and PIN that you use for BES.", 18f), phone, pin, err, go, ui.space(10), ui.quiet("Practise without an account") { Store.signOut(); Practice.reset(); Store.practice = true; trips(); refresh() }, ui.text("No account? The bus owner adds you on the BES website, and the office approves you.", 16f, GREY), ui.quiet("How to use this app") { web(Api.site + "app.html") }))) 
    }
    private fun leave() = ask("Sign out?", if (Live.trip.isNotEmpty()) "This phone is following a bus. Families cannot see it after you sign out." else "The passenger lists on this phone are deleted.", "Sign out" to { val real = !Store.practice; TripService.stop(this); val done = { Store.signOut(); login() }; if (real) Api.work({ runCatching { Outbox.send(null) { JSONObject() }; Api.call("logout") } }) { done() } else done() }, "Stay" to {})

    // ---------- trips ----------
    private fun line(t: JSONObject) = t.getJSONArray("stops").words().let { "${town(it.first())} to ${town(it.last())}" }
    private fun bus(t: JSONObject) = t.getJSONObject("bus").let { listOf(it.str("brand"), it.str("reg")).filter(String::isNotEmpty).joinToString(", ") }
    private fun people(t: JSONObject) = t.getJSONArray("people").list()
    fun trips() {
        here = ::trips; val l = Store.trips.list(); val word = mapOf("open" to "Taking bookings", "full" to "Ready to load", "boarding" to "Loading", "departed" to "On the road")
        open(ui.page(if (Store.practice) "Practice" else "Your trips", if (Store.practice) "Nothing here is real, and nothing is sent." else Store.name, null, ui.column(
            if (newer.isNotEmpty()) ui.card(ui.text("Version $newer of this app is ready.", strong = true), ui.button("Get it") { web(Api.site + "app.html") }) else null,
            *l.map { t -> ui.card(ui.title(line(t), 24f), ui.text(bus(t)), ui.text(word[t.str("status")].orEmpty() + if (t.str("status") == "boarding") ", leaves ${whenText(t.optLong("leaveAt"))}" else "", strong = true, color = BLUE), ui.button("Open") { trip(t.str("id")) }) }.toTypedArray(),
            if (l.isEmpty()) ui.card(ui.text("No trip is open for your bus.", 19f, strong = true), ui.text("The owner opens trips on the BES website.")) else null,
            ui.quiet("Look again") { refresh() }, ui.quiet("Test the sensors") { sensors(::trips) }, if (Store.practice) ui.quiet("Try the question after a jolt") { practiseAsk() } else null, ui.quiet(if (Store.practice) "Stop practising" else "Sign out") { if (Store.practice) { TripService.stop(this); Store.signOut(); login() } else leave() })))
    }
    private fun practiseAsk() { Alarm.felt(this, "practice", Felt(Kind.IMPACT, 5f, 24f), null, null); startActivity(Alarm.open(this)) }

    fun trip(id: String) {
        val t = Store.trip(id) ?: return trips(); here = { trip(id) }; val st = t.str("status"); if (st == "departed") return drive(id)
        val from = t.getJSONArray("stops").optString(0); val due = people(t).filter { it.str("from") == from && it.str("status") in listOf("paid", "boarded") }; val on = due.count { it.str("status") == "boarded" }
        val body = when (st) {
            "open" -> ui.column(ui.text("${due.size} of ${t.optInt("seats")} seats are paid.", 20f, strong = true), ui.text("Latest leaving time: ${whenText(t.optLong("leaveBy"))}."), ui.quiet("Leave without filling the bus") { ask("Stop selling seats?", "Passengers from the first town can no longer book. Seats in towns on the way stay open.", "Yes, stop" to { send("closeSales", json("tripId" to id)) { refresh() } }, "Go back" to {}) })
            "full" -> ui.column(ui.text("The bus is ready to load.", 20f, strong = true), ui.text("Drive to the pick-up point, then tell the passengers."), ui.button("Call boarding") { boarding(id) })
            else -> ui.column(ui.card(ui.title("$on of ${due.size}", 44f, BLUE), ui.text("passengers are on board", 18f), ui.text("Loading at ${t.str("place")}. Leaves ${whenText(t.optLong("leaveAt"))}.")), ui.button("Scan tickets", size = 22f) { scan(id) }.apply { minHeight = ui.dp(76) }, ui.button("Bus is leaving", NAVY) { depart(id) }, ui.quiet("Change time or place") { boarding(id) })
        }
        open(ui.page(line(t), bus(t), ::trips, ui.column(body, ui.quiet("Passenger list") { list(id) }, waiting())), ::trips)
    }
    private fun waiting() = if (Outbox.waiting > 0 && Outbox.note.isNotEmpty()) ui.card(ui.text(Outbox.note)) else null

    private fun boarding(id: String) {
        val t = Store.trip(id) ?: return trips(); val place = ui.field("Pick-up point", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES).apply { setText(t.str("place")) }; val b = { trip(id) }
        val go = { min: Int -> val now = System.currentTimeMillis(); send("callBoarding", json("tripId" to id, "place" to place.text.toString(), "boardFrom" to now, "leaveAt" to now + min * 60_000L)) { say("Passengers get an SMS now."); refresh { trip(id) } } }
        open(ui.page("Call boarding", "Every passenger gets an SMS with the place and time.", b, ui.column(ui.text("Where are you loading?", strong = true), place, ui.text("Loading starts now. When does the bus leave?", strong = true), ui.button("In 30 minutes") { go(30) }, ui.button("In 45 minutes") { go(45) }, ui.button("In 1 hour") { go(60) }, ui.button("In 2 hours") { go(120) })), b)
    }
    private fun list(id: String) {
        val t = Store.trip(id) ?: return trips(); val b = { trip(id) }; val word = mapOf("held" to ("Not paid" to AMBER), "paid" to ("Paid, not on board" to BLUE), "boarded" to ("On board" to GREEN), "done" to ("Got off" to GREY), "noshow" to ("Did not come" to GREY))
        open(ui.page("Passengers", if (Store.practice) "" else "List from ${whenText(Store.tripsAt)}", b, ui.column(*people(t).map { p -> val (w, k) = word[p.str("status")] ?: ("" to GREY); ui.card(ui.text("Seat ${p.optInt("seat")}: ${p.str("name")}", 19f, strong = true), ui.text("${town(p.str("from"))} to ${town(p.str("to"))}"), ui.text(w, strong = true, color = k), p.str("phone").ifEmpty { null }?.let { n -> ui.quiet("Call $n") { dial(n) } }) }.toTypedArray(), if (people(t).isEmpty()) ui.text("Nobody has booked yet.") else null)), b)
    }

    // ---------- scan ----------
    fun scan(id: String): Unit = need(listOf(Manifest.permission.CAMERA), "The camera reads the ticket code. No picture is kept.", { typed(id) }) { camera(id) }
    private fun camera(id: String) {
        val b = { trip(id); if (!Store.practice) refresh() }; here = {}; val beep = runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, 90) }.getOrNull(); val view = BarcodeView(this); val sheet = FrameLayout(this); var last = ""; var lastAt = 0L; var busy = false; var torch = false
        val num = ui.text("", 18f, WHITE, true); val total = { val t = Store.trip(id); val l = t?.let(::people).orEmpty(); num.text = "${l.count { it.str("status") == "boarded" }} on board, ${l.count { it.str("status") == "paid" }} still to come" }
        fun show(r: JSONObject) { val a = Tickets.say(r); val good = a.tone == Tone.GOOD; sheet.removeAllViews(); sheet.addView(result(a) { sheet.removeAllViews(); last = "" }, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM)); runCatching { beep?.startTone(if (good) ToneGenerator.TONE_PROP_ACK else ToneGenerator.TONE_PROP_NACK, 250) }; sheet.announceForAccessibility(a.title); total() }
        view.decoderFactory = DefaultDecoderFactory(listOf(BarcodeFormat.QR_CODE))
        view.decodeContinuous { r -> val code = r.text.orEmpty(); val now = System.currentTimeMillis(); if (busy || code.isEmpty() || code == last && now - lastAt < 4000) return@decodeContinuous; last = code; lastAt = now; busy = true; check(id, code) { busy = false; lastAt = System.currentTimeMillis(); show(it) } }
        val top = ui.column(ui.row(ui.button("‹  Back", 0x99071C40.toInt()) { b() }, ui.button("Light", 0x99071C40.toInt()) { torch = !torch; view.setTorch(torch) }, ui.button("Type it", 0x99071C40.toInt()) { typed(id) }), num.apply { gravity = Gravity.CENTER; background = ui.shape(0x99071C40.toInt()); pad(ui, 12, 10) }, pad = 16)
        val all = FrameLayout(this).apply { setBackgroundColor(Color.BLACK); addView(view, MATCH_PARENT, MATCH_PARENT); addView(Frame(this@MainActivity, ui.dp(250)), MATCH_PARENT, MATCH_PARENT); addView(top, MATCH_PARENT, WRAP_CONTENT); addView(sheet, MATCH_PARENT, MATCH_PARENT) }
        open(ui.safe(all, NAVY), b, true); cam = view; view.resume(); total()
    }
    fun result(a: Answer, next: () -> Unit): View { val k = when (a.tone) { Tone.GOOD -> GREEN; Tone.WAIT -> AMBER; Tone.BAD -> RED }; val sign = when (a.tone) { Tone.GOOD -> "✓"; Tone.WAIT -> "!"; Tone.BAD -> "✕" }
        return ui.column(LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL; addView(ui.text(sign, 40f, WHITE, true)); addView(ui.title(a.title, 28f, WHITE), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = ui.dp(16) }) }, *a.lines.map { ui.text(it, 19f, WHITE, it.startsWith("Seat")) }.toTypedArray(), ui.button("Next ticket", WHITE, k) { next() }, pad = 24, gap = 10).apply { setBackgroundColor(k); isClickable = true } }

    /** Asks BES. Without signal it uses the list on the phone and tells BES later. */
    private fun check(id: String, code: String, done: (JSONObject) -> Unit) = Api.work({
        val at = System.currentTimeMillis()
        try { (Api.call("scan", json("tripId" to id, "code" to code)) as JSONObject).also { r -> if (r.str("result") in listOf("ok", "already")) Store.change(id) { Tickets.markBoarded(it, r.str("code")) } } }
        catch (e: ApiError) { if (!e.wait) throw e; Tickets.offline(Store.trip(id) ?: throw e, code).also { r -> if (r.str("result") == "ok") { Store.change(id) { Tickets.markBoarded(it, r.str("code")) }; Outbox.add("scan", json("tripId" to id, "code" to code, "at" to at)) } } }
    }, { say(it.message.orEmpty()); done(json("result" to "unknown")) }, done)
    private fun typed(id: String) {
        val b = { trip(id) }; val f = ui.field("6-letter code", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS); val out = FrameLayout(this)
        open(ui.page("Type the code", "It is under the square on the ticket.", b, ui.column(f, ui.button("Check") { val c = f.text.toString().trim(); if (c.isNotEmpty()) check(id, if (Store.practice) "BES-PRACTICE:$c" else c) { out.removeAllViews(); out.addView(result(Tickets.say(it)) { out.removeAllViews(); f.setText("") }) } }, out, ui.quiet("Use the camera") { scan(id) })), b)
    }

    // ---------- leave and drive ----------
    private fun depart(id: String, missing: String = ""): Unit = need(listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION) + if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList(),
        "Families follow the bus with the location of this phone, from now until the last town. After that it stops. Choose “Precise” and “While using the app”.", null) {
        send("depart", json("tripId" to id, "missing" to missing.ifEmpty { null })) { r -> val a = (r as? JSONObject)?.optJSONArray("ask")?.list()
            if (a != null) ask("${a.size} not checked in", a.joinToString("\n") { "Seat ${it.optInt("seat")}: ${it.str("name")}" } + "\n\nIf they did not come, their seats open for people on the way.", "All are on the bus" to { depart(id, "onboard") }, "They did not come" to { depart(id, "left") }, "Wait" to {})
            else { TripService.start(this, id); refresh { drive(id) } } }
    }
    fun drive(id: String) {
        val t = Store.trip(id) ?: return trips(); here = { drive(id) }; val next = ui.title("", 34f); val left = ui.text("", 22f, BLUE, true); val speed = ui.title("", 64f); val state = ui.text("", 17f); val arrive = ui.quiet("") {}; val restart = ui.button("Follow the bus with this phone") { need(listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), "Families follow the bus with the location of this phone.", null) { TripService.start(this, id) } }
        var stop = ""; arrive.setOnClickListener { val s = stop; if (s.isNotEmpty()) ask("Is the bus in ${town(s)}?", "Passengers for ${town(s)} are marked as off the bus.", "Yes, we are there" to { send("atStop", json("tripId" to id, "stop" to s)) { refresh { val n = Store.trip(id); if (n == null) { TripService.stop(this); say("The trip has ended. Thank you for driving safely."); trips() } else { Live.next = n.optJSONObject("next"); drive(id) } } } }, "Not yet" to {}) }
        val sos = HoldButton(ui, "Hold for emergency", 0xFF7A0A1A.toInt(), RED, WHITE, 1800) { Alarm.sos(id, Live.lat, Live.lng); Api.work({ Outbox.send(null) { JSONObject() } }); startActivity(Alarm.open(this)) }
        open(ui.page(line(t), bus(t), ::trips, ui.column(ui.card(ui.text("Next town", 16f, GREY), next, left), LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL; addView(speed); addView(ui.text("  km/h", 20f, GREY)) }, state, restart, arrive, ui.row(ui.quiet("Scan tickets") { scan(id) }, ui.quiet("Passengers") { list(id) }), ui.text("Keep the phone in its holder and charging. Do not touch it while you drive.", 16f, GREY), if (Store.practice) ui.quiet("Try the question after a jolt") { practiseAsk() } else null), sos), ::trips, true) {
            val n = Live.next ?: t.optJSONObject("next"); stop = n?.str("stop").orEmpty(); next.text = town(stop).ifEmpty { "–" }; left.text = if (n != null) "${n.optInt("left")} km, about ${clock(n.optLong("eta"))}" else ""; arrive.text = "We are in ${town(stop)}"; arrive.visibility = if (stop.isEmpty()) View.GONE else View.VISIBLE
            val on = Live.trip == id; restart.visibility = if (on) View.GONE else View.VISIBLE; speed.text = if (on && Live.fix) "${Math.round(Live.kmh)}" else "–"; speed.setTextColor(if (Live.kmh > Store.limit + 2) RED else NAVY)
            state.text = when { !on -> Live.message.ifEmpty { "Families cannot see this bus now." }; Live.message.isNotEmpty() -> Live.message; !Live.fix -> "Looking for the GPS signal. Put the phone near the window."; Outbox.note.isNotEmpty() -> Outbox.note; Store.practice -> "Practice: the sensors work, but nothing is sent."; Outbox.sentAt > 0 -> "Families can see the bus. Last sent ${clock(Outbox.sentAt)}."; else -> "Sending the first position." }
            if (!Store.practice && Live.trip.isEmpty() && Live.message.startsWith("The trip has ended")) { say(Live.message); Live.message = ""; refresh { trips() } }
        }
    }

    // ---------- sensors ----------
    fun sensors(b: () -> Unit) {
        val sm = getSystemService(android.hardware.SensorManager::class.java); val acc = sm.getDefaultSensor(1); val gyr = sm.getDefaultSensor(4); val a = Meter(this, ui, "Force", "g", 4f); val g = Meter(this, ui, "Turning", "°/s", 360f)
        val l = object : android.hardware.SensorEventListener { override fun onAccuracyChanged(s: android.hardware.Sensor?, i: Int) = Unit; override fun onSensorChanged(e: android.hardware.SensorEvent) { val v = V3(e.values[0], e.values[1], e.values[2]).len; if (e.sensor.type == 1) a.set(v / 9.80665f) else g.set(v * 57.29578f) } }
        val out = { sm.unregisterListener(l); b() }; acc?.let { sm.registerListener(l, it, 20_000) }; gyr?.let { sm.registerListener(l, it, 20_000) }; here = {}
        open(ui.page("Test the sensors", "Move and turn the phone. The bars must move.", out, ui.column(a, g, ui.card(ui.text(if (acc == null) "This phone has no movement sensor. It can follow the bus, but it cannot feel a jolt." else if (gyr == null) "This phone has no gyroscope. It feels jolts, but not sharp turns, and is easier to fool." else "This phone has both sensors.", strong = true), acc?.let { ui.text("It can measure up to ${Math.round(it.maximumRange / 9.81f)} g.") }), ui.text("Without movement, Force shows 1 g. That is gravity."), ui.text("Put the phone in a firm holder. In a pocket or loose on the dashboard it asks too often.", 16f, GREY))), out)
    }

    // ---------- permissions ----------
    private fun need(p: List<String>, why: String, no: (() -> Unit)?, ok: () -> Unit) {
        val must = p.filter { it != Manifest.permission.POST_NOTIFICATIONS && it != Manifest.permission.ACCESS_COARSE_LOCATION }; if (p.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) return ok()
        if (must.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED } && Store.read("asked").contains("n")) return ok()
        ask("May the app use this?", why, "Continue" to { granted = { if (must.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) ok() else no?.invoke() ?: ask("Not allowed yet", "Open the settings of the app, press Permissions and allow it.", "Open settings" to { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) }, "Go back" to {}) }; if (Manifest.permission.POST_NOTIFICATIONS in p) Store.write("asked", "n"); requestPermissions(p.toTypedArray(), 1) }, "Not now" to { no?.invoke() })
    }
    override fun onRequestPermissionsResult(code: Int, p: Array<String>, r: IntArray) { super.onRequestPermissionsResult(code, p, r); granted?.invoke(); granted = null }
}

/** The square that shows where to hold the ticket. */
private class Frame(c: android.content.Context, private val size: Int) : View(c) {
    private val p = android.graphics.Paint(1).apply { color = WHITE; style = android.graphics.Paint.Style.STROKE; strokeWidth = size / 40f; strokeCap = android.graphics.Paint.Cap.ROUND }
    override fun onDraw(c: android.graphics.Canvas) { val x = (width - size) / 2f; val y = height * .28f; val e = size * .2f; val s = size.toFloat(); for ((a, b, k, m) in listOf(listOf(x, y, 1f, 1f), listOf(x + s, y, -1f, 1f), listOf(x, y + s, 1f, -1f), listOf(x + s, y + s, -1f, -1f))) { c.drawLine(a, b, a + e * k, b, p); c.drawLine(a, b, a, b + e * m, p) } }
}
private class Meter(c: android.content.Context, ui: Ui, label: String, private val unit: String, private val top: Float) : LinearLayout(c) {
    private val num = ui.title("–", 34f, BLUE); private val bar = View(c).apply { setBackgroundColor(BLUE); pivotX = 0f; scaleX = 0f }; private var peak = 0f
    init { orientation = VERTICAL; background = ui.shape(PALE, 18); setPadding(ui.dp(18), ui.dp(14), ui.dp(18), ui.dp(18)); addView(ui.text(label, 16f, GREY)); addView(num); addView(bar, LayoutParams(MATCH_PARENT, ui.dp(12))) }
    fun set(v: Float) { peak = maxOf(v, peak * .97f); num.text = if (top < 10) "%.1f %s".format(java.util.Locale.US, peak, unit) else "${Math.round(peak)} $unit"; bar.scaleX = (peak / top).coerceIn(0f, 1f) }
}
