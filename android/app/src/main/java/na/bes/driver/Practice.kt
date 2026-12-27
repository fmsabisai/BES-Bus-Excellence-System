package na.bes.driver

import org.json.JSONArray
import org.json.JSONObject

/** A made-up trip to practise with. It answers like the BES server, but nothing leaves the phone. The codes to scan are on the page app.html. */
object Practice {
    private var trip = fresh(); private const val MIN = 60_000L
    private fun person(seat: Int, name: String, status: String, code: String, from: String = "windhoek", to: String = "otjiwarongo") = json("seat" to seat, "name" to name, "from" to from, "to" to to, "status" to status, "code" to code, "tail" to "", "phone" to "")
    private fun fresh() = json("id" to "practice", "status" to "boarding", "stops" to JSONArray(listOf("windhoek", "okahandja", "otjiwarongo")), "seats" to 6, "place" to "Example market, gate 1", "boardFrom" to System.currentTimeMillis(), "leaveAt" to System.currentTimeMillis() + 40 * 60_000L,
        "bus" to json("brand" to "Practice Bus", "reg" to "N 000 W"), "people" to JSONArray(listOf(person(1, "Anna Example", "paid", "ok"), person(2, "Paulus Example", "paid", "used"), person(3, "Maria Example", "held", "unpaid"), person(4, "Simon Example", "paid", "road", "okahandja"))), "next" to JSONObject.NULL)
    fun reset() { trip = fresh() }
    @Synchronized fun call(action: String, g: JSONObject): Any? = when (action) {
        "home" -> json("me" to json("name" to "Practice", "role" to "driver"), "trips" to JSONArray(listOf(JSONObject(trip.toString()))), "help" to "", "office" to "", "speedLimit" to 100)
        "scan" -> scan(g.str("code"))
        "callBoarding" -> { trip.put("place", g.str("place")).put("leaveAt", g.optLong("leaveAt")); trip }
        "depart" -> { val out = trip.getJSONArray("people").list().filter { it.str("status") == "paid" && it.str("from") == "windhoek" }
            if (out.isNotEmpty() && g.str("missing").isEmpty()) json("ask" to JSONArray(out)) else { for (p in out) p.put("status", if (g.str("missing") == "left") "noshow" else "boarded"); trip.put("status", "departed").put("next", json("stop" to "okahandja", "left" to 70, "eta" to System.currentTimeMillis() + 50 * MIN)); json("trip" to trip) } }
        "atStop" -> { if (g.str("stop") == "okahandja") trip.put("next", json("stop" to "otjiwarongo", "left" to 175, "eta" to System.currentTimeMillis() + 115 * MIN)) else trip.put("status", "arrived"); trip }
        "position" -> json("ok" to true, "on" to (trip.str("status") == "departed"), "ask" to null, "next" to trip.optJSONObject("next"))
        else -> json("ok" to true, "id" to "practice")
    }
    private fun scan(code: String): JSONObject = when (val k = code.substringAfter("BES-PRACTICE:").trim().lowercase()) {
        "ok", "used", "unpaid" -> Tickets.offline(trip, k.uppercase()).let { r -> r.remove("offline"); if (r.str("result") == "missing") rows(k) else r }
        "other" -> json("result" to "other", "bus" to "Another Bus (N 111 W)", "from" to "windhoek", "to" to "rundu", "leaveAt" to System.currentTimeMillis() + 60 * MIN)
        else -> json("result" to "unknown")
    }
    private fun rows(k: String): JSONObject { val p = trip.getJSONArray("people").list().first { it.str("code") == k }; val s = p.str("status"); val r = when (s) { "paid" -> "ok"; "boarded" -> "already"; "held" -> "unpaid"; else -> "ended" }; if (r == "ok") p.put("status", "boarded")
        return json("result" to r, "code" to k, "seats" to JSONArray(listOf(json("seat" to p.optInt("seat"), "name" to p.str("name")))), "from" to p.str("from"), "to" to p.str("to"), "total" to if (r == "unpaid") 18000 else 0) }
}
