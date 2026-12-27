package na.bes.driver

import org.json.JSONObject

enum class Tone { GOOD, WAIT, BAD }
data class Answer(val tone: Tone, val title: String, val lines: List<String>)

/** Checks tickets, also when there is no signal, and says the result in plain words. */
object Tickets {
    /** The ticket code holds a link that ends with a long secret. The list on the phone has only its last 8 letters, or the short booking code. */
    fun offline(trip: JSONObject, raw: String): JSONObject {
        val code = raw.trim(); val end = code.substringAfterLast('/'); val short = code.uppercase().removePrefix("BES-")
        val rows = trip.getJSONArray("people").list().filter { (end.length >= 20 && it.str("tail").isNotEmpty() && end.endsWith(it.str("tail"))) || it.str("code") == short }
        if (rows.isEmpty()) return json("result" to "missing"); val p = rows[0]; val from = p.str("from")
        val r = when (p.str("status")) { "boarded" -> "already"; "held" -> "unpaid"; "paid" -> if (trip.str("status") !in listOf("full", "boarding", "departed")) "early" else if (from != trip.getJSONArray("stops").optString(0) && trip.str("status") != "departed") "later" else "ok"; else -> "ended" }
        return json("result" to r, "code" to p.str("code"), "seats" to org.json.JSONArray(rows.map { json("seat" to it.optInt("seat"), "name" to it.str("name")) }), "from" to from, "to" to p.str("to"), "offline" to true)
    }
    fun markBoarded(trip: JSONObject, code: String) { for (p in trip.getJSONArray("people").list()) if (p.str("code") == code) p.put("status", "boarded") }

    fun say(r: JSONObject): Answer {
        val seats = r.optJSONArray("seats")?.list().orEmpty(); val who = seats.map { "Seat ${it.optInt("seat")}: ${it.str("name")}" }; val way = if (r.has("from")) listOf("${town(r.str("from"))} to ${town(r.str("to"))}") else emptyList()
        val off = if (r.optBoolean("offline")) listOf("Checked without signal. BES gets it later.") else emptyList()
        return when (r.str("result")) {
            "ok" -> Answer(Tone.GOOD, "Paid. Welcome on board", who + way + off)
            "already" -> Answer(Tone.WAIT, "Already on board", who + "This ticket was scanned before. Is it the same person?")
            "unpaid" -> Answer(Tone.WAIT, "Not paid yet", who + (if (r.optInt("total") > 0) "To pay: ${money(r.optInt("total"))}. " else "") .let { it + "The passenger must pay first, then scan again." } + (if (off.isEmpty()) emptyList() else listOf("The list on this phone can be old. Try again with signal.")))
            "later" -> Answer(Tone.WAIT, "Gets on in ${town(r.str("from"))}", who + way + "Until there, this seat can belong to someone else.")
            "early" -> Answer(Tone.WAIT, "Call boarding first", who + "Then scan again.")
            "other" -> Answer(Tone.BAD, "This ticket is for another bus", listOf(r.str("bus")) + way + (if (r.optLong("leaveAt") > 0) listOf("Leaves ${whenText(r.optLong("leaveAt"))}") else emptyList()))
            "ended" -> Answer(Tone.BAD, "This ticket is not valid any more", who + mapOf("cancelled" to "It was cancelled.", "expired" to "The time to pay has ended.", "done" to "This trip was already made.", "noshow" to "The bus left without this passenger.")[r.str("status")].let { listOfNotNull(it) })
            "missing" -> Answer(Tone.BAD, "Not on the list on this phone", listOf("There is no signal, so we cannot ask BES. Try again with signal, or phone the BES office."))
            else -> Answer(Tone.BAD, "Not a BES ticket", listOf("Ask the passenger to open the ticket, or type the 6-letter code."))
        }
    }
    fun money(cents: Int) = "N$" + if (cents % 100 == 0) "${cents / 100}" else "%.2f".format(java.util.Locale.US, cents / 100.0)
}

private val ZONE = java.util.TimeZone.getTimeZone("Africa/Windhoek")
fun clock(t: Long): String = java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).apply { timeZone = ZONE }.format(t)
fun whenText(t: Long): String { val d = java.text.SimpleDateFormat("EEE d MMM", java.util.Locale.US).apply { timeZone = ZONE }; return (if (d.format(t) == d.format(System.currentTimeMillis())) "today" else d.format(t)) + " " + clock(t) }
