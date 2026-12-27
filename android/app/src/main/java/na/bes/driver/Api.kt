package na.bes.driver

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import org.json.JSONTokener

/** status 0: no connection. wait: it is worth trying again later. */
class ApiError(val status: Int, message: String) : Exception(message) { val wait get() = status == 0 || status == 401 || status == 429 || status >= 500 }

object Api {
    var site = BuildConfig.SITE
    private val pool = Executors.newFixedThreadPool(3); private val main = Handler(Looper.getMainLooper())

    fun call(action: String, args: JSONObject = JSONObject()): Any? = if (Store.practice) Practice.call(action, args) else post(action, args)

    /** Runs work away from the screen, then gives the answer back to the screen. */
    fun <T> work(f: () -> T, bad: (Exception) -> Unit = {}, ok: (T) -> Unit = {}) { pool.execute { try { val r = f(); main.post { ok(r) } } catch (e: Exception) { main.post { bad(e) } } } }

    private fun post(action: String, args: JSONObject): Any? {
        val c = URL(site + "api/" + action).openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"; c.connectTimeout = 12_000; c.readTimeout = 25_000; c.doOutput = true; c.instanceFollowRedirects = false
            c.setRequestProperty("Content-Type", "application/json"); if (Store.session.isNotEmpty()) c.setRequestProperty("Cookie", "__session=${Store.session}")
            c.outputStream.use { it.write(args.toString().toByteArray()) }
            val code = c.responseCode; val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            for ((k, l) in c.headerFields) if (k.equals("Set-Cookie", true)) for (v in l) if (v.startsWith("__session=")) v.substringAfter("=").substringBefore(";").let { if (it.isNotEmpty()) Store.session = it }
            val j = runCatching { JSONTokener(text).nextValue() }.getOrNull()
            if (code in 200..299 && (j != null)) return if (j === JSONObject.NULL) null else j
            throw ApiError(if (code in 200..399) 0 else code, (j as? JSONObject)?.str("error").orEmpty().ifEmpty { "BES is not available now. Please try again soon." })
        } catch (e: IOException) { throw ApiError(0, "No connection. Check your internet and try again.") } finally { c.disconnect() }
    }
}
