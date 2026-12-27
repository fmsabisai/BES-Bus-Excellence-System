package na.bes.driver

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import java.io.File
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

class BesApp : Application() {
    override fun onCreate() {
        super.onCreate(); Store.open(this)
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannels(listOf(
            NotificationChannel("trip", "Trip on the road", NotificationManager.IMPORTANCE_LOW),
            NotificationChannel("ask", "Is everyone OK?", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null); enableVibration(false); lockscreenVisibility = 1 },
        ))
    }
}

/** What the app keeps on the phone, in its private folder and never in a backup. Lists of passengers go when the trip ends or the driver signs out. */
object Store {
    private lateinit var p: SharedPreferences; private lateinit var dir: File; lateinit var app: Context; private set
    fun open(c: Context) { app = c.applicationContext; p = c.getSharedPreferences("bes", Context.MODE_PRIVATE); dir = c.filesDir; Outbox.load() }

    private fun text(k: String) = p.getString(k, "").orEmpty()
    private fun put(k: String, v: String) = p.edit().putString(k, v).apply()
    var session get() = text("session"); set(v) = put("session", v)
    var practice get() = p.getBoolean("practice", false); set(v) = p.edit().putBoolean("practice", v).apply()
    var following get() = text("following"); set(v) { p.edit().putString("following", v).commit() } // the trip this phone travels with
    var help get() = text("help"); set(v) = put("help", v)
    var office get() = text("office"); set(v) = put("office", v)
    var name get() = text("name"); set(v) = put("name", v)
    var limit get() = p.getInt("limit", 100); set(v) = p.edit().putInt("limit", v).apply()
    val signedIn get() = practice || session.isNotEmpty()
    val device: String get() = text("device").ifEmpty { UUID.randomUUID().toString().also { put("device", it) } } // a random number, not the number of the phone

    var trips: JSONArray
        get() = runCatching { JSONArray(text("trips")) }.getOrDefault(JSONArray())
        set(v) = p.edit().putString("trips", v.toString()).putLong("tripsAt", System.currentTimeMillis()).apply()
    val tripsAt get() = p.getLong("tripsAt", 0)
    fun trip(id: String?): JSONObject? = trips.list().firstOrNull { it.optString("id") == id }
    fun change(id: String, f: (JSONObject) -> Unit) = synchronized(this) { val l = trips; val at = tripsAt; l.list().firstOrNull { it.optString("id") == id }?.let(f); p.edit().putString("trips", l.toString()).putLong("tripsAt", at).apply() }

    fun signOut() { p.edit().remove("session").remove("trips").remove("name").remove("practice").remove("following").apply(); Outbox.clear() }
    fun read(name: String) = runCatching { File(dir, name).readText() }.getOrDefault("")
    fun write(name: String, s: String) { val t = File(dir, "$name.new"); t.writeText(s); if (!t.renameTo(File(dir, name))) { File(dir, name).delete(); t.renameTo(File(dir, name)) } }
}

fun JSONArray.list(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }
fun JSONArray.words(): List<String> = (0 until length()).map { optString(it) }
fun json(vararg p: Pair<String, Any?>) = JSONObject().apply { for ((k, v) in p) put(k, v ?: JSONObject.NULL) }
fun JSONObject.str(k: String) = if (isNull(k)) "" else optString(k)

/** Things that must reach BES even when there is no signal now: alarms, answers, scanned tickets and positions. */
object Outbox {
    class Item(val action: String, val args: JSONObject, val urgent: Boolean)
    private val items = mutableListOf<Item>(); private val points = mutableListOf<JSONObject>()
    @Volatile var note = ""; private set        // what went wrong last, in plain words
    @Volatile var sentAt = 0L; private set
    val waiting get() = synchronized(this) { items.size + points.size }
    fun has(ref: String) = synchronized(this) { items.any { it.args.optString("ref") == ref } }

    fun load() = synchronized(this) {
        items.clear(); points.clear(); runCatching { for (o in JSONArray(Store.read("outbox.json").ifEmpty { "[]" }).list()) items += Item(o.getString("a"), o.getJSONObject("g"), o.optBoolean("u")) }
        runCatching { points += JSONArray(Store.read("points.json").ifEmpty { "[]" }).list() }; Unit
    }
    private fun keep() = Store.write("outbox.json", JSONArray(items.map { json("a" to it.action, "g" to it.args, "u" to it.urgent) }).toString())
    private fun keepPoints() = Store.write("points.json", JSONArray(points).toString())
    fun clear() = synchronized(this) { items.clear(); points.clear(); keep(); keepPoints() }
    fun add(action: String, args: JSONObject, urgent: Boolean = false) = synchronized(this) { items += Item(action, args, urgent); keep() }
    fun point(o: JSONObject) = synchronized(this) { points += o; if (points.size > 6000) points.removeAt(1); if (points.size < 60 || points.size % 6 == 0) keepPoints() }

    /** Sends all it can, alarms first. Gives the last answer about the position, or null. Only one thread at a time. */
    private val gate = Any()
    fun send(tripId: String?, phone: () -> JSONObject): JSONObject? = synchronized(gate) {
        var last: JSONObject? = null
        try {
            while (true) {
                val it = synchronized(this) { items.firstOrNull { i -> i.urgent } ?: items.firstOrNull() } ?: break
                try { Api.call(it.action, it.args) } catch (e: ApiError) { if (e.wait) throw e; note = e.message.orEmpty() } // BES said no: sending it again does not help
                synchronized(this) { items.remove(it); keep() }; sentAt = System.currentTimeMillis()
            }
            if (tripId != null) do {
                val part = synchronized(this) { points.take(200) }
                last = Api.call("position", json("tripId" to tripId, "points" to JSONArray(part), "device" to phone())) as? JSONObject
                synchronized(this) { points.subList(0, part.size.coerceAtMost(points.size)).clear(); keepPoints() }; sentAt = System.currentTimeMillis()
            } while (synchronized(this) { points.isNotEmpty() } && last?.optBoolean("on") == true)
            note = ""
        } catch (e: ApiError) { note = if (e.status == 401) "You are signed out. Sign in again. Everything is kept." else if (e.wait) "No signal. Everything is kept and sent later." else e.message.orEmpty() }
        last
    }
}
